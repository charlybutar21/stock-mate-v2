import type {
  CatalogQuery,
  CatalogResponseDto,
  CatalogSummaryDto,
  CustomWatchlistGroupDto,
  IhsgBenchmarkDto,
  MarketStockDto,
  WatchlistItemDto,
} from '@/shared/contracts';
import {
  calculateFundamentalQuality,
  calculateRadarSignal,
  calculateValuation,
} from '@/shared/domain';
import {
  computeCatalogSummary,
  filterAndSortMarketStocks,
  type MarketStockFilterQuery,
} from '@/shared/market-filter';

export interface CatalogSnapshotResponse {
  version: 1;
  syncedAt: string | null;
  syncedAtMs?: number;
  etag?: string;
  summary: CatalogSummaryDto;
  benchmark?: IhsgBenchmarkDto | null;
  items: MarketStockDto[];
}

export interface MergedCatalogState {
  items: MarketStockDto[];
  byTicker: Map<string, MarketStockDto>;
  summary: CatalogSummaryDto;
  benchmark: IhsgBenchmarkDto | null;
}

export function mapWatchlistItemToMarket(
  item: WatchlistItemDto,
  customWatchlistIds: string[],
): MarketStockDto {
  return {
    watchlistItemId: item.id,
    ticker: item.ticker,
    companyName: item.companyName,
    sector: item.sector,
    currentPrice: item.currentPrice,
    openPrice: item.openPrice,
    dailyChange: item.dailyChange,
    dailyChangePct: item.dailyChangePct,
    ownedLots: item.ownedLots,
    avgBuyPrice: item.avgBuyPrice,
    holdingTranches: item.holdingTranches,
    targetBuyPrice: item.targetBuyPrice,
    investmentThesis: item.investmentThesis,
    updatedAt: item.updatedAt,
    isStale: item.isStale,
    fundamentals: item.fundamentals,
    valuation: item.valuation,
    quality: item.quality,
    technical: item.technical,
    performance: item.performance,
    signal: item.signal,
    customWatchlistIds,
  };
}

/**
 * Overlays a user's personal watchlist/portfolio record onto a live Edge catalog stock.
 * If the Edge snapshot is newer than the user's saved item, adopts the fresh market price,
 * intraday metrics, technicals, and performance while preserving the user's holdings, thesis,
 * and custom valuation benchmarks (recalculating valuation/quality/signal accurately).
 */
export function mergePersonalWithCatalogStock(
  base: MarketStockDto,
  personal: WatchlistItemDto,
  customWatchlistIds: string[],
  snapshotSyncedMs?: number,
): MarketStockDto {
  const personalUpdatedMs = Date.parse(personal.updatedAt);
  const baseUpdatedMs = snapshotSyncedMs ?? Date.parse(base.updatedAt);
  const snapshotIsNewer =
    Number.isFinite(baseUpdatedMs) &&
    Number.isFinite(personalUpdatedMs) &&
    baseUpdatedMs > personalUpdatedMs;

  if (!snapshotIsNewer) {
    const pricesMatch = personal.currentPrice === base.currentPrice;
    return {
      ...mapWatchlistItemToMarket(personal, customWatchlistIds),
      openPrice: pricesMatch ? (personal.openPrice ?? base.openPrice) : null,
      dailyChange: pricesMatch ? (personal.dailyChange ?? base.dailyChange) : null,
      dailyChangePct: pricesMatch ? (personal.dailyChangePct ?? base.dailyChangePct) : null,
    };
  }

  const f = personal.fundamentals;
  const effectivePrice = base.currentPrice;
  const valuation = calculateValuation({
    sector: personal.sector,
    currentPrice: effectivePrice,
    eps: f.eps,
    bvps: f.bvps,
    dps: f.dps,
    roePct: f.roePct,
    der: f.der,
    epsGrowthPct: f.epsGrowthPct,
    targetPer: f.targetPer,
    targetPbv: f.targetPbv,
    discountRatePct: f.discountRatePct,
    projectionYears: f.projectionYears,
    terminalGrowthPct: f.terminalGrowthPct,
    dividendGrowthPct: f.dividendGrowthPct,
  });

  const quality = calculateFundamentalQuality({
    sector: personal.sector,
    currentPrice: effectivePrice,
    eps: f.eps,
    dps: f.dps,
    roePct: f.roePct,
    roaPct: f.roaPct ?? base.fundamentals.roaPct,
    roicPct: f.roicPct ?? base.fundamentals.roicPct,
    operatingMarginPct: f.operatingMarginPct ?? base.fundamentals.operatingMarginPct,
    netMarginPct: f.netMarginPct ?? base.fundamentals.netMarginPct,
    revenueGrowthPct: f.revenueGrowthPct ?? base.fundamentals.revenueGrowthPct,
    epsGrowthPct: f.epsGrowthPct,
    netIncomeGrowthPct: f.netIncomeGrowthPct ?? base.fundamentals.netIncomeGrowthPct,
    der: f.der,
    wholesaleDer: f.wholesaleDer ?? base.fundamentals.wholesaleDer,
    currentRatio: f.currentRatio ?? base.fundamentals.currentRatio,
    netDebtToEbitda: f.netDebtToEbitda ?? base.fundamentals.netDebtToEbitda,
    equityToAssetsPct: f.equityToAssetsPct ?? base.fundamentals.equityToAssetsPct,
    cfoToNetIncome: f.cfoToNetIncome ?? base.fundamentals.cfoToNetIncome,
    fcfMarginPct: f.fcfMarginPct ?? base.fundamentals.fcfMarginPct,
    fcfYieldPct: f.fcfYieldPct ?? base.fundamentals.fcfYieldPct,
    cfoPositive: f.cfoPositive ?? base.fundamentals.cfoPositive,
    fcfPositive: f.fcfPositive ?? base.fundamentals.fcfPositive,
    piotroskiFScore: f.piotroskiFScore ?? base.fundamentals.piotroskiFScore,
    altmanZScore: f.altmanZScore ?? base.fundamentals.altmanZScore,
    marketCapIdr: base.fundamentals.marketCapIdr ?? f.marketCapIdr,
    adtvIdr: base.fundamentals.adtvIdr ?? f.adtvIdr,
    mosPct: valuation.mosPct,
    valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
  });

  const signal = calculateRadarSignal({
    currentPrice: effectivePrice,
    fqsScore: quality.score,
    mosPct: valuation.mosPct,
    valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
    adtvIdr: base.fundamentals.adtvIdr ?? f.adtvIdr,
    technical: {
      currentPrice: effectivePrice,
      ...base.technical,
    },
  });

  return {
    ...mapWatchlistItemToMarket(personal, customWatchlistIds),
    currentPrice: effectivePrice,
    openPrice: base.openPrice,
    dailyChange: base.dailyChange,
    dailyChangePct: base.dailyChangePct,
    updatedAt: base.updatedAt,
    isStale: base.isStale,
    fundamentals: {
      ...f,
      marketCapIdr: base.fundamentals.marketCapIdr ?? f.marketCapIdr,
      adtvIdr: base.fundamentals.adtvIdr ?? f.adtvIdr,
    },
    valuation,
    quality,
    technical: base.technical,
    performance: base.performance,
    signal,
  };
}

export function buildCustomMembershipMap(
  groups: CustomWatchlistGroupDto[],
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const group of groups) {
    for (const ticker of group.tickers) {
      const existing = map.get(ticker);
      if (existing) {
        existing.push(group.id);
      } else {
        map.set(ticker, [group.id]);
      }
    }
  }
  return map;
}

export type ClientMarketStockFilterQuery = MarketStockFilterQuery;

export function filterAndSortMarketStocksClient(
  allItems: MarketStockDto[],
  query: ClientMarketStockFilterQuery,
): MarketStockDto[] {
  return filterAndSortMarketStocks(allItems, query);
}

/**
 * Builds the memoizable merged universe (Edge snapshot + personal overlay + custom memberships)
 * once per data refresh so interactive filtering/sorting/pagination does zero re-merging.
 */
export function buildMergedCatalog(
  snapshot: CatalogSnapshotResponse,
  personalItems: WatchlistItemDto[],
  customGroups: CustomWatchlistGroupDto[],
): MergedCatalogState {
  const membershipMap = buildCustomMembershipMap(customGroups);
  const personalByTicker = new Map(personalItems.map((item) => [item.ticker, item]));
  const snapshotSyncedMs =
    snapshot.syncedAtMs ?? (snapshot.syncedAt ? Date.parse(snapshot.syncedAt) : undefined);

  const items: MarketStockDto[] = [];
  const byTicker = new Map<string, MarketStockDto>();

  for (const base of snapshot.items) {
    const personal = personalByTicker.get(base.ticker);
    const customIds = membershipMap.get(base.ticker) ?? [];
    const resolved = personal
      ? mergePersonalWithCatalogStock(base, personal, customIds, snapshotSyncedMs)
      : customIds.length > 0
        ? { ...base, customWatchlistIds: customIds }
        : base;
    items.push(resolved);
    byTicker.set(resolved.ticker, resolved);
  }

  // Include any personal-only manual tickers not present in the Edge catalog
  for (const personal of personalItems) {
    if (byTicker.has(personal.ticker)) continue;
    const mapped = mapWatchlistItemToMarket(personal, membershipMap.get(personal.ticker) ?? []);
    items.push(mapped);
    byTicker.set(mapped.ticker, mapped);
  }

  const summary =
    personalItems.length === 0 && snapshot.items.length > 0
      ? snapshot.summary
      : computeCatalogSummary(items, snapshot.syncedAt ?? snapshot.summary.lastSyncedAt ?? null);

  return {
    items,
    byTicker,
    summary,
    benchmark: snapshot.benchmark ?? null,
  };
}

export function filterMergedCatalog(
  merged: MergedCatalogState,
  query?: Partial<CatalogQuery>,
): CatalogResponseDto {
  const filtered = filterAndSortMarketStocks(merged.items, query ?? {});
  const pageSize = Math.max(1, Math.min(100, query?.pageSize ?? 25));
  const requestedPage = Math.max(1, query?.page ?? 1);
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  return {
    items: filtered.slice(startIdx, startIdx + pageSize),
    pagination: {
      page: safePage,
      pageSize,
      totalItems,
      totalPages,
    },
    summary: merged.summary,
    benchmark: merged.benchmark,
  };
}

export function filterCustomWatchlistFromMerged(
  merged: MergedCatalogState,
  group: CustomWatchlistGroupDto,
  query?: ClientMarketStockFilterQuery,
): MarketStockDto[] {
  const groupStocks: MarketStockDto[] = [];
  for (const ticker of group.tickers) {
    const found = merged.byTicker.get(ticker);
    if (found) groupStocks.push(found);
  }
  return filterAndSortMarketStocks(groupStocks, query ?? {});
}

/**
 * Overlays the shared Edge-cached IHSG catalog snapshot with the logged-in user's
 * personal holdings/benchmarks and custom watchlist memberships, then filters, sorts,
 * and paginates locally in the browser (0 Worker CPU / 0 D1 reads per screener click).
 */
export function queryCatalogSnapshot(
  snapshot: CatalogSnapshotResponse,
  personalItems: WatchlistItemDto[],
  customGroups: CustomWatchlistGroupDto[],
  query?: Partial<CatalogQuery>,
): CatalogResponseDto {
  const merged = buildMergedCatalog(snapshot, personalItems, customGroups);
  return filterMergedCatalog(merged, query);
}
