import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { CatalogSortOption, MarketStockDto, WatchlistItemDto } from '@/shared/contracts';
import {
  analyzePortfolioRisk,
  calculatePositionSummary,
  DEFAULT_BUY_FEE_PCT,
  DEFAULT_SELL_FEE_PCT,
  type IdxSector,
} from '@/shared/domain';
import {
  useDeleteWatchlistItem,
  useMergedCatalog,
  useSyncAllWatchlist,
} from '@/client/features/watchlist/useWatchlist';
import { useI18n } from '@/client/i18n/useI18n';
import {
  filterAndSortMarketStocksClient,
  mapWatchlistItemToMarket,
} from '@/client/lib/catalogOverlay';
import { useCalcMode } from '@/client/lib/useCalcMode';
import { useDebouncedValue } from '@/client/lib/useDebouncedValue';
import { usePrivacy } from '@/client/lib/usePrivacy';
import { useToast } from '@/client/lib/useToast';

export function usePortfolio() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { hideBalances } = usePrivacy();
  const { calcMode } = useCalcMode();
  const { showToast } = useToast();

  const [showXray, setShowXray] = useState(false);
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState<IdxSector | ''>('');
  const [sort, setSort] = useState<CatalogSortOption>('mos_desc');

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WatchlistItemDto | null>(null);
  const [prefillStock, setPrefillStock] = useState<MarketStockDto | null>(null);
  const [deletingStock, setDeletingStock] = useState<MarketStockDto | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [seedTickerForGroup, setSeedTickerForGroup] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search.trim(), 180);

  const { merged, personalItems, customGroups, isPersonalLoading } = useMergedCatalog(true);
  const syncAllMutation = useSyncAllWatchlist();
  const deleteItemMutation = useDeleteWatchlistItem();

  const { personalItemById, personalItemByTicker } = useMemo(() => {
    const byId = new Map<string, WatchlistItemDto>();
    const byTicker = new Map<string, WatchlistItemDto>();
    for (const item of personalItems) {
      byId.set(item.id, item);
      byTicker.set(item.ticker, item);
    }
    return { personalItemById: byId, personalItemByTicker: byTicker };
  }, [personalItems]);

  const ownedMarketStocks = useMemo<MarketStockDto[]>(() => {
    if (merged) {
      return merged.items.filter((i) => i.ownedLots > 0);
    }
    return personalItems
      .filter((i) => i.ownedLots > 0)
      .map((item) => mapWatchlistItemToMarket(item, []));
  }, [merged, personalItems]);

  const { kpis, portfolioRisk } = useMemo(() => {
    let portfolioMarketValue = 0;
    let totalInvestedCapital = 0;
    let totalLots = 0;
    let undervaluedCount = 0;
    let fairlyValuedCount = 0;
    let overvaluedCount = 0;
    let fqsSum = 0;
    let fqsCount = 0;

    for (const item of ownedMarketStocks) {
      const pos = calculatePositionSummary(
        item.ownedLots,
        item.avgBuyPrice,
        item.currentPrice,
        DEFAULT_BUY_FEE_PCT,
        DEFAULT_SELL_FEE_PCT,
        calcMode,
      );
      portfolioMarketValue += pos.marketValue;
      totalInvestedCapital += pos.costBasis;
      totalLots += item.ownedLots;

      if (item.valuation.valuationStatus === 'UNDERVALUED') undervaluedCount += 1;
      else if (item.valuation.valuationStatus === 'FAIRLY_VALUED') fairlyValuedCount += 1;
      else if (item.valuation.valuationStatus === 'OVERVALUED') overvaluedCount += 1;

      if (item.quality.score !== null) {
        fqsSum += item.quality.score;
        fqsCount += 1;
      }
    }

    const totalNetPnL =
      totalInvestedCapital > 0 ? portfolioMarketValue - totalInvestedCapital : null;
    const totalNetPnLPct =
      totalNetPnL !== null && totalInvestedCapital > 0
        ? Math.round((totalNetPnL / totalInvestedCapital) * 10000) / 100
        : null;

    const risk = analyzePortfolioRisk(
      ownedMarketStocks.map((i) => ({
        ticker: i.ticker,
        companyName: i.companyName,
        sector: i.sector,
        ownedLots: i.ownedLots,
        avgBuyPrice: i.avgBuyPrice,
        currentPrice: i.currentPrice,
      })),
      calcMode,
    );

    return {
      kpis: {
        myStocksCount: ownedMarketStocks.length,
        totalLots,
        portfolioMarketValue,
        totalInvestedCapital,
        totalNetPnL,
        totalNetPnLPct,
        undervaluedCount,
        fairlyValuedCount,
        overvaluedCount,
        avgQualityScore: fqsCount > 0 ? Math.round(fqsSum / fqsCount) : null,
      },
      portfolioRisk: risk,
    };
  }, [ownedMarketStocks, calcMode]);

  const filteredHoldings = useMemo(
    () =>
      filterAndSortMarketStocksClient(ownedMarketStocks, {
        search: debouncedSearch || undefined,
        sector: sector || undefined,
        sort,
      }),
    [ownedMarketStocks, debouncedSearch, sector, sort],
  );

  const hasActiveFilters = search.trim() !== '' || sector !== '';

  const handleSyncAll = () => {
    syncAllMutation.mutate(undefined, {
      onSuccess: () => showToast(t.watchlist.toastSyncDone, 'success'),
      onError: () => showToast(t.watchlist.toastSyncFailed, 'error'),
    });
  };

  const handleOpenDetail = (stock: MarketStockDto) => {
    navigate(`/stocks/${stock.ticker}`, { state: { from: '/portfolio' } });
  };

  const handleOpenSimulator = (stock: MarketStockDto) => {
    navigate(`/simulator?ticker=${stock.ticker}`);
  };

  const handleOpenAdd = () => {
    setEditingItem(null);
    setPrefillStock(null);
    setStockModalOpen(true);
  };

  const handleEdit = (stock: MarketStockDto) => {
    const existing =
      (stock.watchlistItemId ? personalItemById.get(stock.watchlistItemId) : undefined) ??
      personalItemByTicker.get(stock.ticker) ??
      null;
    if (existing) {
      setEditingItem(existing);
      setPrefillStock(null);
    } else {
      setEditingItem(null);
      setPrefillStock(stock);
    }
    setStockModalOpen(true);
  };

  const handleCloseStockModal = () => {
    setStockModalOpen(false);
    setEditingItem(null);
    setPrefillStock(null);
  };

  const handleResetFilters = () => {
    setSearch('');
    setSector('');
  };

  const confirmDelete = async () => {
    if (!deletingStock?.watchlistItemId) return;
    try {
      await deleteItemMutation.mutateAsync(deletingStock.watchlistItemId);
      setDeletingStock(null);
      showToast(t.watchlist.toastDeletedStock, 'info');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  return {
    hideBalances,
    customGroups,
    isPersonalLoading,
    ownedMarketStocks,
    filteredHoldings,
    kpis,
    portfolioRisk,
    showXray,
    toggleXray: () => setShowXray((v) => !v),
    search,
    setSearch,
    sector,
    setSector,
    sort,
    setSort,
    hasActiveFilters,
    handleResetFilters,
    isSyncingAll: syncAllMutation.isPending,
    isDeleting: deleteItemMutation.isPending,
    handleSyncAll,
    handleOpenDetail,
    handleOpenSimulator,
    handleOpenAdd,
    handleEdit,
    stockModalOpen,
    editingItem,
    prefillStock,
    handleCloseStockModal,
    deletingStock,
    setDeletingStock,
    confirmDelete,
    createGroupOpen,
    seedTickerForGroup,
    openCreateGroupWithTicker: (ticker: string) => {
      setSeedTickerForGroup(ticker);
      setCreateGroupOpen(true);
    },
    closeCreateGroup: () => {
      setCreateGroupOpen(false);
      setSeedTickerForGroup(null);
    },
  };
}
