import { Briefcase, Plus, Radar, RefreshCw, RotateCcw } from 'lucide-react';
import { Link } from 'react-router';
import { CustomWatchlistModal } from '@/client/components/stock/CustomWatchlistModal';
import { MarketStockTable } from '@/client/components/stock/MarketStockTable';
import { StockFilterToolbar } from '@/client/components/stock/StockFilterToolbar';
import { StockFormModal } from '@/client/components/stock/StockFormModal';
import { Button, Card, cn, Modal, Skeleton } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { PortfolioOverviewSection } from './PortfolioOverviewSection';
import { usePortfolio } from './usePortfolio';

/**
 * Portfolio Bounded Context (/portfolio):
 * Dedicated exclusively to owned IDX holdings (ownedLots > 0), unrealized P&L,
 * concentration X-Ray, and fast position editing.
 */
export function PortfolioPage() {
  const { t } = useI18n();
  const p = usePortfolio();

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
          {p.ownedMarketStocks.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={p.handleSyncAll}
              disabled={p.isSyncingAll}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', p.isSyncingAll && 'animate-spin')}
                aria-hidden="true"
              />
              {p.isSyncingAll ? t.watchlist.syncingAll : t.watchlist.syncAllBtn}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={p.handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t.watchlist.addFirstStockCta}
          </Button>
        </div>
      </div>

      {/* Portfolio KPI Summary + Collapsible Allocation Risk X-Ray */}
      <PortfolioOverviewSection
        kpis={p.kpis}
        portfolioRisk={p.portfolioRisk}
        isPersonalLoading={p.isPersonalLoading}
        showXray={p.showXray}
        onToggleXray={p.toggleXray}
      />

      {/* Lightweight Holdings Toolbar */}
      {(p.ownedMarketStocks.length > 0 || p.hasActiveFilters) && (
        <StockFilterToolbar
          search={p.search}
          onSearchChange={p.setSearch}
          sector={p.sector}
          onSectorChange={p.setSector}
          sort={p.sort}
          onSortChange={p.setSort}
          sortAriaLabel="Sort holdings"
          hasActiveFilters={p.hasActiveFilters}
          onResetFilters={p.handleResetFilters}
          sortOptions={[
            { value: 'mos_desc', label: t.watchlist.sortMosDesc },
            { value: 'signal_desc', label: t.watchlist.sortSignalDesc },
            { value: 'fqs_desc', label: t.radar.sortFqsDesc },
            { value: 'ticker_asc', label: t.watchlist.sortTickerAsc },
            { value: 'price_desc', label: t.watchlist.sortPriceDesc },
            { value: 'market_cap_desc', label: t.watchlist.sortMarketCapDesc },
          ]}
        />
      )}

      {/* Holdings Table or Onboarding Empty State */}
      {p.isPersonalLoading ? (
        <Card variant="default" className="space-y-3 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : p.filteredHoldings.length === 0 ? (
        <div className="rounded-xl border border-border bg-panel px-6 py-12 text-center surface-elevated">
          <Briefcase className="mx-auto h-10 w-10 text-muted/45" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-bold text-ink">
            {t.watchlist.emptyPortfolioTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            {t.watchlist.emptyPortfolioBody}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {p.hasActiveFilters ? (
              <Button variant="secondary" onClick={p.handleResetFilters}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t.watchlist.resetFilters}
              </Button>
            ) : (
              <>
                <Button variant="primary" onClick={p.handleOpenAdd}>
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
            items={p.filteredHoldings}
            tabKind="my_stocks"
            sector={p.sector}
            onToggleSector={p.setSector}
            hideBalances={p.hideBalances}
            customGroups={p.customGroups}
            openingTicker={null}
            onOpenDetail={p.handleOpenDetail}
            onOpenSimulator={p.handleOpenSimulator}
            onEdit={p.handleEdit}
            onDeletePersonal={p.setDeletingStock}
            onCreateWatchlistWithTicker={p.openCreateGroupWithTicker}
          />
        </Card>
      )}

      {/* Modals */}
      <StockFormModal
        open={p.stockModalOpen}
        onClose={p.handleCloseStockModal}
        editingItem={p.editingItem}
        prefillStock={p.prefillStock}
      />
      <CustomWatchlistModal
        open={p.createGroupOpen}
        onClose={p.closeCreateGroup}
        initialTicker={p.seedTickerForGroup}
      />
      <Modal
        open={Boolean(p.deletingStock)}
        onClose={() => p.setDeletingStock(null)}
        title={t.common.confirmDelete}
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-muted">
          <strong className="font-mono text-ink">{p.deletingStock?.ticker}</strong> —{' '}
          {t.watchlist.deletePrompt}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => p.setDeletingStock(null)}>
            {t.common.cancel}
          </Button>
          <Button variant="danger" onClick={p.confirmDelete} disabled={p.isDeleting}>
            {t.common.delete}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
