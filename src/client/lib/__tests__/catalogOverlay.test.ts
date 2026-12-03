import { describe, expect, it } from 'vitest';
import type {
  CustomWatchlistGroupDto,
  MarketStockDto,
  WatchlistItemDto,
} from '@/shared/contracts';
import {
  calculateFundamentalQuality,
  calculateRadarSignal,
  calculateValuation,
  type IdxSector,
} from '@/shared/domain';
import {
  buildMergedCatalog,
  filterCustomWatchlistFromMerged,
  queryCatalogSnapshot,
  type CatalogSnapshotResponse,
} from '../catalogOverlay';

function makeStock(params: {
  ticker: string;
  sector: IdxSector;
  price: number;
  eps: number;
  bvps: number;
  roePct: number;
  epsGrowthPct: number;
  adtvIdr?: number;
}): MarketStockDto {
  const valuation = calculateValuation({
    sector: params.sector,
    currentPrice: params.price,
    eps: params.eps,
    bvps: params.bvps,
    roePct: params.roePct,
    der: params.sector === 'FINANCIALS' ? null : 0.4,
    epsGrowthPct: params.epsGrowthPct,
    targetPer: 15,
    targetPbv: 2.5,
  });
  const quality = calculateFundamentalQuality({
    sector: params.sector,
    currentPrice: params.price,
    eps: params.eps,
    roePct: params.roePct,
    roaPct: 2.5,
    roicPct: 16,
    operatingMarginPct: 22,
    netMarginPct: 18,
    revenueGrowthPct: 12,
    epsGrowthPct: params.epsGrowthPct,
    der: params.sector === 'FINANCIALS' ? null : 0.4,
    wholesaleDer: params.sector === 'FINANCIALS' ? 0.1 : null,
    currentRatio: 2.0,
    netDebtToEbitda: -0.2,
    equityToAssetsPct: 16,
    cfoToNetIncome: 1.1,
    fcfMarginPct: 12,
    fcfYieldPct: 6,
    cfoPositive: true,
    fcfPositive: true,
    adtvIdr: params.adtvIdr ?? 50_000_000_000,
    mosPct: valuation.mosPct,
    valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
  });

  const technical = {
    volume: 10_000_000,
    relativeVolume: 1.2,
    rsi14: 58,
    macd: 50,
    macdSignal: 30,
    ema20: Math.round(params.price * 0.96),
    ema50: Math.round(params.price * 0.92),
    sma200: Math.round(params.price * 0.88),
    atr14: Math.round(params.price * 0.02),
    adx14: 26,
    high52w: Math.round(params.price * 1.15),
    low52w: Math.round(params.price * 0.75),
    pivotS1: Math.round(params.price * 0.95),
    pivotR1: Math.round(params.price * 1.05),
    tvTechRating: 0.45,
  };
  const performance = {
    perf1wPct: 1.8,
    perf1mPct: 4.2,
    perf3mPct: 9.5,
    perf6mPct: 14.0,
    perfYtdPct: 11.2,
    perf1yPct: 22.4,
  };
  const signal = calculateRadarSignal({
    currentPrice: params.price,
    fqsScore: quality.score,
    mosPct: valuation.mosPct,
    valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
    adtvIdr: params.adtvIdr ?? 50_000_000_000,
    technical: { currentPrice: params.price, ...technical },
  });

  const now = '2026-11-27T00:00:00.000Z';
  return {
    watchlistItemId: null,
    ticker: params.ticker,
    companyName: `PT ${params.ticker} Tbk`,
    sector: params.sector,
    currentPrice: params.price,
    openPrice: params.price,
    dailyChange: 0,
    dailyChangePct: 0,
    ownedLots: 0,
    avgBuyPrice: null,
    holdingTranches: [],
    targetBuyPrice: null,
    investmentThesis: null,
    updatedAt: now,
    isStale: false,
    fundamentals: {
      periodLabel: 'TTM (TradingView)',
      eps: params.eps,
      bvps: params.bvps,
      dps: 100,
      roePct: params.roePct,
      der: params.sector === 'FINANCIALS' ? null : 0.4,
      epsGrowthPct: params.epsGrowthPct,
      targetPer: 15,
      targetPbv: 2.5,
      discountRatePct: 12,
      projectionYears: 5,
      terminalGrowthPct: 4,
      dividendGrowthPct: null,
      marketCapIdr: 100_000_000_000_000,
      adtvIdr: params.adtvIdr ?? 50_000_000_000,
      roaPct: 2.5,
      roicPct: 16,
      operatingMarginPct: 22,
      netMarginPct: 18,
      revenueGrowthPct: 12,
      netIncomeGrowthPct: params.epsGrowthPct,
      currentRatio: 2.0,
      netDebtToEbitda: -0.2,
      equityToAssetsPct: 16,
      wholesaleDer: params.sector === 'FINANCIALS' ? 0.1 : null,
      cfoToNetIncome: 1.1,
      fcfMarginPct: 12,
      fcfYieldPct: 6,
      cfoPositive: true,
      fcfPositive: true,
      piotroskiFScore: 8,
      altmanZScore: 4.5,
      updatedAt: now,
    },
    valuation,
    quality,
    technical,
    performance,
    signal,
    customWatchlistIds: [],
  };
}

describe('catalogOverlay client Edge snapshot overlay', () => {
  it('overlays user holdings & custom groups, ranks qarp_desc with Value Trap penalty, and paginates', () => {
    const bbca = makeStock({
      ticker: 'BBCA',
      sector: 'FINANCIALS',
      price: 5000,
      eps: 480,
      bvps: 2300,
      roePct: 21,
      epsGrowthPct: 10,
    });
    const trap = makeStock({
      ticker: 'TRAP',
      sector: 'INDUSTRIALS',
      price: 500,
      eps: 100,
      bvps: 1000,
      roePct: 12,
      epsGrowthPct: -20, // Triggers SHRINKING_EARNINGS_TRAP -> HIGH_RISK
    });

    const snapshot: CatalogSnapshotResponse = {
      version: 1,
      syncedAt: '2026-11-27T00:00:00.000Z',
      summary: {
        totalStocks: 2,
        undervalued: 1,
        fairlyValued: 1,
        overvalued: 0,
        insufficientData: 0,
        qualityScored: 2,
        eliteQuality: 1,
        strongQuality: 0,
        primeOpportunities: 1,
        strongBullish: 1,
        constructive: 0,
        neutralSignal: 1,
        cautionSignal: 0,
        lastSyncedAt: '2026-11-27T00:00:00.000Z',
      },
      items: [trap, bbca],
    };

    const personalItem: WatchlistItemDto = {
      ...bbca,
      id: 'item_bbca',
      createdAt: '2026-11-27T00:00:00.000Z',
      ownedLots: 10,
      avgBuyPrice: 4800,
    };

    const groups: CustomWatchlistGroupDto[] = [
      {
        id: 'grp_1',
        name: 'Core Banks',
        description: null,
        tickers: ['BBCA'],
        stockCount: 1,
        createdAt: '2026-11-27T00:00:00.000Z',
        updatedAt: '2026-11-27T00:00:00.000Z',
      },
    ];

    const res = queryCatalogSnapshot(snapshot, [personalItem], groups, {
      sort: 'qarp_desc',
      page: 1,
      pageSize: 10,
    });

    expect(res.items.map((i) => i.ticker)).toEqual(['BBCA', 'TRAP']);
    expect(res.items[0]?.watchlistItemId).toBe('item_bbca');
    expect(res.items[0]?.ownedLots).toBe(10);
    expect(res.items[0]?.customWatchlistIds).toEqual(['grp_1']);
    expect(res.pagination.totalItems).toBe(2);

    const safeOnly = queryCatalogSnapshot(snapshot, [personalItem], groups, {
      excludeHighRiskTrap: true,
    });
    expect(safeOnly.items.map((i) => i.ticker)).toEqual(['BBCA']);

    const strongSignals = queryCatalogSnapshot(snapshot, [personalItem], groups, {
      signalRegime: 'STRONG_BULLISH',
      sort: 'signal_desc',
    });
    expect(strongSignals.items.map((i) => i.ticker)).toEqual(['BBCA']);
  });

  it('adopts newer live Edge snapshot prices over stale personal records and filters custom watchlists client-side', () => {
    const liveBbca = makeStock({
      ticker: 'BBCA',
      sector: 'FINANCIALS',
      price: 10000,
      eps: 480,
      bvps: 2300,
      roePct: 21,
      epsGrowthPct: 10,
    });
    liveBbca.openPrice = 9900;
    liveBbca.dailyChange = 100;
    liveBbca.dailyChangePct = 1.01;
    liveBbca.updatedAt = '2026-12-03T09:00:00.000Z';

    const stalePersonal: WatchlistItemDto = {
      ...liveBbca,
      id: 'item_bbca_stale',
      currentPrice: 9000, // 3 days old price
      ownedLots: 20,
      avgBuyPrice: 8800,
      targetBuyPrice: 8500,
      createdAt: '2026-11-30T00:00:00.000Z',
      updatedAt: '2026-11-30T00:00:00.000Z',
    };

    const snapshot: CatalogSnapshotResponse = {
      version: 1,
      syncedAt: '2026-12-03T09:00:00.000Z',
      syncedAtMs: Date.parse('2026-12-03T09:00:00.000Z'),
      summary: {
        totalStocks: 1,
        undervalued: 0,
        fairlyValued: 0,
        overvalued: 1,
        insufficientData: 0,
        qualityScored: 1,
        eliteQuality: 1,
        strongQuality: 0,
        primeOpportunities: 0,
        strongBullish: 0,
        constructive: 1,
        neutralSignal: 0,
        cautionSignal: 0,
        lastSyncedAt: '2026-12-03T09:00:00.000Z',
      },
      items: [liveBbca],
    };

    const groups: CustomWatchlistGroupDto[] = [
      {
        id: 'grp_banks',
        name: 'Big Banks',
        description: null,
        tickers: ['BBCA'],
        stockCount: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const merged = buildMergedCatalog(snapshot, [stalePersonal], groups);
    const resolved = merged.byTicker.get('BBCA')!;
    // Must adopt fresh live price & intraday stats while retaining personal holdings
    expect(resolved.currentPrice).toBe(10000);
    expect(resolved.openPrice).toBe(9900);
    expect(resolved.dailyChange).toBe(100);
    expect(resolved.ownedLots).toBe(20);
    expect(resolved.avgBuyPrice).toBe(8800);
    expect(resolved.targetBuyPrice).toBe(8500);

    // Custom watchlist client filtering works with 0 Worker/D1 hits
    const groupStocks = filterCustomWatchlistFromMerged(merged, groups[0]!, { search: 'bbc' });
    expect(groupStocks).toHaveLength(1);
    expect(groupStocks[0]?.currentPrice).toBe(10000);

    // Newer manual price edit is preserved & suppresses contradictory intraday stats
    const manualNewer: WatchlistItemDto = {
      ...stalePersonal,
      currentPrice: 9500,
      updatedAt: '2026-12-03T10:00:00.000Z',
    };
    const mergedManual = buildMergedCatalog(snapshot, [manualNewer], groups);
    const resolvedManual = mergedManual.byTicker.get('BBCA')!;
    expect(resolvedManual.currentPrice).toBe(9500);
    expect(resolvedManual.openPrice).toBeNull();
    expect(resolvedManual.dailyChange).toBeNull();
  });
});
