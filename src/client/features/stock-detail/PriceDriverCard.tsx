import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Minus,
  Newspaper,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { PriceDriverAnalysisDto } from '@/shared/contracts';
import type { NewsCatalystTag, PriceDriverImpact } from '@/shared/domain';
import { Badge, Button, Card, cn, Skeleton, type BadgeTone } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatPercent, formatShortDate } from '@/client/lib/formatters';

function directionTone(dir: PriceDriverAnalysisDto['direction']): BadgeTone {
  if (dir === 'UP') return 'positive';
  if (dir === 'DOWN') return 'negative';
  return 'neutral';
}

function impactDot(impact: PriceDriverImpact): string {
  if (impact === 'POSITIVE') return 'bg-positive-600';
  if (impact === 'NEGATIVE') return 'bg-negative-600';
  return 'bg-muted';
}

function catalystTone(tag: NewsCatalystTag): BadgeTone {
  if (tag === 'EARNINGS' || tag === 'DIVIDEND_CORP_ACTION') return 'info';
  if (tag === 'REGULATION_RISK') return 'warning';
  if (tag === 'ANALYST_FLOW') return 'positive';
  return 'neutral';
}

function signedPctTone(val: number | null): string {
  if (val === null) return 'text-muted';
  if (val > 0) return 'text-positive-700';
  if (val < 0) return 'text-negative-600';
  return 'text-muted';
}

export function PriceDriverCard({
  analysis,
  isLoading,
  isError,
  isRefreshing,
  onRefresh,
  onRetry,
}: {
  analysis: PriceDriverAnalysisDto | null;
  isLoading: boolean;
  isError: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onRetry: () => void;
}) {
  const { t, lang } = useI18n();

  if (isLoading && !analysis) {
    return (
      <Card variant="display" className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-5 w-64" />
          <Skeleton className="h-8 w-28" />
        </div>
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </Card>
    );
  }

  if (isError && !analysis) {
    return (
      <Card variant="display" className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-display text-sm font-bold text-ink">{t.priceDriver.title}</h2>
          <p className="mt-0.5 text-xs text-muted">{t.priceDriver.errorTitle}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t.priceDriver.retryBtn}
        </Button>
      </Card>
    );
  }

  if (!analysis) return null;

  const DirectionIcon =
    analysis.direction === 'UP'
      ? TrendingUp
      : analysis.direction === 'DOWN'
        ? TrendingDown
        : Minus;

  const accentBorder =
    analysis.direction === 'UP'
      ? 'border-positive-600/30'
      : analysis.direction === 'DOWN'
        ? 'border-negative-600/30'
        : 'border-border';

  return (
    <Card variant="display" className={cn('space-y-4 p-5', accentBorder)}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-brand-700 uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t.priceDriver.title}
            </span>
            <Badge tone={directionTone(analysis.direction)}>
              <DirectionIcon className="h-3 w-3" aria-hidden="true" />
              {t.priceDriver.direction[analysis.direction]}
            </Badge>
            <Badge tone="neutral">{t.priceDriver.scope[analysis.scope]}</Badge>
            <Badge tone={analysis.synthesisMode === 'workers_ai' ? 'info' : 'neutral'}>
              {analysis.synthesisMode === 'workers_ai'
                ? t.priceDriver.aiBadge
                : t.priceDriver.deterministicBadge}
            </Badge>
          </div>
          <p className="text-xs text-muted">{t.priceDriver.subtitle}</p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label={t.priceDriver.refreshBtn}
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')}
            aria-hidden="true"
          />
          {isRefreshing ? t.priceDriver.refreshingBtn : t.priceDriver.refreshBtn}
        </Button>
      </div>

      {/* Plain-Language Answer Box */}
      <div
        className={cn(
          'rounded-xl border px-4 py-3.5',
          analysis.direction === 'UP'
            ? 'border-positive-600/20 bg-positive-50/40'
            : analysis.direction === 'DOWN'
              ? 'border-negative-600/20 bg-negative-50/40'
              : 'border-border/80 bg-subtle/40',
        )}
      >
        <p className="font-display text-sm font-bold text-ink sm:text-base">{analysis.headline}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink/85">{analysis.summary}</p>
      </div>

      {/* Benchmark Attribution Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-border/75 bg-subtle/35 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.priceDriver.benchmarks.stockToday}
          </div>
          <div
            className={cn(
              'mt-0.5 inline-flex items-center gap-0.5 font-mono text-sm font-bold tabular-nums',
              signedPctTone(analysis.dailyChangePct),
            )}
          >
            {analysis.dailyChangePct !== null && analysis.dailyChangePct > 0 && (
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {analysis.dailyChangePct !== null && analysis.dailyChangePct < 0 && (
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {formatPercent(analysis.dailyChangePct, true)}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/35 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.priceDriver.benchmarks.ihsgToday}
          </div>
          <div
            className={cn(
              'mt-0.5 font-mono text-sm font-bold tabular-nums',
              signedPctTone(analysis.ihsgChangePct),
            )}
          >
            {formatPercent(analysis.ihsgChangePct, true)}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/35 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.priceDriver.benchmarks.sectorMedian}
          </div>
          <div
            className={cn(
              'mt-0.5 font-mono text-sm font-bold tabular-nums',
              signedPctTone(analysis.sectorMedianChangePct),
            )}
          >
            {formatPercent(analysis.sectorMedianChangePct, true)}
          </div>
        </div>
        <div className="rounded-lg border border-border/75 bg-subtle/35 px-3 py-2">
          <div className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            {t.priceDriver.benchmarks.sectorBreadth}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {analysis.sectorAdvancersPct !== null
              ? `${analysis.sectorAdvancersPct}% (${analysis.sectorPeerCount})`
              : '–'}
          </div>
        </div>
      </div>

      {/* Key Factors & Live News */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Detected Drivers */}
        <div className="space-y-2.5 rounded-xl border border-border/75 bg-surface/60 p-4">
          <h3 className="text-xs font-bold tracking-wide text-muted uppercase">
            {t.priceDriver.factorsTitle}
          </h3>
          {analysis.factors.length > 0 ? (
            <ul className="space-y-2.5">
              {analysis.factors.map((factor, idx) => (
                <li key={`${factor.category}-${idx}`} className="flex items-start gap-2.5">
                  <span
                    className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', impactDot(factor.impact))}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink">{factor.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{factor.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{t.priceDriver.noFactors}</p>
          )}
        </div>

        {/* Live News Headlines */}
        <div className="space-y-2.5 rounded-xl border border-border/75 bg-surface/60 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            <h3>{t.priceDriver.newsTitle}</h3>
          </div>
          {analysis.news.length > 0 ? (
            <ul className="space-y-2.5">
              {analysis.news.map((item) => (
                <li
                  key={item.url}
                  className="border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0"
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-start gap-1.5 text-xs font-semibold leading-snug text-ink transition-colors hover:text-brand-700"
                  >
                    <span>{item.title}</span>
                    <ExternalLink
                      className="mt-0.5 h-3 w-3 shrink-0 text-muted group-hover:text-brand-700"
                      aria-hidden="true"
                    />
                  </a>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <Badge tone={catalystTone(item.catalyst)}>
                      {t.priceDriver.catalysts[item.catalyst]}
                    </Badge>
                    <span>{item.source}</span>
                    {item.publishedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(item.publishedAt, lang)}</span>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{t.priceDriver.noNews}</p>
          )}
        </div>
      </div>
    </Card>
  );
}
