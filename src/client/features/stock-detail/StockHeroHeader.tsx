import { Clock, ShieldAlert } from 'lucide-react';
import type { MarketStockDto, TechnicalDto } from '@/shared/contracts';
import type { RadarSignalSummary, ValuationSummary } from '@/shared/domain';
import { QualityScoreBadge } from '@/client/components/stock/QualityScoreBadge';
import { SignalBadge } from '@/client/components/stock/SignalBadge';
import { Badge, Card, cn, TermTooltip } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import {
  formatCompactIdr,
  formatCompactLots,
  formatIdr,
  formatPercent,
} from '@/client/lib/formatters';
import { statusTone } from '@/client/lib/valuationTone';

export function StockHeroHeader({
  stock,
  effectivePrice,
  effectiveTechnical,
  liveValuation,
  liveSignal,
  onOpenMethodology,
  onSelectFundamentalTab,
}: {
  stock: MarketStockDto;
  effectivePrice: number;
  effectiveTechnical: TechnicalDto;
  liveValuation: ValuationSummary;
  liveSignal: RadarSignalSummary;
  onOpenMethodology: () => void;
  onSelectFundamentalTab: () => void;
}) {
  const { t, lang } = useI18n();
  const dailyDelta = stock.dailyChange ?? stock.dailyChangePct ?? 0;

  return (
    <Card variant="display" className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        {/* Identity & 3 Core Verdict Pills (Clean, Uncluttered) */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-ink">
              {stock.ticker}
            </h1>
            <Badge tone="neutral">{t.sectors[stock.sector]}</Badge>
            {stock.isStale && (
              <Badge tone="warning">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {t.watchlist.staleBadge}
              </Badge>
            )}
            {liveValuation.valueTrapShield.riskLevel !== 'CLEAR' && (
              <Badge
                tone={
                  liveValuation.valueTrapShield.riskLevel === 'HIGH_RISK' ? 'negative' : 'warning'
                }
              >
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                {t.valueTrapShield.levels[liveValuation.valueTrapShield.riskLevel]}
              </Badge>
            )}
          </div>

          <p className="font-display text-base font-semibold text-ink/90 sm:text-lg">
            {stock.companyName}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <SignalBadge signal={liveSignal} onClick={onOpenMethodology} />
            <QualityScoreBadge
              quality={stock.quality}
              compact
              onClick={onSelectFundamentalTab}
            />
            <Badge tone={statusTone(liveValuation.valuationStatus)}>
              {t.valuationStatus[liveValuation.valuationStatus]}
            </Badge>
          </div>
        </div>

        {/* Core Price & Fair Value Metrics */}
        <div className="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:gap-6 lg:text-right">
          <div>
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">
              {t.detail.currentPrice}
            </div>
            <div className="font-mono text-2xl font-bold text-ink tabular-nums">
              {formatIdr(effectivePrice)}
            </div>
            {(stock.dailyChange !== null || stock.dailyChangePct !== null) && (
              <div
                className={cn(
                  'mt-0.5 font-mono text-xs font-semibold tabular-nums',
                  dailyDelta > 0
                    ? 'text-positive-700'
                    : dailyDelta < 0
                      ? 'text-negative-600'
                      : 'text-muted',
                )}
              >
                {stock.dailyChange !== null
                  ? `${stock.dailyChange > 0 ? '+' : stock.dailyChange < 0 ? '-' : ''}${formatIdr(Math.abs(stock.dailyChange))}`
                  : ''}
                {stock.dailyChange !== null && stock.dailyChangePct !== null ? ' ' : ''}
                {stock.dailyChangePct !== null
                  ? `(${formatPercent(stock.dailyChangePct, true)})`
                  : ''}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">
              {t.watchlist.colFairValue}
            </div>
            <div className="font-mono text-xl font-semibold text-ink tabular-nums">
              {formatIdr(liveValuation.fairValue.moderate)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              {t.common.openLabel}:{' '}
              <span className="font-mono text-ink/80 tabular-nums">
                {stock.openPrice !== null ? formatIdr(stock.openPrice) : '–'}
              </span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">
              <TermTooltip
                label={t.detail.marginOfSafety}
                definition={t.glossary.marginOfSafety}
              />
            </div>
            <div
              className={cn(
                'font-mono text-xl font-bold tabular-nums',
                liveValuation.mosPct === null
                  ? 'text-muted'
                  : liveValuation.mosPct >= 30
                    ? 'text-positive-700'
                    : liveValuation.mosPct >= 0
                      ? 'text-warning-700'
                      : 'text-negative-600',
              )}
            >
              {formatPercent(liveValuation.mosPct, true)}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Liquidity & Size Strip */}
      <div className="grid grid-cols-2 gap-3 border-t border-border pt-3.5 sm:grid-cols-4">
        <div className="rounded-lg border border-border/75 bg-subtle/40 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.detail.marketCapLabel}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {formatCompactIdr(stock.fundamentals.marketCapIdr, lang)}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/40 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.detail.volumeLabel}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {formatCompactLots(effectiveTechnical.volume, lang)}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/40 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.detail.volRatioLabel}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {effectiveTechnical.relativeVolume !== null
              ? `${effectiveTechnical.relativeVolume.toFixed(2)}x`
              : '–'}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/40 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            <TermTooltip label={t.detail.adtvLabel} definition={t.glossary.adtv} />
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {formatCompactIdr(stock.fundamentals.adtvIdr, lang)}
          </div>
        </div>
      </div>
    </Card>
  );
}
