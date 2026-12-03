import {
  Activity,
  ArrowLeft,
  BarChart3,
  Briefcase,
  Calculator,
  Clock,
  Info,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  buildStockQuickSummary,
  buildTradePlan,
  calculateRadarSignal,
  calculateValuation,
  round2,
  type DerQualityFlag,
  type RoeQualityFlag,
  type ValueTrapRiskLevel,
} from '@/shared/domain';
import type { IdxMarketQuoteDto, MarketStockDto, WatchlistItemDto } from '@/shared/contracts';
import {
  Badge,
  Button,
  Card,
  cn,
  Field,
  Input,
  SectionHeader,
  Skeleton,
  TermTooltip,
  type BadgeTone,
} from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import {
  formatCompactIdr,
  formatCompactLots,
  formatIdr,
  formatMultiple,
  formatPercent,
  formatShortDate,
} from '@/client/lib/formatters';
import { useToast } from '@/client/lib/useToast';
import { statusTone } from '@/client/lib/valuationTone';
import { QualityBreakdownCard } from '@/client/features/radar/QualityBreakdownCard';
import { QualityScoreBadge } from '@/client/features/radar/QualityScoreBadge';
import { SignalBadge, SignalMethodologyModal } from '@/client/features/radar/SignalBadge';
import { AddToWatchlistMenu } from './AddToWatchlistMenu';
import { CustomWatchlistModal } from './CustomWatchlistModal';
import { FairValueRangeBar } from './FairValueRangeBar';
import {
  HoldingTranchesEditor,
  type EditableHoldingRow,
} from './HoldingTranchesEditor';
import { PerformanceSection } from './PerformanceSection';
import { QuickSummaryCard } from './QuickSummaryCard';
import { StockFormModal } from './StockFormModal';
import { TechnicalAnalysisSection } from './TechnicalAnalysisSection';
import { TradePlanCard } from './TradePlanCard';
import {
  useEnsureWatchlistItem,
  useFetchIdxQuote,
  useMergedCatalog,
  useUpdateWatchlistItem,
  useWatchlistItem,
} from './useWatchlist';

type DetailTab = 'overview' | 'fundamental' | 'technical' | 'position';

function roeTone(flag: RoeQualityFlag): BadgeTone {
  if (flag === 'STRONG') return 'positive';
  if (flag === 'MODERATE') return 'warning';
  if (flag === 'WEAK') return 'negative';
  return 'neutral';
}

function derTone(flag: DerQualityFlag): BadgeTone {
  if (flag === 'NOT_APPLICABLE_BANKING') return 'info';
  if (flag === 'HEALTHY') return 'positive';
  if (flag === 'MODERATE') return 'warning';
  if (flag === 'HIGH_LEVERAGE') return 'negative';
  return 'neutral';
}

function shieldTone(level: ValueTrapRiskLevel): BadgeTone {
  if (level === 'CLEAR') return 'positive';
  if (level === 'WATCH') return 'warning';
  return 'negative';
}

export function StockDetailPage() {
  const { id, ticker: tickerParam } = useParams<{ id?: string; ticker?: string }>();
  const location = useLocation();
  const { t, lang } = useI18n();
  const { showToast } = useToast();

  const normalizedTicker = tickerParam ? tickerParam.trim().toUpperCase() : undefined;
  const {
    merged,
    personalItems,
    customGroups,
    isLoading: isCatalogLoading,
  } = useMergedCatalog(true);
  const {
    data: fetchedById,
    isLoading: isByIdLoading,
    isError: isByIdError,
  } = useWatchlistItem(id);

  const ensureMutation = useEnsureWatchlistItem();
  const updateMutation = useUpdateWatchlistItem();
  const fetchQuoteMutation = useFetchIdxQuote();

  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [syncedQuote, setSyncedQuote] = useState<IdxMarketQuoteDto | null>(null);
  const [holdingDraft, setHoldingDraft] = useState<EditableHoldingRow[] | null>(null);
  const [draft, setDraft] = useState<{
    targetPer?: string;
    targetPbv?: string;
    discountRatePct?: string;
  }>({});

  // Resolve stock seamlessly from either /stocks/:ticker (zero-write!) or /watchlist/:id
  const { stock, personalRecord } = useMemo<{
    stock: MarketStockDto | null;
    personalRecord: WatchlistItemDto | null;
  }>(() => {
    if (normalizedTicker) {
      const fromMerged = merged?.byTicker.get(normalizedTicker) ?? null;
      const personal = personalItems.find((p) => p.ticker === normalizedTicker) ?? null;
      return { stock: fromMerged, personalRecord: personal };
    }
    if (fetchedById) {
      const fromMerged = merged?.byTicker.get(fetchedById.ticker) ?? null;
      if (fromMerged) {
        return { stock: fromMerged, personalRecord: fetchedById };
      }
      return {
        stock: {
          watchlistItemId: fetchedById.id,
          ticker: fetchedById.ticker,
          companyName: fetchedById.companyName,
          sector: fetchedById.sector,
          currentPrice: fetchedById.currentPrice,
          openPrice: fetchedById.openPrice,
          dailyChange: fetchedById.dailyChange,
          dailyChangePct: fetchedById.dailyChangePct,
          ownedLots: fetchedById.ownedLots,
          avgBuyPrice: fetchedById.avgBuyPrice,
          holdingTranches: fetchedById.holdingTranches,
          targetBuyPrice: fetchedById.targetBuyPrice,
          investmentThesis: fetchedById.investmentThesis,
          updatedAt: fetchedById.updatedAt,
          isStale: fetchedById.isStale,
          fundamentals: fetchedById.fundamentals,
          valuation: fetchedById.valuation,
          quality: fetchedById.quality,
          technical: fetchedById.technical,
          performance: fetchedById.performance,
          signal: fetchedById.signal,
          customWatchlistIds: customGroups
            .filter((g) => g.tickers.includes(fetchedById.ticker))
            .map((g) => g.id),
        },
        personalRecord: fetchedById,
      };
    }
    return { stock: null, personalRecord: null };
  }, [normalizedTicker, merged, personalItems, fetchedById, customGroups]);

  const backTo = useMemo(() => {
    const stateFrom = (location.state as { from?: string } | null)?.from;
    if (stateFrom && stateFrom.startsWith('/')) return stateFrom;
    if (stock && stock.ownedLots > 0) return '/portfolio';
    return '/screener';
  }, [location.state, stock]);

  const activeHoldingRows: EditableHoldingRow[] = useMemo(() => {
    if (holdingDraft !== null) return holdingDraft;
    return (stock?.holdingTranches ?? []).map((tr, i) => ({
      id: `srv_${i}`,
      lots: String(tr.lots),
      buyPrice: String(tr.buyPrice),
    }));
  }, [holdingDraft, stock]);

  const targetPer =
    draft.targetPer ??
    (stock?.fundamentals.targetPer !== null && stock?.fundamentals.targetPer !== undefined
      ? String(stock.fundamentals.targetPer)
      : '');
  const targetPbv =
    draft.targetPbv ??
    (stock?.fundamentals.targetPbv !== null && stock?.fundamentals.targetPbv !== undefined
      ? String(stock.fundamentals.targetPbv)
      : '');
  const discountRatePct =
    draft.discountRatePct ?? (stock ? String(stock.fundamentals.discountRatePct) : '12');

  const effectivePrice =
    syncedQuote && stock && syncedQuote.ticker === stock.ticker
      ? syncedQuote.currentPrice
      : (stock?.currentPrice ?? 0);

  const effectiveTechnical = useMemo(() => {
    if (!stock) return null;
    if (syncedQuote && syncedQuote.ticker === stock.ticker && syncedQuote.technical) {
      return syncedQuote.technical;
    }
    return stock.technical;
  }, [stock, syncedQuote]);

  const effectivePerformance = useMemo(() => {
    if (!stock) return null;
    if (syncedQuote && syncedQuote.ticker === stock.ticker && syncedQuote.performance) {
      return syncedQuote.performance;
    }
    return stock.performance;
  }, [stock, syncedQuote]);

  const liveValuation = useMemo(() => {
    if (!stock) return null;
    const f = stock.fundamentals;
    return calculateValuation({
      sector: stock.sector,
      currentPrice: effectivePrice,
      eps: f.eps,
      bvps: f.bvps,
      dps: f.dps,
      roePct: f.roePct,
      der: f.der,
      epsGrowthPct: f.epsGrowthPct,
      targetPer: targetPer.trim() ? Number(targetPer) : null,
      targetPbv: targetPbv.trim() ? Number(targetPbv) : null,
      discountRatePct: discountRatePct.trim() ? Number(discountRatePct) : f.discountRatePct,
      projectionYears: f.projectionYears,
      terminalGrowthPct: f.terminalGrowthPct,
    });
  }, [stock, effectivePrice, targetPer, targetPbv, discountRatePct]);

  const liveSignal = useMemo(() => {
    if (!stock || !liveValuation || !effectiveTechnical) return null;
    return calculateRadarSignal({
      currentPrice: effectivePrice,
      fqsScore: stock.quality.score,
      mosPct: liveValuation.mosPct,
      valueTrapRiskLevel: liveValuation.valueTrapShield.riskLevel,
      adtvIdr: stock.fundamentals.adtvIdr,
      technical: {
        currentPrice: effectivePrice,
        ...effectiveTechnical,
      },
    });
  }, [stock, effectivePrice, liveValuation, effectiveTechnical]);

  const quickSummary = useMemo(() => {
    if (!stock || !liveValuation || !liveSignal || !effectiveTechnical || !effectivePerformance) {
      return null;
    }
    return buildStockQuickSummary({
      ticker: stock.ticker,
      currentPrice: effectivePrice,
      valuation: liveValuation,
      quality: stock.quality,
      signal: liveSignal,
      roePct: stock.fundamentals.roePct,
      revenueGrowthPct: stock.fundamentals.revenueGrowthPct,
      adtvIdr: stock.fundamentals.adtvIdr,
      marketCapIdr: stock.fundamentals.marketCapIdr,
      rsi14: effectiveTechnical.rsi14,
      relativeVolume: effectiveTechnical.relativeVolume,
      perf1yPct: effectivePerformance.perf1yPct,
      perfYtdPct: effectivePerformance.perfYtdPct,
      lang,
    });
  }, [stock, effectivePrice, liveValuation, liveSignal, effectiveTechnical, effectivePerformance, lang]);

  const tradePlan = useMemo(() => {
    if (!stock || !liveValuation || !liveSignal || !effectiveTechnical) {
      return null;
    }
    return buildTradePlan({
      currentPrice: effectivePrice,
      fairValueConservative: liveValuation.fairValue.conservative,
      fairValueModerate: liveValuation.fairValue.moderate,
      fairValueOptimistic: liveValuation.fairValue.optimistic,
      valuationStatus: liveValuation.valuationStatus,
      mosPct: liveValuation.mosPct,
      valueTrapRiskLevel: liveValuation.valueTrapShield.riskLevel,
      valueTrapReasons: liveValuation.valueTrapShield.warnings,
      fqsScore: stock.quality.score,
      technicalPhase: liveSignal.technical.phase,
      signalRegime: liveSignal.regime,
      guardrails: liveSignal.guardrails,
      ema20: effectiveTechnical.ema20,
      ema50: effectiveTechnical.ema50,
      sma200: effectiveTechnical.sma200,
      pivotS1: effectiveTechnical.pivotS1,
      pivotR1: effectiveTechnical.pivotR1,
      atr14: effectiveTechnical.atr14,
      rsi14: effectiveTechnical.rsi14,
      adtvIdr: stock.fundamentals.adtvIdr,
      high52w: effectiveTechnical.high52w,
      low52w: effectiveTechnical.low52w,
      avgBuyPrice: stock.ownedLots > 0 ? stock.avgBuyPrice : null,
    });
  }, [stock, effectivePrice, liveValuation, liveSignal, effectiveTechnical]);

  const ensurePersonalId = async (): Promise<string> => {
    if (stock?.watchlistItemId) return stock.watchlistItemId;
    if (personalRecord?.id) return personalRecord.id;
    const ensured = await ensureMutation.mutateAsync(stock!.ticker);
    return ensured.id;
  };

  const savePosition = async () => {
    if (!stock) return;
    const validTranches = activeHoldingRows
      .map((r) => ({
        lots: r.lots.trim() ? Math.round(Number(r.lots)) : 0,
        buyPrice: r.buyPrice.trim() ? round2(Number(r.buyPrice)) : 0,
      }))
      .filter((r) => r.lots >= 1 && r.buyPrice >= 1);

    try {
      const targetId = await ensurePersonalId();
      await updateMutation.mutateAsync({
        id: targetId,
        payload: { holdingTranches: validTranches },
      });
      setHoldingDraft(null);
      showToast(t.detail.positionSaved, 'success');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  const saveWhatIf = async () => {
    if (!stock) return;
    try {
      const targetId = await ensurePersonalId();
      await updateMutation.mutateAsync({
        id: targetId,
        payload: {
          fundamentals: {
            targetPer: targetPer.trim() ? Number(targetPer) : null,
            targetPbv: targetPbv.trim() ? Number(targetPbv) : null,
            discountRatePct: Number(discountRatePct),
          },
        },
      });
      setDraft({});
      showToast(t.detail.savedNotice, 'success');
    } catch {
      showToast(t.common.unexpectedError, 'error');
    }
  };

  const handleSyncData = async () => {
    if (!stock) return;
    try {
      const quote = await fetchQuoteMutation.mutateAsync(stock.ticker);
      setSyncedQuote(quote);

      // Persist live quote into personal record if the user already tracks/owns this stock
      const existingId = stock.watchlistItemId ?? personalRecord?.id;
      if (existingId) {
        const qf = quote.fundamentals;
        const pickOpt = <T,>(val: T | null | undefined, existing: T | null): T | null =>
          val !== undefined ? val : existing;

        await updateMutation.mutateAsync({
          id: existingId,
          payload: {
            currentPrice: quote.currentPrice,
            fundamentals: {
              periodLabel: quote.periodLabel,
              eps: qf.eps,
              bvps: qf.bvps,
              dps: qf.dps,
              roePct: qf.roePct,
              der: qf.der,
              epsGrowthPct: qf.epsGrowthPct,
              marketCapIdr: pickOpt(qf.marketCapIdr, stock.fundamentals.marketCapIdr),
              adtvIdr: pickOpt(qf.adtvIdr, stock.fundamentals.adtvIdr),
              roaPct: pickOpt(qf.roaPct, stock.fundamentals.roaPct),
              roicPct: pickOpt(qf.roicPct, stock.fundamentals.roicPct),
              operatingMarginPct: pickOpt(qf.operatingMarginPct, stock.fundamentals.operatingMarginPct),
              netMarginPct: pickOpt(qf.netMarginPct, stock.fundamentals.netMarginPct),
              revenueGrowthPct: pickOpt(qf.revenueGrowthPct, stock.fundamentals.revenueGrowthPct),
              netIncomeGrowthPct: pickOpt(qf.netIncomeGrowthPct, stock.fundamentals.netIncomeGrowthPct),
              currentRatio: pickOpt(qf.currentRatio, stock.fundamentals.currentRatio),
              netDebtToEbitda: pickOpt(qf.netDebtToEbitda, stock.fundamentals.netDebtToEbitda),
              equityToAssetsPct: pickOpt(qf.equityToAssetsPct, stock.fundamentals.equityToAssetsPct),
              wholesaleDer: pickOpt(qf.wholesaleDer, stock.fundamentals.wholesaleDer),
              cfoToNetIncome: pickOpt(qf.cfoToNetIncome, stock.fundamentals.cfoToNetIncome),
              fcfMarginPct: pickOpt(qf.fcfMarginPct, stock.fundamentals.fcfMarginPct),
              fcfYieldPct: pickOpt(qf.fcfYieldPct, stock.fundamentals.fcfYieldPct),
              cfoPositive: pickOpt(qf.cfoPositive, stock.fundamentals.cfoPositive),
              fcfPositive: pickOpt(qf.fcfPositive, stock.fundamentals.fcfPositive),
              piotroskiFScore: pickOpt(qf.piotroskiFScore, stock.fundamentals.piotroskiFScore),
              altmanZScore: pickOpt(qf.altmanZScore, stock.fundamentals.altmanZScore),
            },
          },
        });
      }
      showToast(t.watchlist.syncSuccess, 'success');
    } catch {
      showToast(t.watchlist.toastSyncFailed, 'error');
    }
  };

  const isLoading = (normalizedTicker ? isCatalogLoading && !stock : isByIdLoading && !stock);

  if (isLoading) {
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
    (id && isByIdError && !stock) ||
    !stock ||
    !liveValuation ||
    !liveSignal ||
    !effectiveTechnical ||
    !effectivePerformance ||
    !quickSummary
  ) {
    return (
      <Card variant="display" className="p-8 text-center">
        <p className="text-sm text-muted">{t.common.unexpectedError}</p>
        <Link to={backTo} className="mt-4 inline-block text-sm font-medium text-brand-700">
          {t.detail.backToWatchlist}
        </Link>
      </Card>
    );
  }

  const isMutating = ensureMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Breadcrumb & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t.detail.backToWatchlist}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <AddToWatchlistMenu
            ticker={stock.ticker}
            memberGroupIds={stock.customWatchlistIds}
            groups={customGroups}
            onCreateWithTicker={() => setCreateGroupOpen(true)}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSyncData}
            disabled={fetchQuoteMutation.isPending || isMutating}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', fetchQuoteMutation.isPending && 'animate-spin')}
              aria-hidden="true"
            />
            {fetchQuoteMutation.isPending ? t.watchlist.syncingData : t.watchlist.syncDataBtn}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEditModalOpen(true)}>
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

      {/* Compact Stock Hero Header Card (Always visible above tabs) */}
      <Card variant="display" className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-ink">
                {stock.ticker}
              </h1>
              <SignalBadge signal={liveSignal} onClick={() => setMethodologyOpen(true)} />
              <QualityScoreBadge quality={stock.quality} compact onClick={() => setActiveTab('fundamental')} />
              <Badge tone={statusTone(liveValuation.valuationStatus)}>
                {t.valuationStatus[liveValuation.valuationStatus]}
              </Badge>
              <Badge tone="neutral">{t.sectors[stock.sector]}</Badge>
              {stock.isStale && (
                <Badge tone="warning">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t.watchlist.staleBadge}
                </Badge>
              )}
            </div>
            <p className="mt-1 font-display text-base font-semibold text-ink/90 sm:text-lg">
              {stock.companyName}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone={roeTone(liveValuation.qualityFlags.roeFlag)}>
                {t.qualityFlags.roe[liveValuation.qualityFlags.roeFlag]}
              </Badge>
              <Badge tone={derTone(liveValuation.qualityFlags.derFlag)}>
                {liveValuation.qualityFlags.derFlag === 'NOT_APPLICABLE_BANKING' && (
                  <Info className="h-3 w-3" aria-hidden="true" />
                )}
                {t.qualityFlags.der[liveValuation.qualityFlags.derFlag]}
              </Badge>
              <Badge tone={shieldTone(liveValuation.valueTrapShield.riskLevel)}>
                {liveValuation.valueTrapShield.riskLevel === 'CLEAR' ? (
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                )}
                {t.valueTrapShield.levels[liveValuation.valueTrapShield.riskLevel]}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:gap-6 lg:text-right">
            <div>
              <div className="text-[11px] font-medium tracking-wide text-muted uppercase">
                {t.detail.currentPrice}
              </div>
              <div className="font-mono text-xl font-bold text-ink tabular-nums">
                {formatIdr(effectivePrice)}
              </div>
              {(stock.dailyChange !== null || stock.dailyChangePct !== null) && (
                <div
                  className={cn(
                    'mt-0.5 font-mono text-xs font-semibold tabular-nums',
                    (stock.dailyChange ?? stock.dailyChangePct ?? 0) > 0
                      ? 'text-positive-700'
                      : (stock.dailyChange ?? stock.dailyChangePct ?? 0) < 0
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
                {t.common.openLabel}
              </div>
              <div className="font-mono text-xl font-semibold text-ink tabular-nums">
                {stock.openPrice !== null ? formatIdr(stock.openPrice) : '–'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium tracking-wide text-muted uppercase">
                {t.watchlist.colFairValue}
              </div>
              <div className="font-mono text-xl font-semibold text-ink tabular-nums">
                {formatIdr(liveValuation.fairValue.moderate)}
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

        {/* Single Authoritative Liquidity & Market Size Strip */}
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
                : '-'}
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

      {/* Clean 4-Tab Progressive Disclosure Navigation */}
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
            aria-selected={activeTab === tabId}
            onClick={() => setActiveTab(tabId)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm cursor-pointer',
              activeTab === tabId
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

      {/* TAB 1: OVERVIEW (Beginner-Friendly Plain-Language Synthesis + Price Plan + Fair Value + Ratios) */}
      {activeTab === 'overview' && (
        <div className="space-y-5 animate-fade-up">
          <QuickSummaryCard
            summary={quickSummary}
            signal={liveSignal}
            quality={stock.quality}
            onOpenMethodology={() => setMethodologyOpen(true)}
          />

          {tradePlan && (
            <TradePlanCard
              ticker={stock.ticker}
              plan={tradePlan}
              ownedLots={stock.ownedLots}
              watchlistItemId={stock.watchlistItemId ?? personalRecord?.id ?? null}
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
              <div className="flex items-center gap-2">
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
                <span className="text-xs font-bold text-ink">
                  <TermTooltip
                    label={t.valueTrapShield.title}
                    definition={t.glossary.valueTrapShield}
                  />
                </span>
              </div>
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

      {/* TAB 2: FUNDAMENTAL & VALUATION (Core-3 Models + What-If + 4-Pillar FQS) */}
      {activeTab === 'fundamental' && (
        <div className="space-y-6 animate-fade-up">
          <section className="space-y-4">
            <SectionHeader
              title={t.detail.sectionCoreMethods}
              subtitle={t.detail.sectionCoreMethodsSub}
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {liveValuation.methods.map((m) => {
                const isPrimaryBankPbv =
                  stock.sector === 'FINANCIALS' && m.method === 'relativePbv';
                const diffPct =
                  m.status === 'VALID' && m.fairValue !== null
                    ? ((m.fairValue - effectivePrice) / m.fairValue) * 100
                    : null;
                return (
                  <Card
                    key={m.method}
                    variant={isPrimaryBankPbv ? 'highlight' : 'display'}
                    className="flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          <TermTooltip
                            label={t.methods[m.method]}
                            definition={t.glossary[m.method]}
                          />
                        </span>
                        {isPrimaryBankPbv && <Badge tone="info">{t.detail.primaryBankRef}</Badge>}
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{t.methodDescriptions[m.method]}</p>
                    </div>
                    <div className="mt-4 border-t border-border/70 pt-3">
                      {m.status === 'VALID' && m.fairValue !== null ? (
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-lg font-bold text-ink tabular-nums">
                            {formatIdr(m.fairValue)}
                          </span>
                          <span
                            className={cn(
                              'font-mono text-xs font-bold tabular-nums',
                              (diffPct ?? 0) >= 30
                                ? 'text-positive-700'
                                : (diffPct ?? 0) >= 0
                                  ? 'text-warning-700'
                                  : 'text-negative-600',
                            )}
                          >
                            MoS {formatPercent(diffPct, true)}
                          </span>
                        </div>
                      ) : (
                        <div className="text-xs text-muted">
                          {m.reasonCode ? t.methodReasons[m.reasonCode] : t.common.na}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>

            {/* Interactive What-If Workbench */}
            <Card variant="editable" className="overflow-hidden p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-editable-header px-5 py-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink">{t.detail.whatIfTitle}</h3>
                  <p className="text-xs text-muted">{t.detail.whatIfSubtitle}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setDraft({})}
                    disabled={Object.keys(draft).length === 0}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.common.reset}
                  </Button>
                  <Button size="sm" onClick={saveWhatIf} disabled={isMutating}>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {isMutating ? t.detail.savingAssumptions : t.detail.saveAssumptions}
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
                <Field label={t.watchlist.form.targetPer} tooltip={t.glossary.targetPer} htmlFor="wi-per">
                  <Input
                    id="wi-per"
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={targetPer}
                    onChange={(e) => setDraft((d) => ({ ...d, targetPer: e.target.value }))}
                    className="font-mono tabular-nums"
                  />
                </Field>
                <Field label={t.watchlist.form.targetPbv} tooltip={t.glossary.targetPbv} htmlFor="wi-pbv">
                  <Input
                    id="wi-pbv"
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={targetPbv}
                    onChange={(e) => setDraft((d) => ({ ...d, targetPbv: e.target.value }))}
                    className="font-mono tabular-nums"
                  />
                </Field>
                <Field
                  label={t.watchlist.form.discountRatePct}
                  tooltip={t.glossary.discountRate}
                  htmlFor="wi-disc"
                >
                  <Input
                    id="wi-disc"
                    type="number"
                    min={1}
                    max={50}
                    step="0.5"
                    value={discountRatePct}
                    onChange={(e) => setDraft((d) => ({ ...d, discountRatePct: e.target.value }))}
                    className="font-mono tabular-nums"
                  />
                </Field>
              </div>
            </Card>
          </section>

          <section className="space-y-4">
            <SectionHeader
              title={t.radar.sectionQualityTitle}
              subtitle={t.radar.sectionQualitySub}
              role="calculated"
              roleLabel={t.common.calculatedTag}
            />
            <QualityBreakdownCard
              quality={stock.quality}
              fundamentals={stock.fundamentals}
              dividendYieldPct={liveValuation.ratios.dividendYieldPct}
              hideLiquidityDuplicates
            />
          </section>
        </div>
      )}

      {/* TAB 3: TECHNICAL & PERFORMANCE */}
      {activeTab === 'technical' && (
        <div className="space-y-6 animate-fade-up">
          <section className="space-y-4">
            <SectionHeader
              title={t.detail.sectionTechnical}
              subtitle={t.detail.sectionTechnicalSub}
              role="calculated"
              roleLabel={t.common.calculatedTag}
            />
            <TechnicalAnalysisSection
              currentPrice={effectivePrice}
              technical={effectiveTechnical}
              signal={liveSignal}
            />
          </section>

          <section className="space-y-4">
            <SectionHeader
              title={t.detail.sectionPerformance}
              subtitle={t.detail.sectionPerformanceSub}
              role="calculated"
              roleLabel={t.common.calculatedTag}
            />
            <PerformanceSection
              ticker={stock.ticker}
              dailyChangePct={stock.dailyChangePct}
              performance={effectivePerformance}
              benchmark={merged?.benchmark ?? null}
            />
          </section>
        </div>
      )}

      {/* TAB 4: MY POSITION & NOTES */}
      {activeTab === 'position' && (
        <div className="space-y-6 animate-fade-up">
          {!stock.watchlistItemId && (
            <div className="flex items-center gap-2 rounded-xl border border-brand-600/25 bg-brand-50/50 px-4 py-2.5 text-xs text-brand-700">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.detail.readOnlyHint}</span>
            </div>
          )}

          <Card variant="editable" className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-editable-header px-5 py-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  {t.detail.myPositionTitle}
                </h3>
                <p className="text-xs text-muted">{t.detail.sectionPositionSub}</p>
              </div>
              <Button size="sm" onClick={savePosition} disabled={isMutating}>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {t.detail.savePosition}
              </Button>
            </div>

            <div className="p-5">
              <HoldingTranchesEditor
                rows={activeHoldingRows}
                onChange={setHoldingDraft}
                currentPrice={effectivePrice}
              />
            </div>
          </Card>

          <Card variant="display" className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-ink">{t.detail.thesisTitle}</h3>
              <Button variant="secondary" size="sm" onClick={() => setEditModalOpen(true)}>
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                {t.detail.editStock}
              </Button>
            </div>
            {stock.targetBuyPrice !== null && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-brand-600/30 bg-brand-50/60 px-3 py-1.5 text-xs">
                <span className="text-muted">{t.detail.targetBuy}:</span>
                <strong className="font-mono text-brand-700 tabular-nums">
                  {formatIdr(stock.targetBuyPrice)}
                </strong>
              </div>
            )}
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink/90">
              {stock.investmentThesis || (
                <span className="text-muted">{t.detail.noThesis}</span>
              )}
            </p>
            <div className="border-t border-border/70 pt-2.5 text-[11px] text-muted">
              {t.detail.updatedAt}: {formatShortDate(stock.updatedAt, lang)} ·{' '}
              {t.detail.corporateActionNote}
            </div>
          </Card>
        </div>
      )}

      {/* Modals */}
      <StockFormModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        editingItem={personalRecord}
        prefillStock={personalRecord ? null : stock}
      />

      <CustomWatchlistModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        initialTicker={stock.ticker}
      />

      <SignalMethodologyModal
        open={methodologyOpen}
        onClose={() => setMethodologyOpen(false)}
      />
    </div>
  );
}
