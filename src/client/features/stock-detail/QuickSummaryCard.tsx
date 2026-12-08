import { AlertTriangle, CheckCircle2, HelpCircle, Sparkles } from 'lucide-react';
import type {
  FundamentalQualitySummary,
  RadarSignalSummary,
  StockQuickSummary,
} from '@/shared/domain';
import { Card, cn } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { SignalBadge } from '@/client/components/stock/SignalBadge';

function gaugeStrokeColor(score: number | null): string {
  if (score === null) return 'stroke-muted/40';
  if (score >= 75) return 'stroke-positive-600';
  if (score >= 60) return 'stroke-brand-600';
  if (score >= 40) return 'stroke-warning-600';
  return 'stroke-negative-600';
}

function pillarBarColor(score: number | null): string {
  if (score === null) return 'bg-muted/30';
  if (score >= 75) return 'bg-positive-600';
  if (score >= 55) return 'bg-brand-600';
  if (score >= 40) return 'bg-warning-600';
  return 'bg-negative-600';
}

export function QuickSummaryCard({
  summary,
  signal,
  quality,
  onOpenMethodology,
}: {
  summary: StockQuickSummary;
  signal: RadarSignalSummary;
  quality: FundamentalQualitySummary;
  onOpenMethodology: () => void;
}) {
  const { t } = useI18n();
  const clampedScore = signal.score !== null ? Math.max(0, Math.min(100, signal.score)) : 0;
  // Semi-circle arc (r=44, circumference half = pi * 44 ≈ 138.23)
  const arcLen = 138.23;
  const dashOffset = arcLen * (1 - clampedScore / 100);

  return (
    <Card variant="display" className="overflow-hidden p-0">
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* Left 2/3: Deterministic Executive Summary + Strengths / Watchouts */}
        <div className="space-y-4 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-brand-700 uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.detail.quickSummaryTitle}</span>
              </div>
              <h2 className="mt-1 font-display text-base font-bold leading-snug text-ink sm:text-lg">
                {summary.headline}
              </h2>
            </div>
          </div>

          <div className="space-y-2 text-sm leading-relaxed text-ink/85">
            {summary.paragraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            {/* Strengths */}
            <div className="rounded-xl border border-positive-600/25 bg-positive-50/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-positive-700 uppercase">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.detail.strengthsTitle}</span>
              </div>
              {summary.strengths.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs text-ink">
                  {summary.strengths.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-positive-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-muted">
                  Grade {quality.grade} · {t.radar.quadrantLabels[quality.qarpQuadrant]}
                </p>
              )}
            </div>

            {/* Watchouts */}
            <div className="rounded-xl border border-warning-600/25 bg-warning-50/45 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-warning-700 uppercase">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.detail.watchoutsTitle}</span>
              </div>
              {summary.watchouts.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs text-ink">
                  {summary.watchouts.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-positive-700">{t.detail.noWatchouts}</p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-muted">{t.detail.quickSummarySub}</p>
        </div>

        {/* Right 1/3: Composite Signal Gauge + 3 Pillars + Guardrails */}
        <div className="flex flex-col justify-between space-y-4 bg-subtle/35 p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-muted uppercase">
                {t.detail.signalScoreTitle}
              </span>
              <button
                type="button"
                onClick={onOpenMethodology}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer"
              >
                <HelpCircle className="h-3 w-3" aria-hidden="true" />
                {t.radar.signalMethodologyBtn}
              </button>
            </div>

            {/* Pure-SVG Semi-Circular Gauge */}
            <div className="mt-3 flex flex-col items-center">
              <svg
                viewBox="0 0 110 64"
                className="h-24 w-44"
                role="img"
                aria-label={`${t.detail.signalScoreTitle}: ${signal.score ?? 'N/A'} / 100`}
              >
                <path
                  d="M 11 54 A 44 44 0 0 1 99 54"
                  fill="none"
                  className="stroke-border"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                {signal.score !== null && (
                  <path
                    d="M 11 54 A 44 44 0 0 1 99 54"
                    fill="none"
                    className={cn('transition-all duration-500', gaugeStrokeColor(signal.score))}
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={arcLen}
                    strokeDashoffset={dashOffset}
                  />
                )}
                <text
                  x="55"
                  y="45"
                  textAnchor="middle"
                  className="fill-ink font-mono text-[20px] font-extrabold"
                >
                  {signal.score !== null ? signal.score : '–'}
                </text>
                <text
                  x="55"
                  y="58"
                  textAnchor="middle"
                  className="fill-muted font-mono text-[8px] font-semibold"
                >
                  / 100
                </text>
              </svg>

              <div className="mt-1">
                <SignalBadge signal={signal} />
              </div>
            </div>

            {/* 3 Pillar Bars */}
            <div className="mt-4 space-y-2.5">
              {(
                [
                  { label: t.detail.pillarFundamental, score: signal.pillars.fundamental },
                  { label: t.detail.pillarValuation, score: signal.pillars.valuation },
                  { label: t.detail.pillarTechnical, score: signal.pillars.technical },
                ] as const
              ).map((pillar) => (
                <div key={pillar.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">{pillar.label}</span>
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {pillar.score !== null ? `${pillar.score}/100` : '–'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/70">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-300',
                        pillarBarColor(pillar.score),
                      )}
                      style={{
                        width: `${pillar.score !== null ? Math.max(4, pillar.score) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Active Signal Guardrail Notice */}
          {signal.guardrails.length > 0 && signal.rawScore !== null && signal.score !== null && (
            <div className="rounded-lg border border-warning-600/35 bg-warning-50/75 p-2.5 text-[11px]">
              <div className="flex items-center justify-between font-semibold text-warning-700">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t.common.cappedBadge}
                </span>
                <span className="font-mono tabular-nums">
                  {signal.rawScore} → {signal.score}
                </span>
              </div>
              <p className="mt-1 text-ink/90">
                {t.radar.signalGuardrails[signal.guardrails[0]!]}
              </p>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
