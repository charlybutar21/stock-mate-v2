import { Briefcase, Plus, Radar, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { CatalogSortOption, MarketStockDto, WatchlistItemDto } from '@/shared/contracts';
import {
  analyzePortfolioRisk,
  calculatePositionSummary,
  DEFAULT_BUY_FEE_PCT,
  DEFAULT_SELL_FEE_PCT,
  IDX_SECTORS,
  type IdxSector,
} from '@/shared/domain';
import { Button, Card, cn, Input, Modal, Select, Skeleton } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import {
  filterAndSortMarketStocksClient,
  mapWatchlistItemToMarket,
} from '@/client/lib/catalogOverlay';
import { useCalcMode } from '@/client/lib/useCalcMode';
import { useDebouncedValue } from '@/client/lib/useDebouncedValue';
import { usePrivacy } from '@/client/lib/usePrivacy';
import { useToast } from '@/client/lib/useToast';
import { CustomWatchlistModal } from '@/client/features/watchlist/CustomWatchlistModal';
import { MarketStockTable } from '@/client/features/watchlist/MarketStockTable';
import { PortfolioOverviewSection } from '@/client/features/watchlist/PortfolioOverviewSection';
import { StockFormModal } from '@/client/features/watchlist/StockFormModal';
import {
  useDeleteWatchlistItem,
  useMergedCatalog,
  useSyncAllWatchlist,
} from '@/client/features/watchlist/useWatchlist';

/**
 * Portfolio Bounded Context (/portfolio):
 * Dedicated exclusively to owned IDX holdings (ownedLots > 0), unrealized P&L,
 * concentration X-Ray, and fast position editing. Zero screener bloat.
 */
export function PortfolioPage() {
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

  // Live-price-synchronized owned holdings (adopts live Edge catalog prices when newer)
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

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-600/30 bg-brand-50 text-brand-700">
              <Briefcase className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              {t.watchlist.portfolioTitle}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-positive-600/30 bg-positive-50 px-2 py-0.5 text-[10px] font-semibold text-positive-700">
              <span className="h-1.5 w-1.5 rounded-full bg-positive-600" aria-hidden="true" />
              {t.common.autoSyncBadge}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">{t.watchlist.portfolioSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ownedMarketStocks.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSyncAll}
              disabled={syncAllMutation.isPending}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', syncAllMutation.isPending && 'animate-spin')}
                aria-hidden="true"
              />
              {syncAllMutation.isPending ? t.watchlist.syncingAll : t.watchlist.syncAllBtn}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingItem(null);
              setPrefillStock(null);
              setStockModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t.watchlist.addFirstStockCta}
          </Button>
        </div>
      </div>

      {/* Portfolio KPI Summary + Collapsible Allocation Risk X-Ray */}
      <PortfolioOverviewSection
        kpis={kpis}
        portfolioRisk={portfolioRisk}
        isPersonalLoading={isPersonalLoading}
        showXray={showXray}
        onToggleXray={() => setShowXray((v) => !v)}
      />

      {/* Lightweight Holdings Toolbar (only shown when user owns stocks) */}
      {(ownedMarketStocks.length > 0 || hasActiveFilters) && (
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-panel p-3.5 sm:grid-cols-2 lg:grid-cols-12 surface-elevated">
          <div className="relative sm:col-span-2 lg:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              placeholder={t.watchlist.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t.watchlist.searchPlaceholder}
              className="h-9 pl-9 pr-8 text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <Select
              value={sector}
              onChange={(e) => setSector(e.target.value as IdxSector | '')}
              aria-label={t.watchlist.allSectors}
              className={cn(
                'h-9 text-xs',
                sector && 'border-brand-600/55 font-medium text-brand-700',
              )}
            >
              <option value="">{t.watchlist.allSectors}</option>
              {IDX_SECTORS.map((s) => (
                <option key={s} value={s}>
                  {t.sectors[s]}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-center gap-2 lg:col-span-4">
            <Select
              value={sort}
              onChange={(e) => setSort(e.target.value as CatalogSortOption)}
              aria-label="Sort holdings"
              className="h-9 flex-1 text-xs"
            >
              <option value="mos_desc">{t.watchlist.sortMosDesc}</option>
              <option value="signal_desc">{t.watchlist.sortSignalDesc}</option>
              <option value="fqs_desc">{t.radar.sortFqsDesc}</option>
              <option value="ticker_asc">{t.watchlist.sortTickerAsc}</option>
              <option value="price_desc">{t.watchlist.sortPriceDesc}</option>
              <option value="market_cap_desc">{t.watchlist.sortMarketCapDesc}</option>
            </Select>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setSector('');
                }}
                className="h-9 shrink-0 px-2.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t.watchlist.resetFilters}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Holdings Table or Clean Onboarding Empty State */}
      {isPersonalLoading ? (
        <Card variant="default" className="space-y-3 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : filteredHoldings.length === 0 ? (
        <div className="rounded-xl border border-border bg-panel px-6 py-12 text-center surface-elevated">
          <Briefcase className="mx-auto h-10 w-10 text-muted/45" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-bold text-ink">
            {t.watchlist.emptyPortfolioTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            {t.watchlist.emptyPortfolioBody}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {hasActiveFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setSector('');
                }}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t.watchlist.resetFilters}
              </Button>
            ) : (
              <>
                <Button
                  variant="primary"
                  onClick={() => {
                    setEditingItem(null);
                    setPrefillStock(null);
                    setStockModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t.watchlist.addFirstStockCta}
                </Button>
                <Link
                  to="/screener"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-panel px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-600/40 hover:bg-brand-50 hover:text-brand-700"
                >
                  <Radar className="h-4 w-4" aria-hidden="true" />
                  {t.watchlist.openScreenerCta}
                </Link>
              </>
            )}
          </div>
        </div>
      ) : (
        <Card className="overflow-hidden p-0">
          <MarketStockTable
            items={filteredHoldings}
            tabKind="my_stocks"
            sector={sector}
            onToggleSector={setSector}
            hideBalances={hideBalances}
            customGroups={customGroups}
            openingTicker={null}
            onOpenDetail={handleOpenDetail}
            onOpenSimulator={handleOpenSimulator}
            onEdit={handleEdit}
            onDeletePersonal={setDeletingStock}
            onCreateWatchlistWithTicker={(ticker) => {
              setSeedTickerForGroup(ticker);
              setCreateGroupOpen(true);
            }}
          />
        </Card>
      )}

      {/* Stock Add / Edit Position Modal */}
      <StockFormModal
        open={stockModalOpen}
        onClose={() => {
          setStockModalOpen(false);
          setEditingItem(null);
          setPrefillStock(null);
        }}
        editingItem={editingItem}
        prefillStock={prefillStock}
      />

      {/* Create Custom Watchlist with Seed Ticker Modal */}
      <CustomWatchlistModal
        open={createGroupOpen}
        onClose={() => {
          setCreateGroupOpen(false);
          setSeedTickerForGroup(null);
        }}
        initialTicker={seedTickerForGroup}
      />

      {/* Delete Holding Confirmation Modal */}
      <Modal
        open={Boolean(deletingStock)}
        onClose={() => setDeletingStock(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="font-mono text-ink">{deletingStock?.ticker}</strong> —{' '}
          {t.watchlist.deletePrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeletingStock(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={confirmDelete}
            disabled={deleteItemMutation.isPending}
          >
            {t.common.delete}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
