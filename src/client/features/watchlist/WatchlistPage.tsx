import {
  AlertCircle,
  Bookmark,
  Eye,
  FolderPlus,
  Pencil,
  Radar,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router';
import { CustomWatchlistModal } from '@/client/components/stock/CustomWatchlistModal';
import { MarketStockTable } from '@/client/components/stock/MarketStockTable';
import { StockFilterToolbar } from '@/client/components/stock/StockFilterToolbar';
import { StockFormModal } from '@/client/components/stock/StockFormModal';
import { Button, Card, cn, Modal, Skeleton } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { CustomWatchlistQuickAdd } from './CustomWatchlistQuickAdd';
import { useWatchlistView } from './useWatchlistView';

/**
 * Watchlist Bounded Context (/watchlist):
 * Dedicated exclusively to user-curated Custom Watchlists and non-owned Tracked Candidates.
 */
export function WatchlistPage() {
  const { t } = useI18n();
  const w = useWatchlistView();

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
          <Button variant="primary" size="sm" onClick={() => w.openCreateGroup(null)}>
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
        {w.isGroupsLoading ? (
          <Skeleton className="h-9 w-36" />
        ) : (
          w.customGroups.map((group) => {
            const isSelected = w.activeTab.kind === 'custom' && w.activeTab.groupId === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => w.setSelectedTab({ kind: 'custom', groupId: group.id })}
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
          aria-selected={w.activeTab.kind === 'candidates'}
          onClick={() => w.setSelectedTab({ kind: 'candidates' })}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-all cursor-pointer',
            w.activeTab.kind === 'candidates'
              ? 'border-brand-600/50 bg-brand-solid text-white shadow-xs'
              : 'border-border bg-panel text-ink hover:border-brand-600/40 hover:bg-brand-50/50',
          )}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.watchlist.tabWatchingCandidates}</span>
          <span
            className={cn(
              'rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
              w.activeTab.kind === 'candidates' ? 'bg-white/20 text-white' : 'bg-subtle text-muted',
            )}
          >
            {w.candidateCount}
          </span>
        </button>
      </div>

      {/* Contextual Active Watchlist Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-ink sm:text-lg">
            {w.activeTab.kind === 'custom'
              ? (w.activeCustomGroup?.name ?? t.watchlist.tabCustomGroupLabel)
              : t.watchlist.tabWatchingCandidates}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {w.activeTab.kind === 'custom'
              ? w.activeCustomGroup?.description || t.watchlist.customWatchlistSub
              : t.watchlist.watchingCandidatesSub}
          </p>
        </div>

        {w.activeTab.kind === 'custom' && w.activeCustomGroup && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => w.openRenameGroup(w.activeCustomGroup!)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.renameWatchlist}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => w.setDeletingGroup(w.activeCustomGroup)}
              className="text-negative-600 hover:bg-negative-50 hover:text-negative-700"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.deleteWatchlist}
            </Button>
          </div>
        )}
      </div>

      {/* Quick-Add Autocomplete Bar inside Custom Watchlists */}
      {w.activeTab.kind === 'custom' && w.activeCustomGroup && (
        <CustomWatchlistQuickAdd group={w.activeCustomGroup} />
      )}

      {/* Shared Search / Sector / Sort Bar */}
      {(w.activeRows.length > 0 || w.hasActiveFilters) && (
        <StockFilterToolbar
          search={w.search}
          onSearchChange={w.setSearch}
          sector={w.sector}
          onSectorChange={w.setSector}
          sort={w.sort}
          onSortChange={w.setSort}
          sortAriaLabel="Sort watchlist"
          hasActiveFilters={w.hasActiveFilters}
          onResetFilters={w.resetFilters}
          sortOptions={[
            { value: 'signal_desc', label: t.watchlist.sortSignalDesc },
            { value: 'mos_desc', label: t.watchlist.sortMosDesc },
            { value: 'fqs_desc', label: t.radar.sortFqsDesc },
            { value: 'qarp_desc', label: t.radar.sortQarpDesc },
            { value: 'market_cap_desc', label: t.watchlist.sortMarketCapDesc },
            { value: 'ticker_asc', label: t.watchlist.sortTickerAsc },
          ]}
        />
      )}

      {/* Error / Loading / Table */}
      {w.isCustomError && (
        <div className="flex items-center gap-3 rounded-xl border border-negative-600/25 bg-negative-50 px-5 py-3 text-sm text-negative-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.common.unexpectedError}</span>
        </div>
      )}

      {w.isTableLoading ? (
        <Card variant="default" className="space-y-3 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : w.activeRows.length === 0 ? (
        <div className="rounded-xl border border-border bg-panel px-6 py-12 text-center surface-elevated">
          <Bookmark className="mx-auto h-10 w-10 text-muted/45" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-bold text-ink">
            {w.activeTab.kind === 'custom'
              ? t.watchlist.emptyCustomTitle
              : w.customGroups.length === 0
                ? t.watchlist.emptyWatchlistsTitle
                : t.watchlist.emptyWatchingTitle}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            {w.activeTab.kind === 'custom'
              ? t.watchlist.emptyCustomBody
              : w.customGroups.length === 0
                ? t.watchlist.emptyWatchlistsBody
                : t.watchlist.emptyWatchingBody}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {w.hasActiveFilters ? (
              <Button variant="secondary" onClick={w.resetFilters}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t.watchlist.resetFilters}
              </Button>
            ) : (
              <>
                {w.activeTab.kind !== 'custom' && (
                  <Button variant="primary" onClick={() => w.openCreateGroup(null)}>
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
            items={w.activeRows}
            tabKind={w.activeTab.kind === 'custom' ? 'custom' : 'my_stocks'}
            sector={w.sector}
            onToggleSector={w.setSector}
            hideBalances={w.hideBalances}
            customGroups={w.customGroups}
            openingTicker={null}
            onOpenDetail={w.handleOpenDetail}
            onOpenSimulator={w.handleOpenSimulator}
            onEdit={w.handleEdit}
            onDeletePersonal={
              w.activeTab.kind === 'candidates' ? w.setDeletingCandidate : undefined
            }
            onRemoveFromCustom={w.activeTab.kind === 'custom' ? w.handleRemoveFromCustom : undefined}
            onCreateWatchlistWithTicker={(ticker) => w.openCreateGroup(ticker)}
          />
        </Card>
      )}

      {/* Modals */}
      <StockFormModal
        open={w.stockModalOpen}
        onClose={w.closeStockModal}
        editingItem={w.editingItem}
        prefillStock={w.prefillStock}
      />

      <CustomWatchlistModal
        open={w.customModalOpen}
        onClose={w.closeCustomModal}
        editingGroup={w.editingGroup}
        initialTicker={w.initialTickerForNewGroup}
        onCreated={(group) => w.setSelectedTab({ kind: 'custom', groupId: group.id })}
      />

      <Modal
        open={Boolean(w.deletingGroup)}
        onClose={() => w.setDeletingGroup(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="text-ink">{w.deletingGroup?.name}</strong> —{' '}
          {t.watchlist.deleteWatchlistPrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => w.setDeletingGroup(null)}>
            {t.common.cancel}
          </Button>
          <Button variant="danger" onClick={w.confirmDeleteGroup} disabled={w.isDeletingGroup}>
            {t.common.delete}
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(w.deletingCandidate)}
        onClose={() => w.setDeletingCandidate(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="font-mono text-ink">{w.deletingCandidate?.ticker}</strong> —{' '}
          {t.watchlist.deletePrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => w.setDeletingCandidate(null)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={w.confirmDeleteCandidate}
            disabled={w.isDeletingCandidate}
          >
            {t.common.delete}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
