import { ChevronDown, ChevronUp, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { MarketStockDto, PriceDriverAnalysisDto } from '@/shared/contracts';
import type {
  RadarSignalSummary,
  StockQuickSummary,
  TradePlanSummary,
  ValuationSummary,
  ValueTrapRiskLevel,
} from '@/shared/domain';
import { Badge, Card, cn, TermTooltip, type BadgeTone } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatMultiple, formatPercent } from '@/client/lib/formatters';
import { FairValueRangeBar } from './FairValueRangeBar';
import { PriceDriverCard } from './PriceDriverCard';
import { QuickSummaryCard } from './QuickSummaryCard';
import { TradePlanCard } from './TradePlanCard';

function shieldTone(level: ValueTrapRiskLevel): BadgeTone {
  if (level === 'CLEAR') return 'positive';
  if (level === 'WATCH') return 'warning';
  return 'negative';
}

export function OverviewTab({
  stock,
  effectivePrice,
  personalRecordId,
  liveValuation,
  liveSignal,
  quickSummary,
  tradePlan,
  priceDriver,
  priceDriverLoading,
  priceDriverError,
  priceDriverRefreshing,
  onRefreshPriceDriver,
  onRetryPriceDriver,
  onOpenMethodology,
}: {
  stock: MarketStockDto;
  effectivePrice: number;
  personalRecordId: string | null;
  liveValuation: ValuationSummary;
  liveSignal: RadarSignalSummary;
  quickSummary: StockQuickSummary;
  tradePlan: TradePlanSummary | null;
  priceDriver: PriceDriverAnalysisDto | null;
  priceDriverLoading: boolean;
  priceDriverError: boolean;
  priceDriverRefreshing: boolean;
  onRefreshPriceDriver: () => void;
  onRetryPriceDriver: () => void;
  onOpenMethodology: () => void;
}) {
  const { t } = useI18n();
  const hasTrapAlert = liveValuation.valueTrapShield.riskLevel !== 'CLEAR';
  const [detailsOpen, setDetailsOpen] = useState(hasTrapAlert);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* STEP 1: Why is this stock moving today? */}
      <section className="space-y-2.5">
        <div className="text-[11px] font-bold tracking-wider text-muted uppercase">
          {t.priceDriver.step1Label}
        </div>
        <PriceDriverCard
          analysis={priceDriver}
          isLoading={priceDriverLoading}
          isError={priceDriverError}
          isRefreshing={priceDriverRefreshing}
          onRefresh={onRefreshPriceDriver}
          onRetry={onRetryPriceDriver}
        />
      </section>

      {/* STEP 2: Executive Quick Summary & Composite Verdict */}
      <section className="space-y-2.5">
        <div className="text-[11px] font-bold tracking-wider text-muted uppercase">
          {t.priceDriver.step2Label}
        </div>
        <QuickSummaryCard
          summary={quickSummary}
          signal={liveSignal}
          quality={stock.quality}
          onOpenMethodology={onOpenMethodology}
        />
      </section>

      {/* STEP 3: Price Action Plan & Fair Value Range */}
      <section className="space-y-4">
        <div className="text-[11px] font-bold tracking-wider text-muted uppercase">
          {t.priceDriver.step3Label}
        </div>

        {tradePlan && (
          <TradePlanCard
            ticker={stock.ticker}
            plan={tradePlan}
            ownedLots={stock.ownedLots}
            watchlistItemId={stock.watchlistItemId ?? personalRecordId}
          />
        )}

        <Card variant="display" className="space-y-4">
          <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
            <TermTooltip
              label={t.detail.fairValueRange}
              definition={t.glossary.fairValueRange}
            />
          </h3>
          <FairValueRangeBar
            conservative={liveValuation.fairValue.conservative}
            moderate={liveValuation.fairValue.moderate}
            optimistic={liveValuation.fairValue.optimistic}
            currentPrice={effectivePrice}
          />
        </Card>
      </section>

      {/* Progressive Disclosure: Key Ratios & Value Trap Shield */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          aria-expanded={detailsOpen}
          className="inline-flex w-full items-center justify-between rounded-xl border border-border bg-panel px-4 py-3 text-xs font-semibold text-ink transition-colors hover:bg-subtle/60 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            {liveValuation.valueTrapShield.riskLevel === 'CLEAR' ? (
              <ShieldCheck className="h-4 w-4 text-positive-600" aria-hidden="true" />
            ) : (
              <ShieldAlert
                className={cn(
                  'h-4 w-4',
                  liveValuation.valueTrapShield.riskLevel === 'HIGH_RISK'
                    ? 'text-negative-600'
                    : 'text-warning-600',
                )}
                aria-hidden="true"
              />
            )}
            <span>{detailsOpen ? t.priceDriver.hideDetails : t.priceDriver.showDetails}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <Badge tone={shieldTone(liveValuation.valueTrapShield.riskLevel)}>
              {t.valueTrapShield.levels[liveValuation.valueTrapShield.riskLevel]}
            </Badge>
            {detailsOpen ? (
              <ChevronUp className="h-4 w-4 text-muted" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
            )}
          </span>
        </button>

        {detailsOpen && (
          <div className="space-y-4 animate-fade-up">
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <Card variant="display" className="p-4">
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <TermTooltip label={t.detail.per} definition={t.glossary.currentPer} />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-ink tabular-nums">
                  {formatMultiple(liveValuation.ratios.currentPer)}
                </div>
              </Card>
              <Card variant="display" className="p-4">
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <TermTooltip label={t.detail.pbv} definition={t.glossary.currentPbv} />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-ink tabular-nums">
                  {formatMultiple(liveValuation.ratios.currentPbv)}
                </div>
              </Card>
              <Card variant="display" className="p-4">
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <TermTooltip label={t.detail.divYield} definition={t.glossary.dividendYield} />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-ink tabular-nums">
                  {formatPercent(liveValuation.ratios.dividendYieldPct)}
                </div>
              </Card>
              <Card variant="display" className="p-4">
                <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <TermTooltip label={t.detail.peg} definition={t.glossary.pegRatio} />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-ink tabular-nums">
                  {formatMultiple(liveValuation.ratios.pegRatio)}
                </div>
              </Card>
            </div>

            <div
              className={cn(
                'rounded-xl border p-4',
                liveValuation.valueTrapShield.riskLevel === 'CLEAR'
                  ? 'border-positive-600/25 bg-positive-50/50'
                  : liveValuation.valueTrapShield.riskLevel === 'WATCH'
                    ? 'border-warning-600/25 bg-warning-50/60'
                    : 'border-negative-600/25 bg-negative-50/60',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  <TermTooltip
                    label={t.valueTrapShield.title}
                    definition={t.glossary.valueTrapShield}
                  />
                </span>
                <Badge tone={shieldTone(liveValuation.valueTrapShield.riskLevel)}>
                  {t.valueTrapShield.levels[liveValuation.valueTrapShield.riskLevel]}
                </Badge>
              </div>
              {liveValuation.valueTrapShield.warnings.length === 0 ? (
                <p className="mt-1.5 text-xs text-positive-700">{t.valueTrapShield.clearBody}</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-ink">
                  {liveValuation.valueTrapShield.warnings.map((w) => (
                    <li key={w} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                      <span>{t.valueTrapShield.warnings[w]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
