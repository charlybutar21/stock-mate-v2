import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  Crosshair,
  Info,
  ShieldAlert,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { Link } from 'react-router';
import type { RiskRewardVerdict, TradePlanStatus, TradePlanSummary } from '@/shared/domain';
import { Badge, Card, cn, TermTooltip } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatIdr, formatPercent } from '@/client/lib/formatters';

interface TradePlanCardProps {
  ticker: string;
  plan: TradePlanSummary;
  ownedLots: number;
  watchlistItemId?: string | null;
}

function statusBadgeTone(
  status: TradePlanStatus,
): 'positive' | 'warning' | 'negative' | 'info' | 'neutral' {
  switch (status) {
    case 'IN_ENTRY_ZONE':
      return 'positive';
    case 'WAIT_PULLBACK':
      return 'info';
    case 'NEAR_TP':
      return 'warning';
    case 'WAIT_CONFIRMATION':
      return 'warning';
    case 'AVOID_HIGH_RISK':
      return 'negative';
    default:
      return 'neutral';
  }
}

function rrBadgeTone(verdict: RiskRewardVerdict): 'positive' | 'warning' | 'negative' | 'neutral' {
  if (verdict === 'ATTRACTIVE') return 'positive';
  if (verdict === 'FAIR') return 'warning';
  if (verdict === 'UNFAVORABLE') return 'negative';
  return 'neutral';
}

export function TradePlanCard({
  ticker,
  plan,
  ownedLots,
  watchlistItemId,
}: TradePlanCardProps) {
  const { t } = useI18n();
  const tp = t.tradePlan;

  const isOwned = ownedLots > 0;
  const guideText = isOwned ? tp.guidesOwned[plan.status] : tp.guidesNotOwned[plan.status];
  const sizingTip = isOwned ? tp.sizingTipOwned : tp.sizingTipNotOwned;

  const simBaseParam = watchlistItemId
    ? `stockId=${encodeURIComponent(watchlistItemId)}`
    : `ticker=${encodeURIComponent(ticker)}`;

  if (plan.status === 'INSUFFICIENT_DATA' || !plan.entryZone || !plan.tp1 || !plan.tp2) {
    return (
      <Card variant="display" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-brand-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-ink">{tp.title}</h3>
          </div>
          <Badge tone="neutral">{tp.statusLabels.INSUFFICIENT_DATA}</Badge>
        </div>
        <p className="text-xs text-muted">{guideText}</p>
      </Card>
    );
  }

  // Compute proportional horizontal ladder positions (0..100%)
  const minScale = Math.min(
    plan.stopLossPrice ?? plan.entryZone.low * 0.94,
    plan.currentPrice * 0.97,
  );
  const maxScale = Math.max(plan.tp2.price * 1.03, plan.currentPrice * 1.03);
  const span = Math.max(1, maxScale - minScale);
  const pct = (price: number) => Math.max(0, Math.min(100, ((price - minScale) / span) * 100));

  const slPct = plan.stopLossPrice !== null ? pct(plan.stopLossPrice) : null;
  const entryLowPct = pct(plan.entryZone.low);
  const entryHighPct = pct(plan.entryZone.high);
  const tp1Pct = pct(plan.tp1.price);
  const tp2Pct = pct(plan.tp2.price);
  const currentPct = pct(plan.currentPrice);

  return (
    <Card variant="display" className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Crosshair className="h-4 w-4 text-brand-600" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-ink sm:text-base">{tp.title}</h3>
            <Badge tone={statusBadgeTone(plan.status)}>
              {plan.status === 'AVOID_HIGH_RISK' && (
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              )}
              {tp.statusLabels[plan.status]}
            </Badge>
            {plan.rrVerdict !== 'UNKNOWN' && (
              <Badge tone={rrBadgeTone(plan.rrVerdict)}>{tp.rrVerdicts[plan.rrVerdict]}</Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted">{tp.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 self-start">
          {plan.userNetBepPrice !== null && (
            <Badge tone="info" className="font-mono">
              {tp.userBepLabel}: {formatIdr(plan.userNetBepPrice)}
            </Badge>
          )}
          <Badge tone="neutral">{tp.basisLabels[plan.basis]}</Badge>
        </div>
      </div>

      {/* Institutional Risk Guardrail Warnings (shown only when triggered) */}
      {plan.warnings.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-warning-500/35 bg-warning-50/45 px-3.5 py-2.5">
          {plan.warnings.map((code) => (
            <div key={code} className="flex items-start gap-2 text-xs text-warning-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-600" aria-hidden="true" />
              <span>{tp.warnings[code]}</span>
            </div>
          ))}
        </div>
      )}

      {/* Visual Horizontal Price Map */}
      <div className="rounded-xl border border-border/80 bg-subtle/40 px-3.5 py-3">
        <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-muted">
          <span>{tp.ladderTitle}</span>
          <span className="font-mono text-ink">
            {tp.nowMarker}: {formatIdr(plan.currentPrice)}
          </span>
        </div>

        <div className="relative mt-5 mb-2 h-3 w-full rounded-full bg-border/60">
          {slPct !== null && (
            <div
              className={cn(
                'absolute top-0 bottom-0 rounded-l-full',
                plan.isTrailingStop ? 'bg-positive-500/30' : 'bg-negative-500/35',
              )}
              style={{ left: `${slPct}%`, width: `${Math.max(1.5, entryLowPct - slPct)}%` }}
            />
          )}

          <div
            className="absolute top-0 bottom-0 bg-positive-500/65"
            style={{
              left: `${entryLowPct}%`,
              width: `${Math.max(3, entryHighPct - entryLowPct)}%`,
            }}
          />

          {tp1Pct > entryHighPct && (
            <div
              className="absolute top-0 bottom-0 bg-warning-500/35"
              style={{
                left: `${entryHighPct}%`,
                width: `${Math.max(2, tp1Pct - entryHighPct)}%`,
              }}
            />
          )}

          <div
            className="absolute top-0 bottom-0 rounded-r-full bg-brand-600/50"
            style={{
              left: `${tp1Pct}%`,
              width: `${Math.max(3, tp2Pct - tp1Pct)}%`,
            }}
          />

          <div
            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-brand-700"
            style={{ left: `${tp1Pct}%` }}
            title={`TP 1: ${formatIdr(plan.tp1.price)}`}
          />

          <div
            className="absolute -top-5 -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${currentPct}%` }}
          >
            <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-panel whitespace-nowrap shadow-xs">
              {tp.nowMarker}
            </span>
            <span className="mt-0.5 h-3.5 w-0.5 bg-ink" />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[10px] text-muted tabular-nums">
          {plan.stopLossPrice !== null && (
            <span className={plan.isTrailingStop ? 'text-positive-700' : 'text-negative-600'}>
              {plan.isTrailingStop ? 'TS' : 'SL'} {formatIdr(plan.stopLossPrice)}
            </span>
          )}
          <span className="text-positive-700">
            Entry {formatIdr(plan.entryZone.low)}–{formatIdr(plan.entryZone.high)}
          </span>
          <span className="text-brand-700">TP1 {formatIdr(plan.tp1.price)}</span>
          <span className="font-semibold text-brand-700">TP2 {formatIdr(plan.tp2.price)}</span>
        </div>
      </div>

      {/* 4 Crisp Price Level Cards with Transparent Anchor Attribution */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Entry Zone */}
        <div className="rounded-xl border border-positive-500/35 bg-positive-50/45 p-3.5">
          <div className="text-[11px] font-semibold tracking-wide text-positive-700 uppercase">
            <TermTooltip label={tp.entryZoneLabel} definition={tp.entryZoneTooltip} />
          </div>
          <div className="mt-1.5 font-mono text-base font-bold text-ink tabular-nums">
            {formatIdr(plan.entryZone.low)} – {formatIdr(plan.entryZone.high)}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {plan.entryAnchor ? tp.anchors[plan.entryAnchor] : ''}
          </div>
        </div>

        {/* 2. Hold Zone */}
        <div className="rounded-xl border border-border bg-subtle/40 p-3.5">
          <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
            <TermTooltip label={tp.holdZoneLabel} definition={tp.holdZoneTooltip} />
          </div>
          <div className="mt-1.5 font-mono text-base font-bold text-ink tabular-nums">
            {plan.holdZone
              ? `${formatIdr(plan.holdZone.low)} – ${formatIdr(plan.holdZone.high)}`
              : '–'}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {tp.statusLabels[plan.status]}
          </div>
        </div>

        {/* 3. TP 1 & TP 2 */}
        <div className="rounded-xl border border-brand-500/35 bg-brand-50/40 p-3.5">
          <div className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-brand-700 uppercase">
            <Target className="h-3 w-3 shrink-0" aria-hidden="true" />
            <TermTooltip label="TP 1 & TP 2" definition={tp.tpTooltip} />
          </div>
          <div className="mt-1.5 space-y-2">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted">TP 1</span>
                <div className="text-right font-mono tabular-nums">
                  <span className="text-sm font-bold text-ink">{formatIdr(plan.tp1.price)}</span>{' '}
                  <span
                    className={cn(
                      'text-[11px] font-semibold',
                      plan.tp1.upsideFromCurrentPct >= 0
                        ? 'text-positive-700'
                        : 'text-negative-600',
                    )}
                  >
                    ({formatPercent(plan.tp1.upsideFromCurrentPct, true)})
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                <span className="truncate">{tp.anchors[plan.tp1.anchor]}</span>
                {plan.tp1.vsUserAvgPct !== null ? (
                  <span
                    className={cn(
                      'shrink-0 font-mono font-semibold',
                      plan.tp1.vsUserAvgPct >= 0 ? 'text-positive-700' : 'text-negative-600',
                    )}
                  >
                    {tp.vsAvgLabel} {formatPercent(plan.tp1.vsUserAvgPct, true)}
                  </span>
                ) : (
                  <span className="shrink-0 font-mono">
                    {formatPercent(plan.tp1.netUpsideFromEntryPct, true)} net
                  </span>
                )}
              </div>
            </div>

            <div className="border-t border-brand-500/15 pt-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-muted">TP 2</span>
                <div className="text-right font-mono tabular-nums">
                  <span className="text-sm font-bold text-ink">{formatIdr(plan.tp2.price)}</span>{' '}
                  <span
                    className={cn(
                      'text-[11px] font-semibold',
                      plan.tp2.upsideFromCurrentPct >= 0
                        ? 'text-positive-700'
                        : 'text-negative-600',
                    )}
                  >
                    ({formatPercent(plan.tp2.upsideFromCurrentPct, true)})
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                <span className="truncate">{tp.anchors[plan.tp2.anchor]}</span>
                {plan.tp2.vsUserAvgPct !== null ? (
                  <span
                    className={cn(
                      'shrink-0 font-mono font-semibold',
                      plan.tp2.vsUserAvgPct >= 0 ? 'text-positive-700' : 'text-negative-600',
                    )}
                  >
                    {tp.vsAvgLabel} {formatPercent(plan.tp2.vsUserAvgPct, true)}
                  </span>
                ) : (
                  <span className="shrink-0 font-mono">
                    {formatPercent(plan.tp2.netUpsideFromEntryPct, true)} net
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 4. Stop-Loss Ref (or Trailing Stop when in profit) & Risk : Reward */}
        <div
          className={cn(
            'rounded-xl border p-3.5',
            plan.isTrailingStop
              ? 'border-positive-500/35 bg-positive-50/35'
              : 'border-negative-500/30 bg-negative-50/35',
          )}
        >
          <div
            className={cn(
              'flex items-center gap-1 text-[11px] font-semibold tracking-wide uppercase',
              plan.isTrailingStop ? 'text-positive-700' : 'text-negative-600',
            )}
          >
            {plan.isTrailingStop && <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />}
            <TermTooltip
              label={plan.isTrailingStop ? tp.trailingStopLabel : tp.stopLossLabel}
              definition={plan.isTrailingStop ? tp.trailingStopTooltip : tp.stopLossTooltip}
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-base font-bold text-ink">
              {plan.stopLossPrice !== null ? formatIdr(plan.stopLossPrice) : '–'}
            </span>
            {plan.stopLossRiskPct !== null && (
              <span className="text-[11px] font-semibold text-negative-600">
                ({formatPercent(plan.stopLossRiskPct, true)})
              </span>
            )}
          </div>
          {plan.tp1.riskReward !== null && plan.tp2.riskReward !== null && (
            <div className="mt-1 text-[11px] text-muted">
              {tp.riskRewardLabel}:{' '}
              <span className="font-mono font-semibold text-ink">
                1:{plan.tp1.riskReward.toFixed(1)}
              </span>{' '}
              /{' '}
              <span className="font-mono font-semibold text-ink">
                1:{plan.tp2.riskReward.toFixed(1)}
              </span>
            </div>
          )}
          {plan.stopLossAnchor && (
            <div className="mt-0.5 text-[10px] text-muted">{tp.anchors[plan.stopLossAnchor]}</div>
          )}
        </div>
      </div>

      {/* Plain-Language Beginner Action Guide + Position Sizing Tip + Simulator Deep-Links */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-subtle/30 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs leading-relaxed text-ink/90">
          <div className="font-semibold text-ink">{tp.guideTitle}</div>
          <p className="text-muted">{guideText}</p>
          <p className="text-[11px] text-muted/90">{sizingTip}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            to={`/simulator?${simBaseParam}&tab=pyramiding`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand-500/50 hover:text-brand-700"
          >
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            {tp.simulateEntryBtn}
          </Link>
          <Link
            to={`/simulator?${simBaseParam}&tab=takeProfit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-700"
          >
            {tp.simulateTpBtn}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* OJK Non-Advisory Footnote */}
      <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
        <span>{tp.disclaimer}</span>
      </div>
    </Card>
  );
}
