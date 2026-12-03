import { round2 } from './idx-rules';
import type { ValueTrapRiskLevel } from './valuation';

export type TechnicalPhase = 'UPTREND' | 'CONSOLIDATION' | 'DOWNTREND' | 'UNKNOWN';

/**
 * OJK-compliant descriptive multi-factor signal regimes.
 * Explicitly avoids prescriptive "BUY / HOLD / SELL" investment advice labels.
 */
export type RadarSignalRegime =
  | 'STRONG_BULLISH'
  | 'CONSTRUCTIVE'
  | 'NEUTRAL'
  | 'CAUTION'
  | 'INSUFFICIENT_DATA';

export type SignalGuardrailCode =
  | 'LOW_LIQUIDITY_CAP'
  | 'HIGH_RISK_TRAP_OR_WEAK_FQS_CAP'
  | 'FALLING_KNIFE_GUARD'
  | 'OVERVALUED_VALUATION_CAP';

export interface TechnicalMetricsInput {
  currentPrice: number;
  volume?: number | null;
  relativeVolume?: number | null;
  rsi14?: number | null;
  macd?: number | null;
  macdSignal?: number | null;
  ema20?: number | null;
  ema50?: number | null;
  sma200?: number | null;
  atr14?: number | null;
  adx14?: number | null;
  high52w?: number | null;
  low52w?: number | null;
  pivotS1?: number | null;
  pivotR1?: number | null;
  tvTechRating?: number | null;
}

export interface TechnicalEvaluation {
  score: number | null;
  phase: TechnicalPhase;
  bullishSignals: number;
  totalSignals: number;
  macdHistogram: number | null;
  range52wPct: number | null;
  distanceFrom52wHighPct: number | null;
}

export interface RadarSignalInput {
  currentPrice: number;
  fqsScore: number | null;
  mosPct: number | null;
  valueTrapRiskLevel: ValueTrapRiskLevel;
  adtvIdr: number | null;
  technical: TechnicalMetricsInput;
}

export interface RadarSignalSummary {
  score: number | null;
  rawScore: number | null;
  regime: RadarSignalRegime;
  availablePillars: number;
  pillars: {
    fundamental: number | null;
    valuation: number | null;
    technical: number | null;
  };
  technical: TechnicalEvaluation;
  guardrails: SignalGuardrailCode[];
}

export const MIN_LIQUID_ADTV_IDR = 500_000_000; // Rp 500M / day institutional floor

const WEIGHT_FUNDAMENTAL = 45;
const WEIGHT_VALUATION = 30;
const WEIGHT_TECHNICAL = 25;

type Breakpoint = readonly [value: number, score: number];

function interpolateLinear(
  value: number | null | undefined,
  points: readonly Breakpoint[],
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const first = points[0]!;
  if (value <= first[0]) return first[1];
  const last = points[points.length - 1]!;
  if (value >= last[0]) return last[1];

  let idx = 0;
  while (idx < points.length - 2 && value > points[idx + 1]![0]) {
    idx += 1;
  }
  const [x0, y0] = points[idx]!;
  const [x1, y1] = points[idx + 1]!;
  const ratio = (value - x0) / (x1 - x0);
  return round2(y0 + ratio * (y1 - y0));
}

function scorePriceVsMa(price: number, ma: number | null | undefined): { score: number; bullish: boolean } | null {
  if (ma === null || ma === undefined || !Number.isFinite(ma) || ma <= 0) return null;
  const diffPct = ((price - ma) / ma) * 100;
  if (diffPct >= 2) return { score: 100, bullish: true };
  if (diffPct >= 0) return { score: 75, bullish: true };
  if (diffPct >= -2) return { score: 45, bullish: false };
  return { score: 0, bullish: false };
}

function scoreRsi14(rsi: number | null | undefined): { score: number; bullish: boolean } | null {
  if (rsi === null || rsi === undefined || !Number.isFinite(rsi)) return null;
  if (rsi >= 50 && rsi <= 68) return { score: 100, bullish: true };
  if (rsi > 68 && rsi <= 75) return { score: 65, bullish: true };
  if (rsi > 75) return { score: 30, bullish: false }; // Overbought exhaustion risk
  if (rsi >= 40 && rsi < 50) return { score: 55, bullish: false };
  if (rsi >= 30 && rsi < 40) return { score: 45, bullish: false };
  return { score: 35, bullish: false }; // Deep oversold (<30) without confirmed reversal
}

/**
 * Computes Technical Momentum Score (TMS, 0–100) and market trend phase from
 * price moving averages (EMA 20, EMA 50, SMA 200), MACD crossover, and RSI(14).
 */
export function evaluateTechnicalMetrics(input: TechnicalMetricsInput): TechnicalEvaluation {
  const { currentPrice, ema20, ema50, sma200, macd, macdSignal, rsi14, high52w, low52w } = input;

  const checks: Array<{ score: number; weight: number; bullish: boolean }> = [];

  const pVsEma20 = scorePriceVsMa(currentPrice, ema20);
  if (pVsEma20) checks.push({ ...pVsEma20, weight: 15 });

  const pVsEma50 = scorePriceVsMa(currentPrice, ema50);
  if (pVsEma50) checks.push({ ...pVsEma50, weight: 20 });

  const pVsSma200 = scorePriceVsMa(currentPrice, sma200);
  if (pVsSma200) checks.push({ ...pVsSma200, weight: 20 });

  if (
    ema20 !== null &&
    ema20 !== undefined &&
    ema50 !== null &&
    ema50 !== undefined &&
    ema20 > 0 &&
    ema50 > 0
  ) {
    const spreadPct = ((ema20 - ema50) / ema50) * 100;
    if (spreadPct > 0.5) {
      checks.push({ score: 100, weight: 15, bullish: true });
    } else if (spreadPct >= -0.5) {
      checks.push({ score: 50, weight: 15, bullish: false });
    } else {
      checks.push({ score: 0, weight: 15, bullish: false });
    }
  }

  let macdHistogram: number | null = null;
  if (
    macd !== null &&
    macd !== undefined &&
    Number.isFinite(macd) &&
    macdSignal !== null &&
    macdSignal !== undefined &&
    Number.isFinite(macdSignal)
  ) {
    macdHistogram = round2(macd - macdSignal);
    if (macd > macdSignal) {
      checks.push({ score: macd >= 0 ? 100 : 75, weight: 15, bullish: true });
    } else if (macd === macdSignal) {
      checks.push({ score: 50, weight: 15, bullish: false });
    } else {
      checks.push({ score: macd >= 0 ? 35 : 10, weight: 15, bullish: false });
    }
  }

  const rsiRes = scoreRsi14(rsi14);
  if (rsiRes) checks.push({ ...rsiRes, weight: 15 });

  let score: number | null = null;
  if (checks.length >= 2) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const c of checks) {
      weightedSum += c.score * c.weight;
      totalWeight += c.weight;
    }
    score = Math.round(weightedSum / totalWeight);
  }

  let phase: TechnicalPhase = 'UNKNOWN';
  if (
    ema20 !== null &&
    ema20 !== undefined &&
    ema50 !== null &&
    ema50 !== undefined &&
    ema20 > 0 &&
    ema50 > 0
  ) {
    if (currentPrice > ema50 && ema20 > ema50) {
      phase = 'UPTREND';
    } else if (currentPrice < ema50 && ema20 < ema50) {
      phase = 'DOWNTREND';
    } else {
      phase = 'CONSOLIDATION';
    }
  } else if (score !== null) {
    phase = score >= 65 ? 'UPTREND' : score <= 35 ? 'DOWNTREND' : 'CONSOLIDATION';
  }

  const bullishSignals = checks.filter((c) => c.bullish).length;
  const totalSignals = checks.length;

  let range52wPct: number | null = null;
  if (
    high52w !== null &&
    high52w !== undefined &&
    low52w !== null &&
    low52w !== undefined &&
    high52w > low52w
  ) {
    const rawPct = ((currentPrice - low52w) / (high52w - low52w)) * 100;
    range52wPct = round2(Math.max(0, Math.min(100, rawPct)));
  }

  const distanceFrom52wHighPct =
    high52w !== null && high52w !== undefined && high52w > 0
      ? round2(((currentPrice - high52w) / high52w) * 100)
      : null;

  return {
    score,
    phase,
    bullishSignals,
    totalSignals,
    macdHistogram,
    range52wPct,
    distanceFrom52wHighPct,
  };
}

/**
 * Maps Margin of Safety (%) to a 0–100 Valuation Pillar score.
 * Rewards meaningful intrinsic discount while capping extreme outliers at +50% MoS.
 */
export function scoreValuationPillar(mosPct: number | null): number | null {
  const raw = interpolateLinear(mosPct, [
    [-35, 0],
    [-15, 20],
    [0, 45],
    [15, 70],
    [30, 90],
    [50, 100],
  ]);
  return raw !== null ? Math.round(raw) : null;
}

export function classifySignalRegime(score: number | null): RadarSignalRegime {
  if (score === null) return 'INSUFFICIENT_DATA';
  if (score >= 75) return 'STRONG_BULLISH';
  if (score >= 60) return 'CONSTRUCTIVE';
  if (score >= 40) return 'NEUTRAL';
  return 'CAUTION';
}

/**
 * Multi-Factor Quantitative Radar Signal Engine (0–100):
 * - 45% Fundamental Quality Score (FQS v2)
 * - 30% Intrinsic Valuation Margin of Safety (Core-3)
 * - 25% Technical Trend & Momentum (TMS)
 *
 * Enforces 4 Institutional Senior Investment Manager Guardrails:
 * 1. Liquidity Cap (ADTV < Rp 500M/day -> capped at 59 / Neutral)
 * 2. Speculative / Value Trap Cap (FQS < 50 or HIGH_RISK trap -> capped at 54)
 * 3. Falling Knife Guard (Strong value + quality but bearish trend TMS < 40 -> capped at 59)
 * 4. Severe Overvaluation Cap (MoS < -20% -> capped at 65)
 */
export function calculateRadarSignal(input: RadarSignalInput): RadarSignalSummary {
  const technical = evaluateTechnicalMetrics(input.technical);
  const fundamentalScore = input.fqsScore;
  const valuationScore = scoreValuationPillar(input.mosPct);
  const technicalScore = technical.score;

  const weightedPillars: Array<{ score: number; weight: number }> = [];
  if (fundamentalScore !== null) {
    weightedPillars.push({ score: fundamentalScore, weight: WEIGHT_FUNDAMENTAL });
  }
  if (valuationScore !== null) {
    weightedPillars.push({ score: valuationScore, weight: WEIGHT_VALUATION });
  }
  if (technicalScore !== null) {
    weightedPillars.push({ score: technicalScore, weight: WEIGHT_TECHNICAL });
  }

  const availablePillars = weightedPillars.length;
  let rawScore: number | null = null;
  let score: number | null = null;
  const guardrails: SignalGuardrailCode[] = [];

  // Require at least 2 pillars (or fundamental alone if it's the only anchor available)
  if (availablePillars >= 2 || (availablePillars === 1 && fundamentalScore !== null)) {
    let sum = 0;
    let totalW = 0;
    for (const p of weightedPillars) {
      sum += p.score * p.weight;
      totalW += p.weight;
    }
    rawScore = Math.round(sum / totalW);
    let capped = rawScore;

    const applyCap = (limit: number, code: SignalGuardrailCode) => {
      if (capped > limit) {
        capped = limit;
        guardrails.push(code);
      }
    };

    // 1. Weak fundamentals or High-Risk Value Trap cannot be rated Bullish even during speculative rallies
    if (
      input.valueTrapRiskLevel === 'HIGH_RISK' ||
      (fundamentalScore !== null && fundamentalScore < 50)
    ) {
      applyCap(54, 'HIGH_RISK_TRAP_OR_WEAK_FQS_CAP');
    }

    // 2. Illiquid IDX stocks (< Rp 500M ADTV) carry high exit/slippage risk
    if (input.adtvIdr !== null && input.adtvIdr < MIN_LIQUID_ADTV_IDR) {
      applyCap(59, 'LOW_LIQUIDITY_CAP');
    }

    // 3. Falling Knife Guard: Wait for technical stabilization before strong conviction
    if (
      fundamentalScore !== null &&
      fundamentalScore >= 70 &&
      input.mosPct !== null &&
      input.mosPct >= 20 &&
      technicalScore !== null &&
      technicalScore < 40
    ) {
      applyCap(59, 'FALLING_KNIFE_GUARD');
    }

    // 4. Severe Overvaluation Guard: Even great momentum + quality shouldn't trigger Strong Bullish at >20% premium
    if (input.mosPct !== null && input.mosPct < -20) {
      applyCap(65, 'OVERVALUED_VALUATION_CAP');
    }

    score = capped;
  }

  return {
    score,
    rawScore,
    regime: classifySignalRegime(score),
    availablePillars,
    pillars: {
      fundamental: fundamentalScore,
      valuation: valuationScore,
      technical: technicalScore,
    },
    technical,
    guardrails,
  };
}
