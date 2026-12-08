import {
  Activity,
  ArrowLeft,
  BarChart3,
  Briefcase,
  Calculator,
  Pencil,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router';
import { AddToWatchlistMenu } from '@/client/components/stock/AddToWatchlistMenu';
import { CustomWatchlistModal } from '@/client/components/stock/CustomWatchlistModal';
import { SignalMethodologyModal } from '@/client/components/stock/SignalBadge';
import { StockFormModal } from '@/client/components/stock/StockFormModal';
import { Button, Card, cn, Skeleton } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { FundamentalTab } from './FundamentalTab';
import { OverviewTab } from './OverviewTab';
import { PositionTab } from './PositionTab';
import { StockHeroHeader } from './StockHeroHeader';
import { TechnicalTab } from './TechnicalTab';
import { usePriceDriver } from './usePriceDriver';
import { useStockDetail } from './useStockDetail';

export function StockDetailPage() {
  const { t, lang } = useI18n();
  const detail = useStockDetail();
  const priceDriver = usePriceDriver(detail.stock?.ticker, lang);

  if (detail.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-44 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    );
  }

  if (
    (detail.id && detail.isByIdError && !detail.stock) ||
    !detail.stock ||
    !detail.liveValuation ||
    !detail.liveSignal ||
    !detail.effectiveTechnical ||
    !detail.effectivePerformance ||
    !detail.quickSummary
  ) {
    return (
      <Card variant="display" className="p-8 text-center">
        <p className="text-sm text-muted">{t.common.unexpectedError}</p>
        <Link to={detail.backTo} className="mt-4 inline-block text-sm font-medium text-brand-700">
          {t.detail.backToWatchlist}
        </Link>
      </Card>
    );
  }

  const { stock } = detail;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Breadcrumb & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={detail.backTo}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t.detail.backToWatchlist}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <AddToWatchlistMenu
            ticker={stock.ticker}
            memberGroupIds={stock.customWatchlistIds}
            groups={detail.customGroups}
            onCreateWithTicker={() => detail.setCreateGroupOpen(true)}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={detail.handleSyncData}
            disabled={detail.isSyncing || detail.isMutating}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', detail.isSyncing && 'animate-spin')}
              aria-hidden="true"
            />
            {detail.isSyncing ? t.watchlist.syncingData : t.watchlist.syncDataBtn}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => detail.setEditModalOpen(true)}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            {t.detail.editStock}
          </Button>
          <Link
            to={`/simulator?ticker=${stock.ticker}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-solid px-3.5 text-xs font-semibold text-white shadow-xs transition-all hover:bg-brand-solid-hover"
          >
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            {t.detail.openSimulator}
          </Link>
        </div>
      </div>

      {/* Uncluttered Stock Hero Header */}
      <StockHeroHeader
        stock={stock}
        effectivePrice={detail.effectivePrice}
        effectiveTechnical={detail.effectiveTechnical}
        liveValuation={detail.liveValuation}
        liveSignal={detail.liveSignal}
        onOpenMethodology={() => detail.setMethodologyOpen(true)}
        onSelectFundamentalTab={() => detail.setActiveTab('fundamental')}
      />

      {/* 4-Tab Progressive Disclosure Bar */}
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-subtle p-1 sm:grid-cols-4"
        role="tablist"
        aria-label="Stock analysis tabs"
      >
        {(
          [
            ['overview', t.detail.navSummary, Sparkles, null],
            ['fundamental', t.detail.navFundamental, BarChart3, null],
            ['technical', t.detail.navTechnical, Activity, null],
            [
              'position',
              t.detail.navPosition,
              Briefcase,
              stock.ownedLots > 0 ? `${stock.ownedLots} ${t.common.lots}` : null,
            ],
          ] as const
        ).map(([tabId, label, Icon, badgeText]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={detail.activeTab === tabId}
            onClick={() => detail.setActiveTab(tabId)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm cursor-pointer',
              detail.activeTab === tabId
                ? 'bg-panel text-brand-700 shadow-xs ring-1 ring-border'
                : 'text-muted hover:text-ink',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
            {badgeText && (
              <span className="hidden rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-700 lg:inline">
                {badgeText}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Active Tab Content */}
      {detail.activeTab === 'overview' && (
        <OverviewTab
          stock={stock}
          effectivePrice={detail.effectivePrice}
          personalRecordId={detail.personalRecord?.id ?? null}
          liveValuation={detail.liveValuation}
          liveSignal={detail.liveSignal}
          quickSummary={detail.quickSummary}
          tradePlan={detail.tradePlan}
          priceDriver={priceDriver.analysis}
          priceDriverLoading={priceDriver.isLoading}
          priceDriverError={priceDriver.isError}
          priceDriverRefreshing={priceDriver.isRefreshing}
          onRefreshPriceDriver={priceDriver.refresh}
          onRetryPriceDriver={() => {
            void priceDriver.refetch();
          }}
          onOpenMethodology={() => detail.setMethodologyOpen(true)}
        />
      )}

      {detail.activeTab === 'fundamental' && (
        <FundamentalTab
          stock={stock}
          effectivePrice={detail.effectivePrice}
          liveValuation={detail.liveValuation}
          draft={detail.draft}
          setDraft={detail.setDraft}
          targetPer={detail.targetPer}
          targetPbv={detail.targetPbv}
          discountRatePct={detail.discountRatePct}
          isMutating={detail.isMutating}
          onSaveWhatIf={detail.saveWhatIf}
        />
      )}

      {detail.activeTab === 'technical' && (
        <TechnicalTab
          stock={stock}
          effectivePrice={detail.effectivePrice}
          effectiveTechnical={detail.effectiveTechnical}
          effectivePerformance={detail.effectivePerformance}
          liveSignal={detail.liveSignal}
          benchmark={detail.benchmark}
        />
      )}

      {detail.activeTab === 'position' && (
        <PositionTab
          stock={stock}
          effectivePrice={detail.effectivePrice}
          activeHoldingRows={detail.activeHoldingRows}
          onChangeHoldingRows={detail.setHoldingDraft}
          onSavePosition={detail.savePosition}
          onOpenEditModal={() => detail.setEditModalOpen(true)}
          isMutating={detail.isMutating}
        />
      )}

      {/* Modals */}
      <StockFormModal
        open={detail.editModalOpen}
        onClose={() => detail.setEditModalOpen(false)}
        editingItem={detail.personalRecord}
        prefillStock={detail.personalRecord ? null : stock}
      />
      <CustomWatchlistModal
        open={detail.createGroupOpen}
        onClose={() => detail.setCreateGroupOpen(false)}
        initialTicker={stock.ticker}
      />
      <SignalMethodologyModal
        open={detail.methodologyOpen}
        onClose={() => detail.setMethodologyOpen(false)}
      />
    </div>
  );
}
