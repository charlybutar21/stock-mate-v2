import {
  BarChart3,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Radar as RadarIcon,
  RotateCcw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CustomWatchlistModal } from '@/client/components/stock/CustomWatchlistModal';
import { QualityBreakdownCard } from '@/client/components/stock/QualityBreakdownCard';
import { SignalBadge, SignalMethodologyModal } from '@/client/components/stock/SignalBadge';
import {
  Badge,
  Button,
  Card,
  cn,
  Modal,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatPercent, formatShortDate } from '@/client/lib/formatters';
import { statusTone } from '@/client/lib/valuationTone';
import { RadarFilterPanel } from './ScreenerFilterPanel';
import { RadarResultsList } from './ScreenerResultsList';
import { DEFAULT_SCREENER_FILTERS, useScreener } from './useScreener';

export function ScreenerPage() {
  const { t, lang } = useI18n();
  const s = useScreener();

  const summary = s.catalogData?.summary;
  const items = s.catalogData?.items ?? [];
  const pagination = s.catalogData?.pagination;
  const startItem =
    pagination && pagination.totalItems > 0 ? (pagination.page - 1) * pagination.pageSize + 1 : 0;
  const endItem = pagination
    ? Math.min(pagination.page * pagination.pageSize, pagination.totalItems)
    : 0;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-600/30 bg-brand-50 text-brand-700">
              <RadarIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              {t.radar.title}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted">{t.radar.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => s.setMethodologyOpen(true)}
            className="h-7 text-xs"
          >
            <HelpCircle className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
            {t.radar.signalMethodologyBtn}
          </Button>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-positive-600/30 bg-positive-50 px-2.5 py-1 text-[11px] font-semibold text-positive-700">
            <span className="h-1.5 w-1.5 rounded-full bg-positive-600" aria-hidden="true" />
            {t.common.autoSyncBadge}
          </span>
          {summary?.lastSyncedAt && (
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.lastSyncedPrefix}: {formatShortDate(summary.lastSyncedAt, lang)}
            </span>
          )}
        </div>
      </div>

      {/* Multi-Factor Signal Summary Quick-Filter Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() =>
            s.patchFilters({
              signalRegime: s.filters.signalRegime === 'STRONG_BULLISH' ? '' : 'STRONG_BULLISH',
              sort: 'signal_desc',
            })
          }
          aria-pressed={s.filters.signalRegime === 'STRONG_BULLISH'}
          className={cn(
            'rounded-xl border p-4 text-left transition-all cursor-pointer',
            s.filters.signalRegime === 'STRONG_BULLISH'
              ? 'border-positive-600/55 bg-positive-50/75 shadow-xs'
              : 'border-border bg-panel hover:border-positive-600/40 hover:bg-positive-50/30',
          )}
        >
          <div className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-positive-700 uppercase">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            {t.radar.signalRegimes.STRONG_BULLISH}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-positive-700 tabular-nums">
            {summary ? summary.strongBullish : '–'}
          </div>
          <div className="mt-1 truncate text-[11px] text-muted">
            {t.radar.signalRegimeHints.STRONG_BULLISH}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            s.patchFilters({
              signalRegime: s.filters.signalRegime === 'CONSTRUCTIVE' ? '' : 'CONSTRUCTIVE',
              sort: 'signal_desc',
            })
          }
          aria-pressed={s.filters.signalRegime === 'CONSTRUCTIVE'}
          className={cn(
            'rounded-xl border p-4 text-left transition-all cursor-pointer',
            s.filters.signalRegime === 'CONSTRUCTIVE'
              ? 'border-brand-600/55 bg-brand-50/75 shadow-xs'
              : 'border-border bg-panel hover:border-brand-600/40 hover:bg-brand-50/30',
          )}
        >
          <div className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-brand-700 uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t.radar.signalRegimes.CONSTRUCTIVE}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-brand-700 tabular-nums">
            {summary ? summary.constructive : '–'}
          </div>
          <div className="mt-1 truncate text-[11px] text-muted">
            {t.radar.signalRegimeHints.CONSTRUCTIVE}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            s.patchFilters({
              signalRegime: s.filters.signalRegime === 'NEUTRAL' ? '' : 'NEUTRAL',
              sort: 'signal_desc',
            })
          }
          aria-pressed={s.filters.signalRegime === 'NEUTRAL'}
          className={cn(
            'rounded-xl border p-4 text-left transition-all cursor-pointer',
            s.filters.signalRegime === 'NEUTRAL'
              ? 'border-warning-600/55 bg-warning-50/75 shadow-xs'
              : 'border-border bg-panel hover:border-warning-600/40 hover:bg-warning-50/30',
          )}
        >
          <div className="text-[11px] font-semibold tracking-wide text-warning-700 uppercase">
            {t.radar.signalRegimes.NEUTRAL}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
            {summary ? summary.neutralSignal : '–'}
          </div>
          <div className="mt-1 truncate text-[11px] text-muted">
            {t.radar.signalRegimeHints.NEUTRAL}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            s.patchFilters({
              signalRegime: s.filters.signalRegime === 'CAUTION' ? '' : 'CAUTION',
              sort: 'signal_desc',
            })
          }
          aria-pressed={s.filters.signalRegime === 'CAUTION'}
          className={cn(
            'rounded-xl border p-4 text-left transition-all cursor-pointer',
            s.filters.signalRegime === 'CAUTION'
              ? 'border-negative-600/55 bg-negative-50/75 shadow-xs'
              : 'border-border bg-panel hover:border-negative-600/40 hover:bg-negative-50/30',
          )}
        >
          <div className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-negative-600 uppercase">
            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
            {t.radar.signalRegimes.CAUTION}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-negative-600 tabular-nums">
            {summary ? summary.cautionSignal : '–'}
          </div>
          <div className="mt-1 truncate text-[11px] text-muted">
            {t.radar.signalRegimeHints.CAUTION}
          </div>
        </button>
      </div>

      {/* Compact Universe & Quality Quick Stats Bar */}
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={s.resetAll}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-panel px-3 py-1 font-medium text-muted transition-colors hover:border-brand-600/40 hover:text-ink cursor-pointer"
          >
            <span>{t.radar.kpiTotal}:</span>
            <strong className="font-mono text-ink tabular-nums">{summary.totalStocks}</strong>
          </button>
          <button
            type="button"
            onClick={() =>
              s.patchFilters({
                ...DEFAULT_SCREENER_FILTERS,
                qarpQuadrant: 'PRIME_OPPORTUNITY',
                sort: 'qarp_desc',
              })
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors cursor-pointer',
              s.filters.qarpQuadrant === 'PRIME_OPPORTUNITY'
                ? 'border-positive-600/50 bg-positive-50 text-positive-700'
                : 'border-border bg-panel text-muted hover:border-positive-600/40 hover:text-positive-700',
            )}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{t.radar.kpiPrime}:</span>
            <strong className="font-mono tabular-nums">{summary.primeOpportunities}</strong>
          </button>
          <button
            type="button"
            onClick={() =>
              s.patchFilters({ ...DEFAULT_SCREENER_FILTERS, qualityGrade: 'S', sort: 'fqs_desc' })
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors cursor-pointer',
              s.filters.qualityGrade === 'S'
                ? 'border-positive-600/50 bg-positive-50 text-positive-700'
                : 'border-border bg-panel text-muted hover:border-positive-600/40 hover:text-ink',
            )}
          >
            <span>{t.radar.kpiElite}:</span>
            <strong className="font-mono text-ink tabular-nums">{summary.eliteQuality}</strong>
          </button>
          <button
            type="button"
            onClick={() =>
              s.patchFilters({ ...DEFAULT_SCREENER_FILTERS, qualityGrade: 'A', sort: 'fqs_desc' })
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors cursor-pointer',
              s.filters.qualityGrade === 'A'
                ? 'border-brand-600/50 bg-brand-50 text-brand-700'
                : 'border-border bg-panel text-muted hover:border-brand-600/40 hover:text-ink',
            )}
          >
            <span>{t.radar.kpiStrong}:</span>
            <strong className="font-mono text-ink tabular-nums">{summary.strongQuality}</strong>
          </button>
        </div>
      )}

      {/* Smart Presets & Filter Bar */}
      <RadarFilterPanel
        preset={s.preset}
        filters={s.filters}
        advancedOpen={s.advancedOpen}
        activeAdvancedCount={s.activeAdvancedCount}
        hasAnyFilter={s.hasAnyFilter}
        pagination={pagination}
        startItem={startItem}
        endItem={endItem}
        onApplyPreset={s.applyPreset}
        onPatchFilters={s.patchFilters}
        onToggleAdvanced={() => s.setAdvancedOpen((v) => !v)}
        onResetAll={s.resetAll}
      />

      {/* Screener Results */}
      <Card className="overflow-hidden p-0">
        {s.isLoading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : s.isError ? (
          <div className="p-8 text-center text-sm text-muted">{t.common.unexpectedError}</div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <RadarIcon className="h-10 w-10 text-muted/45" aria-hidden="true" />
            <h3 className="mt-3 font-display text-base font-bold text-ink">{t.radar.emptyTitle}</h3>
            <p className="mt-1 max-w-md text-xs text-muted">{t.radar.emptyBody}</p>
            <Button variant="secondary" size="sm" onClick={s.resetAll} className="mt-4">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t.watchlist.resetFilters}
            </Button>
          </div>
        ) : (
          <RadarResultsList
            items={items}
            isFetching={s.isFetching}
            activeSector={s.filters.sector}
            openingTicker={null}
            customGroups={s.customGroups}
            onToggleSector={(sec) =>
              s.patchFilters({ sector: s.filters.sector === sec ? '' : sec })
            }
            onOpenXray={s.setXrayStock}
            onOpenDetail={s.handleOpenDetail}
            onOpenSimulator={s.handleOpenSimulator}
            onCreateWatchlistWithTicker={s.openCreateGroupWithTicker}
          />
        )}

        {/* Pagination Footer */}
        {pagination && pagination.totalItems > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-subtle/40 px-4 py-3 text-xs sm:px-5">
            <div className="flex flex-wrap items-center gap-2 text-muted">
              <span>
                {t.watchlist.paginationShowing}{' '}
                <strong className="font-mono text-ink tabular-nums">
                  {startItem}–{endItem}
                </strong>{' '}
                {t.watchlist.paginationOf}{' '}
                <strong className="font-mono text-ink tabular-nums">{pagination.totalItems}</strong>{' '}
                {t.watchlist.paginationStocks}
              </span>
              <Select
                value={String(s.pageSize)}
                onChange={(e) => {
                  s.setPageSize(Number(e.target.value));
                  s.setPage(1);
                }}
                className="h-8 w-auto py-0 text-xs"
                aria-label={t.watchlist.paginationPerPage}
              >
                <option value="10">10 {t.common.perPageShort}</option>
                <option value="50">50 {t.common.perPageShort}</option>
                <option value="100">100 {t.common.perPageShort}</option>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => s.setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {t.watchlist.paginationPrev}
              </Button>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => s.setPage((p) => Math.min(pagination.totalPages, p + 1))}
              >
                {t.watchlist.paginationNext}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Quality X-Ray Modal */}
      <Modal
        open={Boolean(s.xrayStock)}
        onClose={() => s.setXrayStock(null)}
        title={
          s.xrayStock
            ? `${s.xrayStock.ticker} — ${t.radar.xrayModalTitle}`
            : t.radar.xrayModalTitle
        }
        maxWidthClass="max-w-3xl"
      >
        {s.xrayStock && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg font-bold text-ink">{s.xrayStock.ticker}</span>
                  <SignalBadge signal={s.xrayStock.signal} />
                  <Badge tone="neutral">{t.sectors[s.xrayStock.sector]}</Badge>
                  <Badge tone={statusTone(s.xrayStock.valuation.valuationStatus)}>
                    {t.valuationStatus[s.xrayStock.valuation.valuationStatus]}
                    {s.xrayStock.valuation.mosPct !== null
                      ? ` (${formatPercent(s.xrayStock.valuation.mosPct, true)})`
                      : ''}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">{s.xrayStock.companyName}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = s.xrayStock!;
                    s.setXrayStock(null);
                    s.handleOpenDetail(target);
                  }}
                >
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.radar.openDetail}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const target = s.xrayStock!;
                    s.setXrayStock(null);
                    s.handleOpenSimulator(target);
                  }}
                >
                  <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.watchlist.simulate}
                </Button>
              </div>
            </div>

            <QualityBreakdownCard
              quality={s.xrayStock.quality}
              fundamentals={s.xrayStock.fundamentals}
              dividendYieldPct={s.xrayStock.valuation.ratios.dividendYieldPct}
              compact
            />
          </div>
        )}
      </Modal>

      <CustomWatchlistModal
        open={s.createGroupOpen}
        onClose={s.closeCreateGroup}
        initialTicker={s.createGroupSeedTicker}
      />

      <SignalMethodologyModal
        open={s.methodologyOpen}
        onClose={() => s.setMethodologyOpen(false)}
      />
    </div>
  );
}
