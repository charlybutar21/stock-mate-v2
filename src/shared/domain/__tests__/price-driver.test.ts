import { describe, expect, it } from 'vitest';
import {
  analyzePriceDrivers,
  calculateFundamentalQuality,
  calculateValuation,
  classifyNewsCatalyst,
  computeSectorBreadth,
  type PriceDriverInput,
} from '../index';

function baseInput(overrides: Partial<PriceDriverInput> = {}): PriceDriverInput {
  const valuation = calculateValuation({
    sector: 'FINANCIALS',
    currentPrice: 9000,
    eps: 450,
    bvps: 2100,
    dps: 270,
    roePct: 21,
    der: null,
    epsGrowthPct: 11,
    targetPer: 22,
    targetPbv: 4.5,
  });
  const quality = calculateFundamentalQuality({
    sector: 'FINANCIALS',
    currentPrice: 9000,
    eps: 450,
    roePct: 21,
    roaPct: 3.5,
    operatingMarginPct: 48,
    netMarginPct: 42,
    revenueGrowthPct: 12,
    netIncomeGrowthPct: 13,
    epsGrowthPct: 11,
    equityToAssetsPct: 16,
    wholesaleDer: 0.4,
    cfoPositive: true,
    fcfPositive: true,
    mosPct: valuation.mosPct,
    valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
  });

  return {
    ticker: 'BBCA',
    companyName: 'Bank Central Asia Tbk',
    sectorLabel: 'Financials',
    currentPrice: 9000,
    openPrice: 8950,
    dailyChange: 0,
    dailyChangePct: 0,
    ihsgChangePct: 0,
    sectorBreadth: { medianChangePct: 0, advancersPct: 50, peerCount: 10 },
    relativeVolume: 1.0,
    rsi14: 50,
    ema20: 9000,
    ema50: 8900,
    sma200: 9100,
    high52w: 10500,
    low52w: 7500,
    technicalPhase: 'CONSOLIDATION',
    valuation,
    quality,
    news: [],
    lang: 'id',
    ...overrides,
  };
}

describe('price-driver domain engine', () => {
  it('computes sector breadth for empty, odd, and even peer arrays', () => {
    expect(computeSectorBreadth([null, Number.NaN])).toEqual({
      medianChangePct: null,
      advancersPct: null,
      peerCount: 0,
    });
    expect(computeSectorBreadth([2, -1, 1, null])).toEqual({
      medianChangePct: 1,
      advancersPct: 67,
      peerCount: 3,
    });
    expect(computeSectorBreadth([3, -2, 1, -1])).toEqual({
      medianChangePct: 0,
      advancersPct: 50,
      peerCount: 4,
    });
  });

  it('classifies news titles into accurate catalyst tags', () => {
    expect(classifyNewsCatalyst('BBCA catat laba bersih kuartal III naik 14%')).toBe('EARNINGS');
    expect(classifyNewsCatalyst('RUPS setujui dividen tunai dan buyback saham')).toBe(
      'DIVIDEND_CORP_ACTION',
    );
    expect(classifyNewsCatalyst('Asing net buy Rp 450 Miliar, analis naikkan target harga')).toBe(
      'ANALYST_FLOW',
    );
    expect(classifyNewsCatalyst('BEI pantau UMA dan OJK terbitkan regulasi baru')).toBe(
      'REGULATION_RISK',
    );
    expect(classifyNewsCatalyst('IHSG tertekan keputusan BI Rate dan harga batu bara')).toBe(
      'SECTOR_MACRO',
    );
    expect(classifyNewsCatalyst('Emiten meluncurkan kantor cabang baru di Surabaya')).toBe(
      'GENERAL',
    );
  });

  it('identifies flat consolidating sessions with minimal drivers in ID and EN', () => {
    const idRes = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 0.1,
        openPrice: null,
        ihsgChangePct: null,
        sectorBreadth: { medianChangePct: null, advancersPct: null, peerCount: 0 },
        relativeVolume: null,
        rsi14: null,
        ema20: null,
        sma200: null,
        high52w: null,
        low52w: null,
        valuation: calculateValuation({
          sector: 'FINANCIALS',
          currentPrice: 9000,
          eps: null,
          bvps: null,
          dps: null,
          roePct: null,
          der: null,
          epsGrowthPct: null,
        }),
        lang: 'id',
      }),
    );
    expect(idRes.direction).toBe('FLAT');
    expect(idRes.scope).toBe('CONSOLIDATING');
    expect(idRes.factors).toHaveLength(0);
    expect(idRes.summary).toContain('Belum ada anomali');

    const enRes = analyzePriceDrivers(
      baseInput({
        dailyChangePct: null,
        openPrice: 0,
        ihsgChangePct: null,
        sectorBreadth: { medianChangePct: 0.2, advancersPct: 50, peerCount: 5 },
        relativeVolume: 0.4,
        rsi14: 55,
        ema20: 9000,
        sma200: 9000,
        high52w: 12000,
        low52w: 6000,
        valuation: calculateValuation({
          sector: 'FINANCIALS',
          currentPrice: 9000,
          eps: null,
          bvps: null,
          dps: null,
          roePct: null,
          der: null,
          epsGrowthPct: null,
        }),
        lang: 'en',
      }),
    );
    expect(enRes.direction).toBe('FLAT');
    expect(enRes.scope).toBe('CONSOLIDATING');
    expect(enRes.summary).toContain('No major volume spike');
  });

  it('detects MARKET_WIDE moves (via sector+IHSG alignment and via IHSG alone) in ID & EN', () => {
    const downMarketId = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -1.8,
        ihsgChangePct: -1.4,
        sectorBreadth: { medianChangePct: -1.5, advancersPct: 18, peerCount: 40 },
        relativeVolume: 2.2,
        openPrice: 9200,
        currentPrice: 9000,
        rsi14: 28,
        low52w: 8800,
        lang: 'id',
      }),
    );
    expect(downMarketId.direction).toBe('DOWN');
    expect(downMarketId.scope).toBe('MARKET_WIDE');
    expect(downMarketId.headline).toContain('IHSG');
    expect(downMarketId.factors.some((f) => f.category === 'VOLUME')).toBe(true);

    const upMarketEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 1.5,
        ihsgChangePct: 1.1,
        sectorBreadth: { medianChangePct: 0.1, advancersPct: 55, peerCount: 20 },
        relativeVolume: 2.0,
        openPrice: 8800,
        currentPrice: 9000,
        rsi14: 74,
        high52w: 9100,
        lang: 'en',
      }),
    );
    expect(upMarketEn.direction).toBe('UP');
    expect(upMarketEn.scope).toBe('MARKET_WIDE');
    expect(upMarketEn.headline).toContain('IHSG');
  });

  it('detects SECTOR_DRIVEN moves in ID & EN', () => {
    const sectorUpId = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 2.4,
        ihsgChangePct: 0.1,
        sectorBreadth: { medianChangePct: 2.1, advancersPct: 82, peerCount: 25 },
        relativeVolume: 0.5,
        lang: 'id',
      }),
    );
    expect(sectorUpId.scope).toBe('SECTOR_DRIVEN');
    expect(sectorUpId.factors[0]?.category).toBe('SECTOR');

    const sectorDownEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -2.2,
        ihsgChangePct: 0.2,
        sectorBreadth: { medianChangePct: -1.8, advancersPct: 20, peerCount: 25 },
        relativeVolume: 0.5,
        lang: 'en',
      }),
    );
    expect(sectorDownEn.scope).toBe('SECTOR_DRIVEN');
    expect(sectorDownEn.headline).toContain('sector');
  });

  it('detects STOCK_SPECIFIC moves with news, EMA/SMA trend, oversold/overbought, and valuation/value-trap', () => {
    const trapValuation = calculateValuation({
      sector: 'ENERGY',
      currentPrice: 1000,
      eps: 200,
      bvps: 1500,
      dps: 0,
      roePct: 5,
      der: 2.5,
      epsGrowthPct: -25,
    });
    const weakQuality = calculateFundamentalQuality({
      sector: 'ENERGY',
      currentPrice: 1000,
      eps: 200,
      roePct: 5,
      mosPct: trapValuation.mosPct,
      valueTrapRiskLevel: trapValuation.valueTrapShield.riskLevel,
    });

    const specificDownEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -4.2,
        ihsgChangePct: 0.5,
        sectorBreadth: { medianChangePct: 0.3, advancersPct: 60, peerCount: 20 },
        currentPrice: 1000,
        openPrice: 1030,
        relativeVolume: 1.0,
        rsi14: 72,
        ema20: 1100,
        sma200: 1200,
        high52w: 1800,
        low52w: 800,
        valuation: trapValuation,
        quality: { ...weakQuality, score: null },
        news: [
          {
            title: 'Emiten catat penurunan laba kuartal III',
            source: 'Kontan',
            url: 'https://example.com/1',
            publishedAt: '2026-12-08T02:00:00.000Z',
          },
        ],
        lang: 'en',
      }),
    );
    expect(specificDownEn.scope).toBe('STOCK_SPECIFIC');
    expect(specificDownEn.news).toHaveLength(1);
    expect(specificDownEn.news[0]?.catalyst).toBe('EARNINGS');

    const specificUpId = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 5.1,
        ihsgChangePct: -0.2,
        sectorBreadth: { medianChangePct: -0.1, advancersPct: 45, peerCount: 15 },
        currentPrice: 9000,
        openPrice: 8700,
        relativeVolume: 1.1,
        rsi14: 29,
        ema20: 8500,
        sma200: 8200,
        high52w: 12000,
        low52w: 6000,
        news: [
          {
            title: 'BBCA umumkan dividen interim jumbo',
            source: 'CNBC Indonesia',
            url: 'https://example.com/2',
            publishedAt: '2026-12-08T03:00:00.000Z',
          },
        ],
        lang: 'id',
      }),
    );
    expect(specificUpId.scope).toBe('STOCK_SPECIFIC');
    expect(specificUpId.headline).toContain('spesifik emiten');

    // Cover high52w/low52w ID/EN, belowBoth ID, aboveBoth EN, trap ID, discount EN, flat volume surge
    const high52Id = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 0.1,
        relativeVolume: 2.5,
        currentPrice: 10300,
        high52w: 10500,
        low52w: 7000,
        rsi14: 75,
        lang: 'id',
      }),
    );
    expect(high52Id.factors.some((f) => f.title.includes('52 Minggu'))).toBe(true);

    const low52En = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -1.1,
        ihsgChangePct: 0.8,
        currentPrice: 7600,
        high52w: 10500,
        low52w: 7500,
        rsi14: 25,
        lang: 'en',
      }),
    );
    expect(low52En.factors.some((f) => f.title.includes('52-Week Low'))).toBe(true);

    const trendAndFundId = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -0.6,
        ihsgChangePct: 0.1,
        currentPrice: 1000,
        openPrice: 1005,
        ema20: 1100,
        sma200: 1200,
        high52w: 2000,
        low52w: 500,
        valuation: trapValuation,
        quality: weakQuality,
        lang: 'id',
      }),
    );
    expect(trendAndFundId.factors.some((f) => f.category === 'FUNDAMENTAL')).toBe(true);

    const discountEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 0.5,
        ihsgChangePct: 0.0,
        currentPrice: 7000,
        openPrice: 6990,
        ema20: 6800,
        sma200: 6500,
        high52w: 10000,
        low52w: 5000,
        valuation: calculateValuation({
          sector: 'FINANCIALS',
          currentPrice: 7000,
          eps: 450,
          bvps: 2100,
          dps: 270,
          roePct: 21,
          der: null,
          epsGrowthPct: 11,
          targetPer: 22,
          targetPbv: 4.5,
        }),
        quality: { ...baseInput().quality, score: 85 },
        lang: 'en',
      }),
    );
    expect(discountEn.factors.some((f) => f.category === 'FUNDAMENTAL')).toBe(true);

    // Cover null quality score in discount check & high-risk trap with null score
    const discountNullQuality = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 0.5,
        ihsgChangePct: 0.0,
        currentPrice: 7000,
        openPrice: 6990,
        ema20: 6800,
        sma200: 6500,
        high52w: 10000,
        low52w: 5000,
        valuation: calculateValuation({
          sector: 'FINANCIALS',
          currentPrice: 7000,
          eps: 450,
          bvps: 2100,
          dps: 270,
          roePct: 21,
          der: null,
          epsGrowthPct: 11,
          targetPer: 22,
          targetPbv: 4.5,
        }),
        quality: { ...baseInput().quality, score: null },
        lang: 'id',
      }),
    );
    expect(discountNullQuality.factors.some((f) => f.category === 'FUNDAMENTAL')).toBe(false);

    // Cover discount in ID & negative spread in ID & positive spread in EN
    const discountId = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -2.0,
        ihsgChangePct: 0.5,
        currentPrice: 7000,
        openPrice: 7000,
        ema20: 6800,
        sma200: 6500,
        high52w: 10000,
        low52w: 5000,
        valuation: calculateValuation({
          sector: 'FINANCIALS',
          currentPrice: 7000,
          eps: 450,
          bvps: 2100,
          dps: 270,
          roePct: 21,
          der: null,
          epsGrowthPct: 11,
          targetPer: 22,
          targetPbv: 4.5,
        }),
        quality: { ...baseInput().quality, score: 85 },
        lang: 'id',
      }),
    );
    expect(discountId.factors.some((f) => f.category === 'FUNDAMENTAL')).toBe(true);

    const outperformEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: 3.0,
        ihsgChangePct: 0.0,
        lang: 'en',
      }),
    );
    expect(outperformEn.factors.some((f) => f.title === 'Outperforming IHSG')).toBe(true);

    const heavySellEn = analyzePriceDrivers(
      baseInput({
        dailyChangePct: -3.2,
        ihsgChangePct: 0.0,
        relativeVolume: 2.4,
        lang: 'en',
      }),
    );
    expect(heavySellEn.factors.some((f) => f.title === 'Heavy Selling Volume')).toBe(true);
  });
});
