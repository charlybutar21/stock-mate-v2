import { describe, expect, it } from 'vitest';
import { calculateFundamentalQuality, type FundamentalQualitySummary } from '../quality-score';
import { buildStockQuickSummary } from '../stock-summary';
import {
  calculateRadarSignal,
  classifySignalRegime,
  evaluateTechnicalMetrics,
  scoreValuationPillar,
  type RadarSignalSummary,
} from '../technical-signal';
import { calculateValuation, type ValuationSummary } from '../valuation';

function makeValuationStub(overrides?: Partial<ValuationSummary>): ValuationSummary {
  return {
    ratios: { currentPer: 12, currentPbv: 1.5, dividendYieldPct: 4, pegRatio: 1 },
    methods: [],
    fairValue: { conservative: 900, moderate: 1000, optimistic: 1200, validCount: 3 },
    mosPct: 25,
    valuationStatus: 'UNDERVALUED',
    qualityFlags: { roeFlag: 'STRONG', derFlag: 'HEALTHY' },
    valueTrapShield: { riskLevel: 'CLEAR', warnings: [] },
    assumptionsUsed: { discountRatePct: 12, projectionYears: 5, terminalGrowthPct: 4 },
    ...overrides,
  };
}

function makeQualityStub(overrides?: Partial<FundamentalQualitySummary>): FundamentalQualitySummary {
  return {
    score: 84,
    rawCompositeScore: 84,
    grade: 'A',
    track: 'NON_FINANCIALS',
    availablePillars: 4,
    appliedCaps: [],
    qarpQuadrant: 'PRIME_OPPORTUNITY',
    pillars: {
      profitability: { score: 85, weightPct: 30, availableMetrics: 4, totalMetrics: 4 },
      growth: { score: 80, weightPct: 25, availableMetrics: 3, totalMetrics: 3 },
      financialHealth: { score: 85, weightPct: 25, availableMetrics: 3, totalMetrics: 3 },
      cashFlow: { score: 85, weightPct: 20, availableMetrics: 3, totalMetrics: 3 },
    },
    ...overrides,
  };
}

function makeSignalStub(overrides?: Partial<RadarSignalSummary>): RadarSignalSummary {
  return {
    score: 82,
    rawScore: 82,
    regime: 'STRONG_BULLISH',
    availablePillars: 3,
    pillars: { fundamental: 84, valuation: 83, technical: 78 },
    technical: {
      score: 78,
      phase: 'UPTREND',
      bullishSignals: 5,
      totalSignals: 6,
      macdHistogram: 12,
      range52wPct: 70,
      distanceFrom52wHighPct: -5,
    },
    guardrails: [],
    ...overrides,
  };
}

describe('Technical Momentum & OJK-Compliant Radar Signal Engine', () => {
  it('scores a strong uptrend with complete technical indicators accurately', () => {
    const evalRes = evaluateTechnicalMetrics({
      currentPrice: 10_000,
      ema20: 9_600,
      ema50: 9_200,
      sma200: 8_800,
      macd: 120,
      macdSignal: 80,
      rsi14: 60,
      high52w: 10_500,
      low52w: 8_000,
    });

    expect(evalRes.phase).toBe('UPTREND');
    expect(evalRes.score).toBe(100);
    expect(evalRes.bullishSignals).toBe(6);
    expect(evalRes.totalSignals).toBe(6);
    expect(evalRes.macdHistogram).toBe(40);
    expect(evalRes.range52wPct).toBe(80);
    expect(evalRes.distanceFrom52wHighPct).toBe(-4.76);
  });

  it('covers all moving average, RSI, MACD, phase fallback, and 52W boundary branches', () => {
    // Consolidation: price slightly above EMA20 (0..2%), slightly below EMA50 (-2..0%), flat EMA20 vs EMA50, MACD == signal, RSI 70
    const consol = evaluateTechnicalMetrics({
      currentPrice: 1000,
      ema20: 995, // +0.5% -> 75
      ema50: 998, // +0.2% -> 75; spread -0.3% -> 50; price > ema50 but ema20 < ema50 -> CONSOLIDATION
      sma200: 1015, // -1.48% -> 45
      macd: 10,
      macdSignal: 10, // equal -> 50
      rsi14: 70, // 68..75 -> 65
      high52w: 1000,
      low52w: 1000, // high == low -> range52wPct null
    });
    expect(consol.phase).toBe('CONSOLIDATION');
    expect(consol.macdHistogram).toBe(0);
    expect(consol.range52wPct).toBeNull();
    expect(consol.distanceFrom52wHighPct).toBe(0);

    // Overbought RSI (>75) + negative MACD bullish crossover (macd < 0 && macd > signal) + phase fallback UPTREND (no EMA20/50)
    const fallbackUp = evaluateTechnicalMetrics({
      currentPrice: 1000,
      sma200: 900, // +11% -> 100
      macd: -5,
      macdSignal: -15, // bullish cross below zero -> 75
      rsi14: 58, // 100
    });
    expect(fallbackUp.phase).toBe('UPTREND');
    expect(fallbackUp.score).toBeGreaterThanOrEqual(65);

    // Phase fallback CONSOLIDATION (no EMA20/50, mid score 36..64) + RSI 45 + positive MACD bearish cross (macd >= 0 && macd < signal)
    const fallbackMid = evaluateTechnicalMetrics({
      currentPrice: 1000,
      sma200: 1010, // -0.99% -> 45
      macd: 15,
      macdSignal: 20, // bearish cross above zero -> 35
      rsi14: 45, // 40..50 -> 55
    });
    expect(fallbackMid.phase).toBe('CONSOLIDATION');

    // Phase fallback DOWNTREND (no EMA20/50, low score <= 35) + extreme overbought RSI (>75)
    const fallbackDown = evaluateTechnicalMetrics({
      currentPrice: 1000,
      sma200: 1200, // -16% -> 0
      macd: -20,
      macdSignal: -5, // bearish below zero -> 10
      rsi14: 80, // >75 -> 30
    });
    expect(fallbackDown.phase).toBe('DOWNTREND');
    expect(fallbackDown.score).toBeLessThanOrEqual(35);

    // Deep oversold RSI (<30) and insufficient checks (<2) -> UNKNOWN / score null
    const deepOversold = evaluateTechnicalMetrics({
      currentPrice: 1000,
      rsi14: 22,
      ema20: 0, // ignored <= 0
    });
    expect(deepOversold.score).toBeNull();
    expect(deepOversold.phase).toBe('UNKNOWN');
    expect(deepOversold.distanceFrom52wHighPct).toBeNull();
  });

  it('maps valuation pillar across full linear breakpoints and classifies all 5 signal regimes', () => {
    expect(scoreValuationPillar(null)).toBeNull();
    expect(scoreValuationPillar(-50)).toBe(0);
    expect(scoreValuationPillar(70)).toBe(100);
    expect(scoreValuationPillar(7.5)).toBe(58);

    expect(classifySignalRegime(null)).toBe('INSUFFICIENT_DATA');
    expect(classifySignalRegime(75)).toBe('STRONG_BULLISH');
    expect(classifySignalRegime(60)).toBe('CONSTRUCTIVE');
    expect(classifySignalRegime(40)).toBe('NEUTRAL');
    expect(classifySignalRegime(39)).toBe('CAUTION');
  });

  it('produces STRONG_BULLISH when quality, valuation, technicals, and liquidity all align', () => {
    const signal = calculateRadarSignal({
      currentPrice: 9_500,
      fqsScore: 88,
      mosPct: 28,
      valueTrapRiskLevel: 'CLEAR',
      adtvIdr: 250_000_000_000,
      technical: {
        currentPrice: 9_500,
        ema20: 9_200,
        ema50: 8_900,
        sma200: 8_500,
        macd: 90,
        macdSignal: 50,
        rsi14: 58,
      },
    });

    expect(signal.regime).toBe('STRONG_BULLISH');
    expect(signal.score).toBeGreaterThanOrEqual(75);
    expect(signal.guardrails).toEqual([]);
    expect(signal.availablePillars).toBe(3);
  });

  it('handles sparse pillars (fundamental-only, insufficient data, and uncapped low-score trap)', () => {
    const insufficient = calculateRadarSignal({
      currentPrice: 500,
      fqsScore: null,
      mosPct: null,
      valueTrapRiskLevel: 'CLEAR',
      adtvIdr: null,
      technical: { currentPrice: 500 },
    });
    expect(insufficient.regime).toBe('INSUFFICIENT_DATA');
    expect(insufficient.score).toBeNull();

    // Fundamental-only pillar with weak score (30 <= 54 cap -> no guardrail pushed, CAUTION regime)
    const weakOnly = calculateRadarSignal({
      currentPrice: 500,
      fqsScore: 30,
      mosPct: null,
      valueTrapRiskLevel: 'HIGH_RISK',
      adtvIdr: 100_000_000,
      technical: { currentPrice: 500 },
    });
    expect(weakOnly.score).toBe(30);
    expect(weakOnly.regime).toBe('CAUTION');
    expect(weakOnly.guardrails).toEqual([]);
  });

  it('enforces LOW_LIQUIDITY_CAP for illiquid stocks (ADTV < Rp 500M/day)', () => {
    const signal = calculateRadarSignal({
      currentPrice: 500,
      fqsScore: 90,
      mosPct: 40,
      valueTrapRiskLevel: 'CLEAR',
      adtvIdr: 120_000_000,
      technical: {
        currentPrice: 500,
        ema20: 470,
        ema50: 450,
        sma200: 420,
        macd: 15,
        macdSignal: 8,
        rsi14: 61,
      },
    });

    expect(signal.guardrails).toContain('LOW_LIQUIDITY_CAP');
    expect(signal.score).toBeLessThanOrEqual(59);
    expect(signal.regime).toBe('NEUTRAL');
  });

  it('enforces HIGH_RISK_TRAP_OR_WEAK_FQS_CAP to block speculative rallies on distressed stocks', () => {
    const signal = calculateRadarSignal({
      currentPrice: 200,
      fqsScore: 38,
      mosPct: 45,
      valueTrapRiskLevel: 'HIGH_RISK',
      adtvIdr: 10_000_000_000,
      technical: {
        currentPrice: 200,
        ema20: 170,
        ema50: 150,
        sma200: 130,
        macd: 20,
        macdSignal: 10,
        rsi14: 62,
      },
    });

    expect(signal.guardrails).toContain('HIGH_RISK_TRAP_OR_WEAK_FQS_CAP');
    expect(signal.score).toBeLessThanOrEqual(54);
    expect(signal.regime).not.toBe('STRONG_BULLISH');
    expect(signal.regime).not.toBe('CONSTRUCTIVE');
  });

  it('enforces FALLING_KNIFE_GUARD when strong fundamentals are in a sharp downtrend', () => {
    const signal = calculateRadarSignal({
      currentPrice: 4_000,
      fqsScore: 86,
      mosPct: 35,
      valueTrapRiskLevel: 'CLEAR',
      adtvIdr: 50_000_000_000,
      technical: {
        currentPrice: 4_000,
        ema20: 4_400,
        ema50: 4_700,
        sma200: 5_100,
        macd: -120,
        macdSignal: -70,
        rsi14: 34,
      },
    });

    expect(signal.technical.phase).toBe('DOWNTREND');
    expect(signal.guardrails).toContain('FALLING_KNIFE_GUARD');
    expect(signal.score).toBeLessThanOrEqual(59);
    expect(signal.regime).toBe('NEUTRAL');
  });

  it('enforces OVERVALUED_VALUATION_CAP when MoS < -20%', () => {
    const signal = calculateRadarSignal({
      currentPrice: 12_000,
      fqsScore: 95,
      mosPct: -22,
      valueTrapRiskLevel: 'CLEAR',
      adtvIdr: 150_000_000_000,
      technical: {
        currentPrice: 12_000,
        ema20: 11_500,
        ema50: 11_000,
        sma200: 10_000,
        macd: 140,
        macdSignal: 100,
        rsi14: 60,
      },
    });

    expect(signal.guardrails).toContain('OVERVALUED_VALUATION_CAP');
    expect(signal.score).toBeLessThanOrEqual(65);
    expect(signal.regime).toBe('CONSTRUCTIVE');
  });

  it('builds deterministic bilingual quick summaries across all regimes, cap tiers, phases, strengths, and watchouts', () => {
    const valuation = calculateValuation({
      sector: 'FINANCIALS',
      currentPrice: 8_000,
      eps: 500,
      bvps: 2_500,
      dps: 300,
      roePct: 21,
      epsGrowthPct: 12,
      targetPer: 15,
      targetPbv: 2.5,
    });
    const quality = calculateFundamentalQuality({
      sector: 'FINANCIALS',
      currentPrice: 8_000,
      eps: 500,
      dps: 300,
      roePct: 21,
      roaPct: 3.1,
      netMarginPct: 45,
      revenueGrowthPct: 10,
      epsGrowthPct: 12,
      equityToAssetsPct: 17,
      wholesaleDer: 0.1,
      cfoPositive: true,
      fcfPositive: true,
      mosPct: valuation.mosPct,
      valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
    });
    const signal = calculateRadarSignal({
      currentPrice: 8_000,
      fqsScore: quality.score,
      mosPct: valuation.mosPct,
      valueTrapRiskLevel: valuation.valueTrapShield.riskLevel,
      adtvIdr: 400_000_000_000,
      technical: {
        currentPrice: 8_000,
        ema20: 7_700,
        ema50: 7_400,
        sma200: 7_100,
        macd: 80,
        macdSignal: 45,
        rsi14: 59,
      },
    });

    for (const lang of ['id', 'en'] as const) {
      // 1. STRONG_BULLISH + Big Cap + CLEAR + real models
      const s1 = buildStockQuickSummary({
        ticker: 'BBCA',
        currentPrice: 8_000,
        valuation,
        quality,
        signal,
        roePct: 21,
        revenueGrowthPct: 10,
        adtvIdr: 400_000_000_000,
        marketCapIdr: 980_000_000_000_000,
        rsi14: 59,
        relativeVolume: 1.75,
        perf1yPct: 18.5,
        perfYtdPct: 9.2,
        lang,
      });
      expect(s1.headline).toContain('BBCA');
      expect(s1.strengths.length).toBeGreaterThan(0);
      const lower = `${s1.headline} ${s1.paragraphs.join(' ')}`.toLowerCase();
      expect(lower).not.toContain('strong buy');
      expect(lower).not.toContain('rekomendasi beli');

      // 2. STRONG_BULLISH with null FQS + FAIRLY_VALUED + Mid Cap + CONSOLIDATION + YTD fallback + ROE/VolRatio/ADTV strengths
      const s2 = buildStockQuickSummary({
        ticker: 'MIDC',
        currentPrice: 1_500,
        valuation: makeValuationStub({ mosPct: 10, valuationStatus: 'FAIRLY_VALUED' }),
        quality: makeQualityStub({ score: null, grade: 'INSUFFICIENT_DATA' }),
        signal: makeSignalStub({
          regime: 'STRONG_BULLISH',
          technical: {
            score: 55,
            phase: 'CONSOLIDATION',
            bullishSignals: 3,
            totalSignals: 6,
            macdHistogram: 0,
            range52wPct: 50,
            distanceFrom52wHighPct: -10,
          },
        }),
        roePct: 18,
        revenueGrowthPct: 5,
        adtvIdr: 8_000_000_000,
        marketCapIdr: 3_500_000_000_000,
        rsi14: null,
        relativeVolume: 1.9,
        perf1yPct: null,
        perfYtdPct: -4.2,
        lang,
      });
      expect(s2.strengths.length).toBe(3);

      // 3. CONSTRUCTIVE + OVERVALUED + Small Cap + WATCH trap + RSI overbought + revenue contraction
      const s3 = buildStockQuickSummary({
        ticker: 'SMAL',
        currentPrice: 600,
        valuation: makeValuationStub({
          mosPct: -15,
          valuationStatus: 'OVERVALUED',
          valueTrapShield: { riskLevel: 'WATCH', warnings: ['CYCLICAL_PEAK_WARNING'] },
        }),
        quality: makeQualityStub({ score: 68, grade: 'B' }),
        signal: makeSignalStub({
          score: 64,
          regime: 'CONSTRUCTIVE',
          technical: {
            score: 50,
            phase: 'UNKNOWN',
            bullishSignals: 2,
            totalSignals: 4,
            macdHistogram: 1,
            range52wPct: 60,
            distanceFrom52wHighPct: -5,
          },
        }),
        roePct: 10,
        revenueGrowthPct: -8,
        adtvIdr: 800_000_000,
        marketCapIdr: 500_000_000_000,
        rsi14: 76,
        relativeVolume: 1.0,
        perf1yPct: 0,
        perfYtdPct: null,
        lang,
      });
      expect(s3.watchouts.length).toBe(3);

      // 4. NEUTRAL with FALLING_KNIFE_GUARD + DOWNTREND + low ADTV (<1M to hit Rp fallback)
      const s4 = buildStockQuickSummary({
        ticker: 'KNIF',
        currentPrice: 300,
        valuation: makeValuationStub({ mosPct: 35, valuationStatus: 'UNDERVALUED' }),
        quality: makeQualityStub({ score: 80, grade: 'A' }),
        signal: makeSignalStub({
          score: 59,
          regime: 'NEUTRAL',
          guardrails: ['FALLING_KNIFE_GUARD'],
          technical: {
            score: 25,
            phase: 'DOWNTREND',
            bullishSignals: 1,
            totalSignals: 6,
            macdHistogram: -5,
            range52wPct: 15,
            distanceFrom52wHighPct: -35,
          },
        }),
        roePct: 16,
        revenueGrowthPct: -10,
        adtvIdr: 450_000,
        marketCapIdr: 200_000_000_000,
        rsi14: 32,
        relativeVolume: 0.7,
        perf1yPct: -25,
        perfYtdPct: null,
        lang,
      });
      expect(s4.watchouts.length).toBe(3);

      // 5. NEUTRAL without FALLING_KNIFE_GUARD + CAUTION + INSUFFICIENT_DATA + HIGH_RISK trap + null mos/tms/perf
      const s5 = buildStockQuickSummary({
        ticker: 'NEUT',
        currentPrice: 200,
        valuation: makeValuationStub({
          mosPct: null,
          valuationStatus: 'INSUFFICIENT_DATA',
          valueTrapShield: { riskLevel: 'HIGH_RISK', warnings: ['SHRINKING_EARNINGS_TRAP'] },
        }),
        quality: makeQualityStub({ score: 52, grade: 'C' }),
        signal: makeSignalStub({
          score: 50,
          regime: 'NEUTRAL',
          technical: {
            score: null,
            phase: 'UNKNOWN',
            bullishSignals: 0,
            totalSignals: 0,
            macdHistogram: null,
            range52wPct: null,
            distanceFrom52wHighPct: null,
          },
        }),
        roePct: 5,
        revenueGrowthPct: -12,
        adtvIdr: 150_000_000,
        marketCapIdr: 400_000_000_000,
        rsi14: null,
        relativeVolume: null,
        perf1yPct: null,
        perfYtdPct: null,
        lang,
      });
      expect(s5.watchouts.length).toBe(3);

      const s6 = buildStockQuickSummary({
        ticker: 'CAUT',
        currentPrice: 100,
        valuation: makeValuationStub({ mosPct: -10, valuationStatus: 'OVERVALUED' }),
        quality: makeQualityStub({ score: 30, grade: 'E' }),
        signal: makeSignalStub({ score: 30, regime: 'CAUTION' }),
        roePct: -5,
        revenueGrowthPct: -20,
        adtvIdr: null,
        marketCapIdr: null,
        rsi14: 74,
        relativeVolume: null,
        perf1yPct: -40,
        perfYtdPct: null,
        lang,
      });
      expect(s6.headline).toContain('CAUT');
      expect(s6.watchouts.length).toBe(3);

      const s7 = buildStockQuickSummary({
        ticker: 'UNRT',
        currentPrice: 100,
        valuation: makeValuationStub({ mosPct: null, valuationStatus: 'INSUFFICIENT_DATA' }),
        quality: makeQualityStub({ score: null, grade: 'INSUFFICIENT_DATA' }),
        signal: makeSignalStub({ score: null, regime: 'INSUFFICIENT_DATA' }),
        roePct: null,
        revenueGrowthPct: null,
        adtvIdr: null,
        marketCapIdr: null,
        rsi14: null,
        relativeVolume: null,
        perf1yPct: null,
        perfYtdPct: null,
        lang,
      });
      expect(s7.headline).toContain('UNRT');
    }
  });
});
