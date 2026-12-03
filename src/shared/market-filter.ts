import type {
  CatalogQuery,
  CatalogSortOption,
  CatalogSummaryDto,
  MarketStockDto,
} from './contracts';
import { computeQarpRankScore } from './domain';

const ONE_BILLION_IDR = 1_000_000_000;

export type MarketStockFilterQuery = Partial<
  Pick<
    CatalogQuery,
    | 'search'
    | 'sector'
    | 'valuationStatus'
    | 'minMos'
    | 'maxMos'
    | 'qualityGrade'
    | 'qarpQuadrant'
    | 'signalRegime'
    | 'minFqs'
    | 'maxFqs'
    | 'minProfitability'
    | 'minGrowth'
    | 'minHealth'
    | 'minCashFlow'
    | 'minAdtvBillion'
    | 'minPiotroski'
    | 'excludeHighRiskTrap'
    | 'sort'
  >
>;

/**
 * Single isomorphic source of truth for filtering and sorting IDX market stocks
 * across Cloudflare Workers and the React SPA.
 */
export function filterAndSortMarketStocks(
  allItems: MarketStockDto[],
  query: MarketStockFilterQuery,
): MarketStockDto[] {
  let items = allItems;

  if (query.sector) {
    items = items.filter((item) => item.sector === query.sector);
  }
  if (query.search) {
    const needle = query.search.trim().toLowerCase();
    if (needle) {
      items = items.filter(
        (item) =>
          item.ticker.toLowerCase().includes(needle) ||
          item.companyName.toLowerCase().includes(needle),
      );
    }
  }
  if (query.valuationStatus) {
    items = items.filter((item) => item.valuation.valuationStatus === query.valuationStatus);
  }
  if (query.minMos !== undefined) {
    const min = query.minMos;
    items = items.filter((item) => item.valuation.mosPct !== null && item.valuation.mosPct >= min);
  }
  if (query.maxMos !== undefined) {
    const max = query.maxMos;
    items = items.filter((item) => item.valuation.mosPct !== null && item.valuation.mosPct <= max);
  }
  if (query.qualityGrade) {
    items = items.filter((item) => item.quality.grade === query.qualityGrade);
  }
  if (query.qarpQuadrant) {
    items = items.filter((item) => item.quality.qarpQuadrant === query.qarpQuadrant);
  }
  if (query.signalRegime) {
    items = items.filter((item) => item.signal.regime === query.signalRegime);
  }
  if (query.minFqs !== undefined) {
    const min = query.minFqs;
    items = items.filter((item) => item.quality.score !== null && item.quality.score >= min);
  }
  if (query.maxFqs !== undefined) {
    const max = query.maxFqs;
    items = items.filter((item) => item.quality.score !== null && item.quality.score <= max);
  }
  if (query.minProfitability !== undefined) {
    const min = query.minProfitability;
    items = items.filter(
      (item) =>
        item.quality.pillars.profitability.score !== null &&
        item.quality.pillars.profitability.score >= min,
    );
  }
  if (query.minGrowth !== undefined) {
    const min = query.minGrowth;
    items = items.filter(
      (item) =>
        item.quality.pillars.growth.score !== null && item.quality.pillars.growth.score >= min,
    );
  }
  if (query.minHealth !== undefined) {
    const min = query.minHealth;
    items = items.filter(
      (item) =>
        item.quality.pillars.financialHealth.score !== null &&
        item.quality.pillars.financialHealth.score >= min,
    );
  }
  if (query.minCashFlow !== undefined) {
    const min = query.minCashFlow;
    items = items.filter(
      (item) =>
        item.quality.pillars.cashFlow.score !== null && item.quality.pillars.cashFlow.score >= min,
    );
  }
  if (query.minAdtvBillion !== undefined) {
    const minIdr = query.minAdtvBillion * ONE_BILLION_IDR;
    items = items.filter(
      (item) => item.fundamentals.adtvIdr !== null && item.fundamentals.adtvIdr >= minIdr,
    );
  }
  if (query.minPiotroski !== undefined) {
    const min = query.minPiotroski;
    items = items.filter(
      (item) =>
        item.fundamentals.piotroskiFScore !== null && item.fundamentals.piotroskiFScore >= min,
    );
  }
  if (query.excludeHighRiskTrap) {
    items = items.filter((item) => item.valuation.valueTrapShield.riskLevel !== 'HIGH_RISK');
  }

  const sort: CatalogSortOption = query.sort ?? 'mos_desc';
  const sorted = [...items];

  sorted.sort((a, b) => {
    if (sort === 'signal_desc') {
      const sA = a.signal.score ?? Number.NEGATIVE_INFINITY;
      const sB = b.signal.score ?? Number.NEGATIVE_INFINITY;
      if (sB !== sA) return sB - sA;
      const fqsA = a.quality.score ?? Number.NEGATIVE_INFINITY;
      const fqsB = b.quality.score ?? Number.NEGATIVE_INFINITY;
      if (fqsB !== fqsA) return fqsB - fqsA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'market_cap_desc') {
      const mA = a.fundamentals.marketCapIdr ?? Number.NEGATIVE_INFINITY;
      const mB = b.fundamentals.marketCapIdr ?? Number.NEGATIVE_INFINITY;
      if (mB !== mA) return mB - mA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'volume_desc') {
      const vA = a.technical.volume ?? Number.NEGATIVE_INFINITY;
      const vB = b.technical.volume ?? Number.NEGATIVE_INFINITY;
      if (vB !== vA) return vB - vA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'perf_1y_desc') {
      const pA = a.performance.perf1yPct ?? Number.NEGATIVE_INFINITY;
      const pB = b.performance.perf1yPct ?? Number.NEGATIVE_INFINITY;
      if (pB !== pA) return pB - pA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'fqs_desc') {
      const fqsA = a.quality.score ?? Number.NEGATIVE_INFINITY;
      const fqsB = b.quality.score ?? Number.NEGATIVE_INFINITY;
      if (fqsB !== fqsA) return fqsB - fqsA;
      const mosA = a.valuation.mosPct ?? Number.NEGATIVE_INFINITY;
      const mosB = b.valuation.mosPct ?? Number.NEGATIVE_INFINITY;
      if (mosB !== mosA) return mosB - mosA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'fqs_asc') {
      const fqsA = a.quality.score ?? Number.POSITIVE_INFINITY;
      const fqsB = b.quality.score ?? Number.POSITIVE_INFINITY;
      if (fqsA !== fqsB) return fqsA - fqsB;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'qarp_desc') {
      const rankA = computeQarpRankScore({
        fqs: a.quality.score,
        mosPct: a.valuation.mosPct,
        valueTrapRiskLevel: a.valuation.valueTrapShield.riskLevel,
      });
      const rankB = computeQarpRankScore({
        fqs: b.quality.score,
        mosPct: b.valuation.mosPct,
        valueTrapRiskLevel: b.valuation.valueTrapShield.riskLevel,
      });
      if (rankB !== rankA) return rankB - rankA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'profitability_desc') {
      const pA = a.quality.pillars.profitability.score ?? Number.NEGATIVE_INFINITY;
      const pB = b.quality.pillars.profitability.score ?? Number.NEGATIVE_INFINITY;
      if (pB !== pA) return pB - pA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'growth_desc') {
      const gA = a.quality.pillars.growth.score ?? Number.NEGATIVE_INFINITY;
      const gB = b.quality.pillars.growth.score ?? Number.NEGATIVE_INFINITY;
      if (gB !== gA) return gB - gA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'health_desc') {
      const hA = a.quality.pillars.financialHealth.score ?? Number.NEGATIVE_INFINITY;
      const hB = b.quality.pillars.financialHealth.score ?? Number.NEGATIVE_INFINITY;
      if (hB !== hA) return hB - hA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'cashflow_desc') {
      const cA = a.quality.pillars.cashFlow.score ?? Number.NEGATIVE_INFINITY;
      const cB = b.quality.pillars.cashFlow.score ?? Number.NEGATIVE_INFINITY;
      if (cB !== cA) return cB - cA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'adtv_desc') {
      const aA = a.fundamentals.adtvIdr ?? Number.NEGATIVE_INFINITY;
      const aB = b.fundamentals.adtvIdr ?? Number.NEGATIVE_INFINITY;
      if (aB !== aA) return aB - aA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'mos_desc') {
      const mosA = a.valuation.mosPct ?? Number.NEGATIVE_INFINITY;
      const mosB = b.valuation.mosPct ?? Number.NEGATIVE_INFINITY;
      if (mosB !== mosA) return mosB - mosA;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'mos_asc') {
      const mosA = a.valuation.mosPct ?? Number.POSITIVE_INFINITY;
      const mosB = b.valuation.mosPct ?? Number.POSITIVE_INFINITY;
      if (mosA !== mosB) return mosA - mosB;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'ticker_asc') {
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'ticker_desc') {
      return b.ticker.localeCompare(a.ticker);
    }
    if (sort === 'price_asc') {
      if (a.currentPrice !== b.currentPrice) return a.currentPrice - b.currentPrice;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'price_desc') {
      if (b.currentPrice !== a.currentPrice) return b.currentPrice - a.currentPrice;
      return a.ticker.localeCompare(b.ticker);
    }
    if (sort === 'fair_value_desc') {
      const fvA = a.valuation.fairValue.moderate ?? Number.NEGATIVE_INFINITY;
      const fvB = b.valuation.fairValue.moderate ?? Number.NEGATIVE_INFINITY;
      if (fvB !== fvA) return fvB - fvA;
      return a.ticker.localeCompare(b.ticker);
    }
    return a.ticker.localeCompare(b.ticker);
  });

  return sorted;
}

export function computeCatalogSummary(
  items: MarketStockDto[],
  lastSyncedAt: string | null,
): CatalogSummaryDto {
  const summary: CatalogSummaryDto = {
    totalStocks: items.length,
    undervalued: 0,
    fairlyValued: 0,
    overvalued: 0,
    insufficientData: 0,
    qualityScored: 0,
    eliteQuality: 0,
    strongQuality: 0,
    primeOpportunities: 0,
    strongBullish: 0,
    constructive: 0,
    neutralSignal: 0,
    cautionSignal: 0,
    lastSyncedAt,
  };

  for (const item of items) {
    if (item.valuation.valuationStatus === 'UNDERVALUED') summary.undervalued += 1;
    else if (item.valuation.valuationStatus === 'FAIRLY_VALUED') summary.fairlyValued += 1;
    else if (item.valuation.valuationStatus === 'OVERVALUED') summary.overvalued += 1;
    else summary.insufficientData += 1;

    if (item.quality.score !== null) {
      summary.qualityScored += 1;
      if (item.quality.grade === 'S') summary.eliteQuality += 1;
      else if (item.quality.grade === 'A') summary.strongQuality += 1;
    }
    if (item.quality.qarpQuadrant === 'PRIME_OPPORTUNITY') {
      summary.primeOpportunities += 1;
    }
    if (item.signal.regime === 'STRONG_BULLISH') summary.strongBullish += 1;
    else if (item.signal.regime === 'CONSTRUCTIVE') summary.constructive += 1;
    else if (item.signal.regime === 'NEUTRAL') summary.neutralSignal += 1;
    else if (item.signal.regime === 'CAUTION') summary.cautionSignal += 1;
  }

  return summary;
}
