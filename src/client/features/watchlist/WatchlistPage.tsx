import {
  AlertCircle,
  Bookmark,
  Eye,
  FolderPlus,
  Pencil,
  Radar,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type {
  CatalogSortOption,
  CustomWatchlistGroupDto,
  MarketStockDto,
  WatchlistItemDto,
} from '@/shared/contracts';
import { IDX_SECTORS, type IdxSector } from '@/shared/domain';
import { Button, Card, cn, Input, Modal, Select, Skeleton } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import {
  filterAndSortMarketStocksClient,
  mapWatchlistItemToMarket,
} from '@/client/lib/catalogOverlay';
import { useDebouncedValue } from '@/client/lib/useDebouncedValue';
import { usePrivacy } from '@/client/lib/usePrivacy';
import { useToast } from '@/client/lib/useToast';
import { CustomWatchlistModal } from './CustomWatchlistModal';
import { CustomWatchlistQuickAdd } from './CustomWatchlistQuickAdd';
import { MarketStockTable } from './MarketStockTable';
import { StockFormModal } from './StockFormModal';
import {
  useCustomWatchlistStocks,
  useDeleteCustomWatchlist,
  useDeleteWatchlistItem,
  useMergedCatalog,
  useRemoveStockFromCustomWatchlist,
} from './useWatchlist';

type WatchlistActiveTab = { kind: 'custom'; groupId: string } | { kind: 'candidates' };

/**
 * Watchlist Bounded Context (/watchlist):
 * Dedicated exclusively to user-curated Custom Watchlists and non-owned Tracked Candidates.
 * All filtering & sorting runs 100% client-side from the Edge snapshot (0 D1 reads per click).
 */
export function WatchlistPage() {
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

  // Default to the first custom watchlist if any exist, otherwise Tracked Candidates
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

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-600/30 bg-brand-50 text-brand-700">
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              {t.watchlist.watchlistPageTitle}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted">{t.watchlist.watchlistPageSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingGroup(null);
              setInitialTickerForNewGroup(null);
              setCustomModalOpen(true);
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {t.watchlist.createWatchlistBtn}
          </Button>
          <Link
            to="/screener"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-panel px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-600/40 hover:bg-brand-50 hover:text-brand-700"
          >
            <Radar className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
            {t.watchlist.openScreenerCta}
          </Link>
        </div>
      </div>

      {/* Watchlist Group Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3" role="tablist">
        {isGroupsLoading ? (
          <Skeleton className="h-9 w-36" />
        ) : (
          customGroups.map((group) => {
            const isSelected = activeTab.kind === 'custom' && activeTab.groupId === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedTab({ kind: 'custom', groupId: group.id })}
                className={cn(
                  'inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-all cursor-pointer',
                  isSelected
                    ? 'border-brand-600/50 bg-brand-solid text-white shadow-xs'
                    : 'border-border bg-panel text-ink hover:border-brand-600/40 hover:bg-brand-50/50',
                )}
              >
                <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[150px] truncate">{group.name}</span>
                <span
                  className={cn(
                    'rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                    isSelected ? 'bg-white/20 text-white' : 'bg-subtle text-muted',
                  )}
                >
                  {group.stockCount}
                </span>
              </button>
            );
          })
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab.kind === 'candidates'}
          onClick={() => setSelectedTab({ kind: 'candidates' })}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-all cursor-pointer',
            activeTab.kind === 'candidates'
              ? 'border-brand-600/50 bg-brand-solid text-white shadow-xs'
              : 'border-border bg-panel text-ink hover:border-brand-600/40 hover:bg-brand-50/50',
          )}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.watchlist.tabWatchingCandidates}</span>
          <span
            className={cn(
              'rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
              activeTab.kind === 'candidates' ? 'bg-white/20 text-white' : 'bg-subtle text-muted',
            )}
          >
            {candidateStocksAll.length}
          </span>
        </button>
      </div>

      {/* Contextual Active Watchlist Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-ink sm:text-lg">
            {activeTab.kind === 'custom'
              ? (activeCustomGroup?.name ?? t.watchlist.tabCustomGroupLabel)
              : t.watchlist.tabWatchingCandidates}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {activeTab.kind === 'custom'
              ? activeCustomGroup?.description || t.watchlist.customWatchlistSub
              : t.watchlist.watchingCandidatesSub}
          </p>
        </div>

        {activeTab.kind === 'custom' && activeCustomGroup && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditingGroup(activeCustomGroup);
                setInitialTickerForNewGroup(null);
                setCustomModalOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.renameWatchlist}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeletingGroup(activeCustomGroup)}
              className="text-negative-600 hover:bg-negative-50 hover:text-negative-700"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.deleteWatchlist}
            </Button>
          </div>
        )}
      </div>

      {/* Quick-Add Autocomplete Bar inside Custom Watchlists */}
      {activeTab.kind === 'custom' && activeCustomGroup && (
        <CustomWatchlistQuickAdd group={activeCustomGroup} />
      )}

      {/* Clean Search / Sector / Sort Bar */}
      {(activeRows.length > 0 || hasActiveFilters) && (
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
              aria-label="Sort watchlist"
              className="h-9 flex-1 text-xs"
            >
              <option value="signal_desc">{t.watchlist.sortSignalDesc}</option>
              <option value="mos_desc">{t.watchlist.sortMosDesc}</option>
              <option value="fqs_desc">{t.radar.sortFqsDesc}</option>
              <option value="qarp_desc">{t.radar.sortQarpDesc}</option>
              <option value="market_cap_desc">{t.watchlist.sortMarketCapDesc}</option>
              <option value="ticker_asc">{t.watchlist.sortTickerAsc}</option>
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

      {/* Error / Loading / Table */}
      {isCustomError && (
        <div className="flex items-center gap-3 rounded-xl border border-negative-600/25 bg-negative-50 px-5 py-3 text-sm text-negative-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.common.unexpectedError}</span>
        </div>
      )}

      {isTableLoading ? (
        <Card variant="default" className="space-y-3 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : activeRows.length === 0 ? (
        <div className="rounded-xl border border-border bg-panel px-6 py-12 text-center surface-elevated">
          <Bookmark className="mx-auto h-10 w-10 text-muted/45" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-bold text-ink">
            {activeTab.kind === 'custom'
              ? t.watchlist.emptyCustomTitle
              : customGroups.length === 0
                ? t.watchlist.emptyWatchlistsTitle
                : t.watchlist.emptyWatchingTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            {activeTab.kind === 'custom'
              ? t.watchlist.emptyCustomBody
              : customGroups.length === 0
                ? t.watchlist.emptyWatchlistsBody
                : t.watchlist.emptyWatchingBody}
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
                {activeTab.kind !== 'custom' && (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setEditingGroup(null);
                      setInitialTickerForNewGroup(null);
                      setCustomModalOpen(true);
                    }}
                  >
                    <FolderPlus className="h-4 w-4" aria-hidden="true" />
                    {t.watchlist.createWatchlistBtn}
                  </Button>
                )}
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
            items={activeRows}
            tabKind={activeTab.kind === 'custom' ? 'custom' : 'my_stocks'}
            sector={sector}
            onToggleSector={setSector}
            hideBalances={hideBalances}
            customGroups={customGroups}
            openingTicker={null}
            onOpenDetail={handleOpenDetail}
            onOpenSimulator={handleOpenSimulator}
            onEdit={handleEdit}
            onDeletePersonal={activeTab.kind === 'candidates' ? setDeletingCandidate : undefined}
            onRemoveFromCustom={activeTab.kind === 'custom' ? handleRemoveFromCustom : undefined}
            onCreateWatchlistWithTicker={(ticker) => {
              setEditingGroup(null);
              setInitialTickerForNewGroup(ticker);
              setCustomModalOpen(true);
            }}
          />
        </Card>
      )}

      {/* Modals */}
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

      <CustomWatchlistModal
        open={customModalOpen}
        onClose={() => {
          setCustomModalOpen(false);
          setEditingGroup(null);
          setInitialTickerForNewGroup(null);
        }}
        editingGroup={editingGroup}
        initialTicker={initialTickerForNewGroup}
        onCreated={(group) => setSelectedTab({ kind: 'custom', groupId: group.id })}
      />

      <Modal
        open={Boolean(deletingGroup)}
        onClose={() => setDeletingGroup(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="text-ink">{deletingGroup?.name}</strong> —{' '}
          {t.watchlist.deleteWatchlistPrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeletingGroup(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={confirmDeleteGroup}
            disabled={deleteGroupMutation.isPending}
          >
            {t.common.delete}
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(deletingCandidate)}
        onClose={() => setDeletingCandidate(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="font-mono text-ink">{deletingCandidate?.ticker}</strong> —{' '}
          {t.watchlist.deletePrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeletingCandidate(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={confirmDeleteCandidate}
            disabled={deleteItemMutation.isPending}
          >
            {t.common.delete}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
