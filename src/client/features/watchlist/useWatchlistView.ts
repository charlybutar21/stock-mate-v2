import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type {
  CatalogSortOption,
  CustomWatchlistGroupDto,
  MarketStockDto,
  WatchlistItemDto,
} from '@/shared/contracts';
import type { IdxSector } from '@/shared/domain';
import { useI18n } from '@/client/i18n/useI18n';
import {
  filterAndSortMarketStocksClient,
  mapWatchlistItemToMarket,
} from '@/client/lib/catalogOverlay';
import { useDebouncedValue } from '@/client/lib/useDebouncedValue';
import { usePrivacy } from '@/client/lib/usePrivacy';
import { useToast } from '@/client/lib/useToast';
import {
  useCustomWatchlistStocks,
  useDeleteCustomWatchlist,
  useDeleteWatchlistItem,
  useMergedCatalog,
  useRemoveStockFromCustomWatchlist,
} from './useWatchlist';

export type WatchlistActiveTab = { kind: 'custom'; groupId: string } | { kind: 'candidates' };

export function useWatchlistView() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { hideBalances } = usePrivacy();
  const { showToast } = useToast();

  const [selectedTab, setSelectedTab] = useState<WatchlistActiveTab | null>(null);
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState<IdxSector | ''>('');
  const [sort, setSort] = useState<CatalogSortOption>('signal_desc');

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WatchlistItemDto | null>(null);
  const [prefillStock, setPrefillStock] = useState<MarketStockDto | null>(null);
  const [deletingCandidate, setDeletingCandidate] = useState<MarketStockDto | null>(null);

  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CustomWatchlistGroupDto | null>(null);
  const [initialTickerForNewGroup, setInitialTickerForNewGroup] = useState<string | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<CustomWatchlistGroupDto | null>(null);

  const debouncedSearch = useDebouncedValue(search.trim(), 180);

  const { merged, personalItems, customGroups, isLoading, isPersonalLoading, isGroupsLoading } =
    useMergedCatalog(true);

  const deleteItemMutation = useDeleteWatchlistItem();
  const deleteGroupMutation = useDeleteCustomWatchlist();
  const removeFromGroupMutation = useRemoveStockFromCustomWatchlist();

  const activeTab: WatchlistActiveTab = useMemo(() => {
    if (selectedTab) {
      if (
        selectedTab.kind === 'custom' &&
        !customGroups.some((g) => g.id === selectedTab.groupId)
      ) {
        return customGroups[0]
          ? { kind: 'custom', groupId: customGroups[0].id }
          : { kind: 'candidates' };
      }
      return selectedTab;
    }
    if (customGroups.length > 0) {
      return { kind: 'custom', groupId: customGroups[0]!.id };
    }
    return { kind: 'candidates' };
  }, [selectedTab, customGroups]);

  const activeCustomGroup = useMemo(
    () =>
      activeTab.kind === 'custom'
        ? (customGroups.find((g) => g.id === activeTab.groupId) ?? null)
        : null,
    [activeTab, customGroups],
  );

  const { data: customStocksData, isLoading: isCustomLoading, isError: isCustomError } =
    useCustomWatchlistStocks(activeCustomGroup, {
      search: debouncedSearch || undefined,
      sector: sector || undefined,
      sort,
    });

  const { personalItemById, personalItemByTicker } = useMemo(() => {
    const byId = new Map<string, WatchlistItemDto>();
    const byTicker = new Map<string, WatchlistItemDto>();
    for (const item of personalItems) {
      byId.set(item.id, item);
      byTicker.set(item.ticker, item);
    }
    return { personalItemById: byId, personalItemByTicker: byTicker };
  }, [personalItems]);

  const candidateStocksAll = useMemo<MarketStockDto[]>(() => {
    if (merged) {
      return merged.items.filter((i) => i.watchlistItemId !== null && i.ownedLots === 0);
    }
    return personalItems
      .filter((i) => i.ownedLots === 0)
      .map((item) => mapWatchlistItemToMarket(item, []));
  }, [merged, personalItems]);

  const filteredCandidates = useMemo(
    () =>
      filterAndSortMarketStocksClient(candidateStocksAll, {
        search: debouncedSearch || undefined,
        sector: sector || undefined,
        sort,
      }),
    [candidateStocksAll, debouncedSearch, sector, sort],
  );

  const activeRows =
    activeTab.kind === 'custom' ? (customStocksData?.items ?? []) : filteredCandidates;
  const isTableLoading =
    activeTab.kind === 'custom' ? isCustomLoading || isLoading : isPersonalLoading;
  const hasActiveFilters = search.trim() !== '' || sector !== '';

  const handleOpenDetail = (stock: MarketStockDto) => {
    navigate(`/stocks/${stock.ticker}`, { state: { from: '/watchlist' } });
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

  const handleRemoveFromCustom = async (ticker: string) => {
    if (!activeCustomGroup) return;
    try {
      await removeFromGroupMutation.mutateAsync({ groupId: activeCustomGroup.id, ticker });
      showToast(t.watchlist.toastSavedToWatchlist, 'info');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  const confirmDeleteGroup = async () => {
    if (!deletingGroup) return;
    const deletedId = deletingGroup.id;
    try {
      await deleteGroupMutation.mutateAsync(deletedId);
      setDeletingGroup(null);
      if (activeTab.kind === 'custom' && activeTab.groupId === deletedId) {
        setSelectedTab(null);
      }
      showToast(t.watchlist.toastDeletedGroup, 'info');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  const confirmDeleteCandidate = async () => {
    if (!deletingCandidate?.watchlistItemId) return;
    try {
      await deleteItemMutation.mutateAsync(deletingCandidate.watchlistItemId);
      setDeletingCandidate(null);
      showToast(t.watchlist.toastDeletedStock, 'info');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  return {
    hideBalances,
    customGroups,
    isGroupsLoading,
    activeTab,
    setSelectedTab,
    activeCustomGroup,
    candidateCount: candidateStocksAll.length,
    activeRows,
    isTableLoading,
    isCustomError,
    search,
    setSearch,
    sector,
    setSector,
    sort,
    setSort,
    hasActiveFilters,
    resetFilters: () => {
      setSearch('');
      setSector('');
    },
    handleOpenDetail,
    handleOpenSimulator,
    handleEdit,
    handleRemoveFromCustom,
    stockModalOpen,
    editingItem,
    prefillStock,
    closeStockModal: () => {
      setStockModalOpen(false);
      setEditingItem(null);
      setPrefillStock(null);
    },
    customModalOpen,
    editingGroup,
    initialTickerForNewGroup,
    openCreateGroup: (seedTicker: string | null = null) => {
      setEditingGroup(null);
      setInitialTickerForNewGroup(seedTicker);
      setCustomModalOpen(true);
    },
    openRenameGroup: (group: CustomWatchlistGroupDto) => {
      setEditingGroup(group);
      setInitialTickerForNewGroup(null);
      setCustomModalOpen(true);
    },
    closeCustomModal: () => {
      setCustomModalOpen(false);
      setEditingGroup(null);
      setInitialTickerForNewGroup(null);
    },
    deletingGroup,
    setDeletingGroup,
    confirmDeleteGroup,
    isDeletingGroup: deleteGroupMutation.isPending,
    deletingCandidate,
    setDeletingCandidate,
    confirmDeleteCandidate,
    isDeletingCandidate: deleteItemMutation.isPending,
  };
}
