import { Activity, BarChart2, Gauge, Layers } from 'lucide-react';
import type { TechnicalDto } from '@/shared/contracts';
import type { RadarSignalSummary, TechnicalPhase } from '@/shared/domain';
import { Badge, Card, cn, TermTooltip, type BadgeTone } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatCompactLots, formatIdr, formatPercent } from '@/client/lib/formatters';

function phaseTone(phase: TechnicalPhase): BadgeTone {
  if (phase === 'UPTREND') return 'positive';
  if (phase === 'DOWNTREND') return 'negative';
  if (phase === 'CONSOLIDATION') return 'warning';
  return 'neutral';
}

function diffFromPricePct(currentPrice: number, level: number | null): number | null {
  if (level === null || level <= 0 || currentPrice <= 0) return null;
  return ((currentPrice - level) / level) * 100;
}

function distanceToLevelPct(currentPrice: number, level: number | null): number | null {
  if (level === null || level <= 0 || currentPrice <= 0) return null;
  return ((level - currentPrice) / currentPrice) * 100;
}

export function TechnicalAnalysisSection({
  currentPrice,
  technical,
  signal,
}: {
  currentPrice: number;
  technical: TechnicalDto;
  signal: RadarSignalSummary;
}) {
  const { t, lang } = useI18n();
  const evalTech = signal.technical;

  const hasAnyTechnical =
    technical.ema20 !== null ||
    technical.ema50 !== null ||
    technical.sma200 !== null ||
    technical.rsi14 !== null ||
    technical.macd !== null ||
    technical.volume !== null;

  if (!hasAnyTechnical) {
    return (
      <Card variant="display" className="p-6 text-center">
        <Activity className="mx-auto h-8 w-8 text-muted/45" aria-hidden="true" />
        <p className="mt-2 text-xs text-muted">{t.detail.noTechnicalData}</p>
      </Card>
    );
  }

  const maItems = [
    { label: 'EMA 20', value: technical.ema20, tip: t.glossary.ema20 },
    { label: 'EMA 50', value: technical.ema50, tip: t.glossary.ema50 },
    { label: 'SMA 200', value: technical.sma200, tip: t.glossary.sma200 },
  ];

  const rsiLabel =
    technical.rsi14 === null
      ? '-'
      : technical.rsi14 >= 70
        ? t.detail.rsiOverbought
        : technical.rsi14 <= 30
          ? t.detail.rsiOversold
          : technical.rsi14 >= 50
            ? t.detail.rsiBullish
            : t.detail.rsiNeutralWeak;

  const rsiTone: BadgeTone =
    technical.rsi14 === null
      ? 'neutral'
      : technical.rsi14 >= 70
        ? 'warning'
        : technical.rsi14 <= 30
          ? 'info'
          : technical.rsi14 >= 50
            ? 'positive'
            : 'neutral';

  const srLadder = [
    { label: '52W High', price: technical.high52w, kind: 'resistance' as const },
    { label: 'Pivot R1', price: technical.pivotR1, kind: 'resistance' as const },
    { label: t.detail.currentPrice, price: currentPrice, kind: 'current' as const },
    { label: 'Pivot S1', price: technical.pivotS1, kind: 'support' as const },
    { label: '52W Low', price: technical.low52w, kind: 'support' as const },
  ]
    .filter((row): row is { label: string; price: number; kind: 'resistance' | 'current' | 'support' } => row.price !== null)
    .sort((a, b) => b.price - a.price);

  return (
    <div className="space-y-4">
      {/* Top Strip: Trend Phase + Technical Momentum Score + Volume Activity */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        <Card variant="display" className="flex items-center justify-between p-4">
          <div>
            <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              {t.detail.marketPhaseLabel}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge tone={phaseTone(evalTech.phase)}>{t.detail.phases[evalTech.phase]}</Badge>
            </div>
            {evalTech.totalSignals > 0 && (
              <div className="mt-1.5 font-mono text-xs text-muted tabular-nums">
                {evalTech.bullishSignals}/{evalTech.totalSignals} {t.detail.bullishIndicators}
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              <TermTooltip label="TMS" definition={t.glossary.tms} />
            </div>
            <div
              className={cn(
                'mt-0.5 font-mono text-2xl font-extrabold tabular-nums',
                evalTech.score === null
                  ? 'text-muted'
                  : evalTech.score >= 65
                    ? 'text-positive-700'
                    : evalTech.score >= 40
                      ? 'text-warning-700'
                      : 'text-negative-600',
              )}
            >
              {evalTech.score !== null ? evalTech.score : '–'}
              <span className="text-xs font-medium text-muted">/100</span>
            </div>
          </div>
        </Card>

        <Card variant="display" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              {t.detail.volumeLabel}
            </span>
            <BarChart2 className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-ink tabular-nums">
            {formatCompactLots(technical.volume, lang)}
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted">
            <span>{t.detail.volRatioLabel}:</span>
            <span
              className={cn(
                'rounded px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums',
                (technical.relativeVolume ?? 0) >= 1.5
                  ? 'bg-brand-50 text-brand-700'
                  : 'bg-subtle text-ink',
              )}
            >
              {technical.relativeVolume !== null ? `${technical.relativeVolume.toFixed(2)}x` : '-'}
            </span>
          </div>
        </Card>

        <Card variant="display" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              <TermTooltip label="RSI (14)" definition={t.glossary.rsi14} /> &amp;{' '}
              <TermTooltip label="ADX (14)" definition={t.glossary.adx14} />
            </span>
            <Gauge className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-bold text-ink tabular-nums">
              {technical.rsi14 !== null ? technical.rsi14.toFixed(1) : '-'}
            </span>
            <Badge tone={rsiTone}>{rsiLabel}</Badge>
          </div>
          <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-muted tabular-nums">
            <span>ADX: {technical.adx14 !== null ? technical.adx14.toFixed(1) : '-'}</span>
            <span>
              <TermTooltip label="ATR(14)" definition={t.glossary.atr14} />:{' '}
              {technical.atr14 !== null ? formatIdr(technical.atr14) : '-'}
            </span>
          </div>
        </Card>
      </div>

      {/* Moving Averages & MACD Row */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {maItems.map((ma) => {
          const diff = diffFromPricePct(currentPrice, ma.value);
          const isAbove = diff !== null && diff >= 0;
          return (
            <Card key={ma.label} variant="display" className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
                  <TermTooltip label={ma.label} definition={ma.tip} />
                </span>
                {diff !== null && (
                  <span
                    className={cn(
                      'font-mono text-[11px] font-bold tabular-nums',
                      isAbove ? 'text-positive-700' : 'text-negative-600',
                    )}
                  >
                    {formatPercent(diff, true)}
                  </span>
                )}
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-ink tabular-nums">
                {formatIdr(ma.value)}
              </div>
              <div className="mt-1 text-[11px] text-muted">
                {diff === null ? '-' : isAbove ? t.detail.priceAboveMa : t.detail.priceBelowMa}
              </div>
            </Card>
          );
        })}

        <Card variant="display" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              <TermTooltip label="MACD (12, 26, 9)" definition={t.glossary.macd} />
            </span>
            {evalTech.macdHistogram !== null && (
              <span
                className={cn(
                  'font-mono text-[11px] font-bold tabular-nums',
                  evalTech.macdHistogram >= 0 ? 'text-positive-700' : 'text-negative-600',
                )}
              >
                Hist {evalTech.macdHistogram >= 0 ? '+' : ''}
                {evalTech.macdHistogram.toFixed(1)}
              </span>
            )}
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold text-ink tabular-nums">
            {technical.macd !== null ? technical.macd.toFixed(2) : '-'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-muted tabular-nums">
            Signal: {technical.macdSignal !== null ? technical.macdSignal.toFixed(2) : '-'}
          </div>
        </Card>
      </div>

      {/* 52-Week Range & Support/Resistance Ladder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card variant="display" className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-muted uppercase">
              {t.detail.range52wLabel}
            </span>
            {evalTech.distanceFrom52wHighPct !== null && (
              <span className="font-mono text-xs font-semibold text-muted tabular-nums">
                {formatPercent(evalTech.distanceFrom52wHighPct, true)} {t.detail.from52wHigh}
              </span>
            )}
          </div>

          {technical.low52w !== null && technical.high52w !== null ? (
            <div className="space-y-2.5">
              <div className="relative h-3 w-full rounded-full bg-subtle">
                <div
                  className="h-full rounded-full bg-brand-600/35"
                  style={{ width: `${evalTech.range52wPct ?? 0}%` }}
                />
                <div
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-brand-solid shadow-xs"
                  style={{ left: `${evalTech.range52wPct ?? 0}%` }}
                  title={`${t.detail.currentPrice}: ${formatIdr(currentPrice)}`}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                <div>
                  <span className="block text-[10px] text-muted">52W Low</span>
                  <span className="font-bold text-ink">{formatIdr(technical.low52w)}</span>
                </div>
                <div className="text-center">
                  <span className="block text-[10px] text-muted">{t.detail.currentPrice}</span>
                  <span className="font-bold text-brand-700">{formatIdr(currentPrice)}</span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] text-muted">52W High</span>
                  <span className="font-bold text-ink">{formatIdr(technical.high52w)}</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">-</p>
          )}
        </Card>

        <Card variant="display" className="space-y-3 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
            <Layers className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
            <TermTooltip
              label={t.detail.supportResistanceTitle}
              definition={t.glossary.supportResistance}
            />
          </div>

          <div className="divide-y divide-border/70">
            {srLadder.map((row) => {
              const dist = distanceToLevelPct(currentPrice, row.price);
              return (
                <div
                  key={row.label}
                  className={cn(
                    'flex items-center justify-between py-2 text-xs',
                    row.kind === 'current' && 'rounded-md bg-brand-50/70 px-2 font-bold',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        row.kind === 'resistance' && 'bg-negative-600/80',
                        row.kind === 'current' && 'bg-brand-solid',
                        row.kind === 'support' && 'bg-positive-600/80',
                      )}
                    />
                    <span className={row.kind === 'current' ? 'text-brand-700' : 'text-ink'}>
                      {row.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="font-semibold text-ink">{formatIdr(row.price)}</span>
                    <span
                      className={cn(
                        'w-16 text-right text-[11px] font-semibold',
                        row.kind === 'current'
                          ? 'text-brand-700'
                          : (dist ?? 0) >= 0
                            ? 'text-positive-700'
                            : 'text-negative-600',
                      )}
                    >
                      {row.kind === 'current' ? t.detail.nowLabel : formatPercent(dist, true)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <p className="text-[11px] text-muted">{t.detail.technicalNote}</p>
    </div>
  );
}
