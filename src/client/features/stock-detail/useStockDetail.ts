import { useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import type { IdxMarketQuoteDto, MarketStockDto, WatchlistItemDto } from '@/shared/contracts';
import {
  buildStockQuickSummary,
  buildTradePlan,
  calculateRadarSignal,
  calculateValuation,
  round2,
} from '@/shared/domain';
import type { EditableHoldingRow } from '@/client/components/stock/HoldingTranchesEditor';
import {
  useEnsureWatchlistItem,
  useFetchIdxQuote,
  useMergedCatalog,
  useUpdateWatchlistItem,
  useWatchlistItem,
} from '@/client/features/watchlist/useWatchlist';
import { useI18n } from '@/client/i18n/useI18n';
import { useToast } from '@/client/lib/useToast';

export type DetailTab = 'overview' | 'fundamental' | 'technical' | 'position';

export interface WhatIfDraft {
  targetPer?: string;
  targetPbv?: string;
  discountRatePct?: string;
}

export function useStockDetail() {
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
  const [draft, setDraft] = useState<WhatIfDraft>({});

  // Resolve stock seamlessly from either /stocks/:ticker (zero-write) or /watchlist/:id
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
  }, [
    stock,
    effectivePrice,
    liveValuation,
    liveSignal,
    effectiveTechnical,
    effectivePerformance,
    lang,
  ]);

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
              operatingMarginPct: pickOpt(
                qf.operatingMarginPct,
                stock.fundamentals.operatingMarginPct,
              ),
              netMarginPct: pickOpt(qf.netMarginPct, stock.fundamentals.netMarginPct),
              revenueGrowthPct: pickOpt(qf.revenueGrowthPct, stock.fundamentals.revenueGrowthPct),
              netIncomeGrowthPct: pickOpt(
                qf.netIncomeGrowthPct,
                stock.fundamentals.netIncomeGrowthPct,
              ),
              currentRatio: pickOpt(qf.currentRatio, stock.fundamentals.currentRatio),
              netDebtToEbitda: pickOpt(qf.netDebtToEbitda, stock.fundamentals.netDebtToEbitda),
              equityToAssetsPct: pickOpt(
                qf.equityToAssetsPct,
                stock.fundamentals.equityToAssetsPct,
              ),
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

  const isLoading = normalizedTicker ? isCatalogLoading && !stock : isByIdLoading && !stock;
  const isMutating = ensureMutation.isPending || updateMutation.isPending;

  return {
    id,
    backTo,
    stock,
    personalRecord,
    customGroups,
    benchmark: merged?.benchmark ?? null,
    activeTab,
    setActiveTab,
    editModalOpen,
    setEditModalOpen,
    methodologyOpen,
    setMethodologyOpen,
    createGroupOpen,
    setCreateGroupOpen,
    activeHoldingRows,
    setHoldingDraft,
    draft,
    setDraft,
    targetPer,
    targetPbv,
    discountRatePct,
    effectivePrice,
    effectiveTechnical,
    effectivePerformance,
    liveValuation,
    liveSignal,
    quickSummary,
    tradePlan,
    isLoading,
    isByIdError,
    isMutating,
    isSyncing: fetchQuoteMutation.isPending,
    savePosition,
    saveWhatIf,
    handleSyncData,
  };
}
