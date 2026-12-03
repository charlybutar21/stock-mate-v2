import { TrendingDown, TrendingUp } from 'lucide-react';
import type { IhsgBenchmarkDto, PerformanceDto } from '@/shared/contracts';
import { Badge, Card, cn, TermTooltip } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatPercent } from '@/client/lib/formatters';

interface HorizonItem {
  key: string;
  label: string;
  stockPct: number | null;
  ihsgPct: number | null;
}

export function PerformanceSection({
  ticker,
  dailyChangePct,
  performance,
  benchmark,
}: {
  ticker: string;
  dailyChangePct: number | null;
  performance: PerformanceDto;
  benchmark?: IhsgBenchmarkDto | null;
}) {
  const { t } = useI18n();

  const horizons: HorizonItem[] = [
    { key: '1D', label: '1D', stockPct: dailyChangePct, ihsgPct: benchmark?.dailyChangePct ?? null },
    { key: '1W', label: '1W', stockPct: performance.perf1wPct, ihsgPct: benchmark?.perf1wPct ?? null },
    { key: '1M', label: '1M', stockPct: performance.perf1mPct, ihsgPct: benchmark?.perf1mPct ?? null },
    { key: '3M', label: '3M', stockPct: performance.perf3mPct, ihsgPct: benchmark?.perf3mPct ?? null },
    { key: '6M', label: '6M', stockPct: performance.perf6mPct, ihsgPct: benchmark?.perf6mPct ?? null },
    { key: 'YTD', label: 'YTD', stockPct: performance.perfYtdPct, ihsgPct: benchmark?.perfYtdPct ?? null },
    { key: '1Y', label: '1Y', stockPct: performance.perf1yPct, ihsgPct: benchmark?.perf1yPct ?? null },
  ];

  const hasAnyReturn = horizons.some((h) => h.stockPct !== null);

  if (!hasAnyReturn) {
    return (
      <Card variant="display" className="p-6 text-center">
        <p className="text-xs text-muted">{t.detail.noPerformanceData}</p>
      </Card>
    );
  }

  const maxAbs = Math.max(
    10,
    ...horizons.flatMap((h) => [Math.abs(h.stockPct ?? 0), Math.abs(h.ihsgPct ?? 0)]),
  );

  const alpha1y =
    performance.perf1yPct !== null && benchmark?.perf1yPct !== null && benchmark?.perf1yPct !== undefined
      ? performance.perf1yPct - benchmark.perf1yPct
      : null;

  return (
    <Card variant="display" className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <span className="h-2.5 w-2.5 rounded-sm bg-brand-solid" />
            {ticker}
          </span>
          {benchmark && (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span className="h-2.5 w-2.5 rounded-sm bg-muted/45" />
              {t.detail.ihsgBenchmarkLabel}
              {benchmark.close !== null ? ` (${benchmark.close.toLocaleString('en-US')})` : ''}
            </span>
          )}
        </div>

        {alpha1y !== null && (
          <Badge tone={alpha1y >= 0 ? 'positive' : 'negative'}>
            {alpha1y >= 0 ? (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            )}
            1Y {alpha1y >= 0 ? t.detail.outperforming : t.detail.underperforming} (
            {formatPercent(alpha1y, true)})
          </Badge>
        )}
      </div>

      {/* Multi-Horizon Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {horizons.map((h) => {
          const alpha =
            h.stockPct !== null && h.ihsgPct !== null ? h.stockPct - h.ihsgPct : null;
          const barPct =
            h.stockPct !== null ? Math.min(100, Math.round((Math.abs(h.stockPct) / maxAbs) * 100)) : 0;

          return (
            <div
              key={h.key}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-subtle/35 p-3"
            >
              <div>
                <div className="text-[11px] font-bold tracking-wide text-muted uppercase">
                  {h.label}
                </div>
                <div
                  className={cn(
                    'mt-1 font-mono text-base font-extrabold tabular-nums',
                    h.stockPct === null
                      ? 'text-muted'
                      : h.stockPct > 0
                        ? 'text-positive-700'
                        : h.stockPct < 0
                          ? 'text-negative-600'
                          : 'text-ink',
                  )}
                >
                  {formatPercent(h.stockPct, true)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      (h.stockPct ?? 0) >= 0 ? 'bg-positive-600' : 'bg-negative-600',
                    )}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>

              {h.ihsgPct !== null && (
                <div className="mt-2.5 border-t border-border/60 pt-2 font-mono text-[10px] tabular-nums">
                  <div className="flex items-center justify-between text-muted">
                    <span>IHSG</span>
                    <span>{formatPercent(h.ihsgPct, true)}</span>
                  </div>
                  {alpha !== null && (
                    <div
                      className={cn(
                        'mt-0.5 flex items-center justify-between font-semibold',
                        alpha >= 0 ? 'text-positive-700' : 'text-negative-600',
                      )}
                    >
                      <TermTooltip label="Alpha" definition={t.glossary.alphaVsIhsg} />
                      <span>{formatPercent(alpha, true)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
