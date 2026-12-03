import {
  ceilToIdxTick,
  DEFAULT_BUY_FEE_PCT,
  DEFAULT_SELL_FEE_PCT,
  floorToIdxTick,
  MIN_IDX_PRICE,
  round2,
  stepIdxPrice,
} from './idx-rules';
import {
  MIN_LIQUID_ADTV_IDR,
  type RadarSignalRegime,
  type SignalGuardrailCode,
  type TechnicalPhase,
} from './technical-signal';
import type { ValuationStatus, ValueTrapRiskLevel, ValueTrapWarningCode } from './valuation';

/**
 * OJK-compliant analytical price zone status describing where the current price sits
 * relative to mathematically derived Entry, Hold, TP1, TP2, and Risk-Limit zones.
 */
export type TradePlanStatus =
  | 'IN_ENTRY_ZONE'
  | 'WAIT_PULLBACK'
  | 'NEAR_TP'
  | 'WAIT_CONFIRMATION'
  | 'AVOID_HIGH_RISK'
  | 'INSUFFICIENT_DATA';

export type TradePlanBasis =
  | 'FUNDAMENTAL_TECHNICAL'
  | 'FUNDAMENTAL_ONLY'
  | 'TECHNICAL_ONLY'
  | 'NONE';

export type RiskRewardVerdict = 'ATTRACTIVE' | 'FAIR' | 'UNFAVORABLE' | 'UNKNOWN';

export type TradePlanWarningCode =
  | 'RSI_OVERBOUGHT'
  | 'LOW_LIQUIDITY_SLIPPAGE'
  | 'UNFAVORABLE_RR'
  | 'OVERVALUED_TECHNICAL_TARGET'
  | 'CYCLICAL_PEAK_CAUTION'
  | 'TP1_BELOW_USER_BEP';

export type TradePlanAnchorCode =
  | 'VALUE_AND_SUPPORT'
  | 'VALUE_DISCOUNT'
  | 'TECH_SUPPORT'
  | 'FV_CONSERVATIVE'
  | 'FV_MODERATE'
  | 'FV_OPTIMISTIC'
  | 'PIVOT_R1'
  | 'HIGH_52W'
  | 'ATR_PROJECTION'
  | 'ATR_STOP_BUFFER';

export interface TradePlanInput {
  currentPrice: number;
  fairValueConservative: number | null;
  fairValueModerate: number | null;
  fairValueOptimistic: number | null;
  valuationStatus: ValuationStatus;
  mosPct: number | null;
  valueTrapRiskLevel: ValueTrapRiskLevel;
  valueTrapReasons?: readonly ValueTrapWarningCode[];
  fqsScore: number | null;
  technicalPhase: TechnicalPhase;
  signalRegime: RadarSignalRegime;
  guardrails: readonly SignalGuardrailCode[];
  ema20: number | null;
  ema50: number | null;
  sma200: number | null;
  pivotS1: number | null;
  pivotR1: number | null;
  atr14: number | null;
  rsi14?: number | null;
  adtvIdr?: number | null;
  high52w: number | null;
  low52w: number | null;
  /** Optional user holding average buy price (IDR/share) for position-aware BEP & trailing stop context. */
  avgBuyPrice?: number | null;
}

export interface PriceZoneRange {
  low: number;
  high: number;
}

export interface TradePlanTarget {
  price: number;
  upsideFromCurrentPct: number;
  upsideFromEntryPct: number;
  /** Net upside from entryMid after standard IDX round-trip fees (0.15% buy + 0.25% sell). */
  netUpsideFromEntryPct: number;
  /** Return vs user's owned average buy price (null when stock is not owned). */
  vsUserAvgPct: number | null;
  riskReward: number | null;
  anchor: TradePlanAnchorCode;
}

export interface TradePlanSummary {
  status: TradePlanStatus;
  basis: TradePlanBasis;
  currentPrice: number;
  entryZone: PriceZoneRange | null;
  entryMid: number | null;
  entryAnchor: TradePlanAnchorCode | null;
  holdZone: PriceZoneRange | null;
  tp1: TradePlanTarget | null;
  tp2: TradePlanTarget | null;
  stopLossPrice: number | null;
  stopLossRiskPct: number | null;
  stopLossAnchor: TradePlanAnchorCode | null;
  /** True when user owns shares and stopLossPrice sits above user's net BEP (profit-protection trailing stop). */
  isTrailingStop: boolean;
  /** Exact IDX tick break-even price for user's owned avgBuyPrice after 0.15% buy + 0.25% sell fees. */
  userNetBepPrice: number | null;
  rrVerdict: RiskRewardVerdict;
  warnings: TradePlanWarningCode[];
}

const IDX_BUY_MULT = 1 + DEFAULT_BUY_FEE_PCT / 100;
const IDX_SELL_MULT = 1 - DEFAULT_SELL_FEE_PCT / 100;

function isPositiveFinite(val: number | null | undefined): val is number {
  return val !== null && val !== undefined && Number.isFinite(val) && val > 0;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function snapValidTickFloor(price: number): number {
  return Math.max(MIN_IDX_PRICE, floorToIdxTick(price));
}

function snapValidTickCeil(price: number): number {
  return Math.max(MIN_IDX_PRICE, ceilToIdxTick(price));
}

function netReturnPct(buyPrice: number, sellPrice: number): number {
  const netCost = buyPrice * IDX_BUY_MULT;
  const netProceeds = sellPrice * IDX_SELL_MULT;
  return round2(((netProceeds - netCost) / netCost) * 100);
}

/**
 * Computes institutional-grade, 100% IDX-tick-aligned analytical reference zones:
 *   Stop-Loss < Entry Zone (Low..High) < Hold Zone (Low..High) < TP 1 < TP 2
 *
 * Incorporates Senior Investment Manager guardrails:
 * - Multi-factor confluence (Core-3 Fair Value + EMA/Pivot/52W + ATR14)
 * - RSI(14) >= 70 overbought chase guard
 * - Low liquidity (ADTV < Rp 500M) slippage warning
 * - Cyclical peak earnings cap on TP 2
 * - Position-aware IDX Net BEP (fees included), TP1-below-BEP guard, and Trailing Stop detection
 * - Net-of-fees return & Risk-to-Reward quality verdict
 *
 * Strictly deterministic and OJK-compliant (analytical reference zones, not prescriptive advice).
 */
export function buildTradePlan(input: TradePlanInput): TradePlanSummary {
  const {
    currentPrice,
    fairValueConservative,
    fairValueModerate,
    fairValueOptimistic,
    valueTrapRiskLevel,
    valueTrapReasons = [],
    fqsScore,
    technicalPhase,
    guardrails,
    ema20,
    ema50,
    sma200,
    pivotS1,
    pivotR1,
    atr14,
    rsi14 = null,
    adtvIdr = null,
    high52w,
    avgBuyPrice = null,
  } = input;

  if (!isPositiveFinite(currentPrice) || currentPrice < MIN_IDX_PRICE) {
    return {
      status: 'INSUFFICIENT_DATA',
      basis: 'NONE',
      currentPrice: 0,
      entryZone: null,
      entryMid: null,
      entryAnchor: null,
      holdZone: null,
      tp1: null,
      tp2: null,
      stopLossPrice: null,
      stopLossRiskPct: null,
      stopLossAnchor: null,
      isTrailingStop: false,
      userNetBepPrice: null,
      rrVerdict: 'UNKNOWN',
      warnings: [],
    };
  }

  const hasFundamental = isPositiveFinite(fairValueModerate);
  const rawTechSupports = [pivotS1, ema20, ema50, sma200].filter(isPositiveFinite);
  const hasTechnical =
    rawTechSupports.length > 0 || isPositiveFinite(pivotR1) || isPositiveFinite(atr14);

  if (!hasFundamental && !hasTechnical) {
    return {
      status: 'INSUFFICIENT_DATA',
      basis: 'NONE',
      currentPrice,
      entryZone: null,
      entryMid: null,
      entryAnchor: null,
      holdZone: null,
      tp1: null,
      tp2: null,
      stopLossPrice: null,
      stopLossRiskPct: null,
      stopLossAnchor: null,
      isTrailingStop: false,
      userNetBepPrice: null,
      rrVerdict: 'UNKNOWN',
      warnings: [],
    };
  }

  const basis: TradePlanBasis =
    hasFundamental && hasTechnical
      ? 'FUNDAMENTAL_TECHNICAL'
      : hasFundamental
        ? 'FUNDAMENTAL_ONLY'
        : 'TECHNICAL_ONLY';

  const warnings: TradePlanWarningCode[] = [];
  const isOvervaluedBeyondFv = hasFundamental && currentPrice > fairValueModerate * 1.05;
  const isCyclicalPeak = valueTrapReasons.includes('CYCLICAL_PEAK_WARNING');
  const isRsiOverbought = rsi14 !== null && Number.isFinite(rsi14) && rsi14 >= 70;
  const isLowLiquidity =
    adtvIdr !== null && Number.isFinite(adtvIdr) && adtvIdr < MIN_LIQUID_ADTV_IDR;

  if (isRsiOverbought) warnings.push('RSI_OVERBOUGHT');
  if (isLowLiquidity) warnings.push('LOW_LIQUIDITY_SLIPPAGE');
  if (isCyclicalPeak) warnings.push('CYCLICAL_PEAK_CAUTION');
  if (isOvervaluedBeyondFv) warnings.push('OVERVALUED_TECHNICAL_TARGET');

  // 1. Volatility unit (ATR14 clamped to [1.5%, 7.5%] of current price; fallback 3%)
  const volUnit = isPositiveFinite(atr14)
    ? clamp(atr14, currentPrice * 0.015, currentPrice * 0.075)
    : currentPrice * 0.03;

  // 2. Realistic nearby technical supports (within [78%, 101%] of currentPrice)
  const nearbySupports = rawTechSupports
    .filter((s) => s >= currentPrice * 0.78 && s <= currentPrice * 1.01)
    .sort((a, b) => b - a);

  const nearestSupport = nearbySupports[0] ?? null;
  const deeperSupport =
    nearbySupports.find((s) => nearestSupport !== null && s <= nearestSupport * 0.98) ?? null;

  // 3. Entry Zone (Low..High) — confluence of Fair Value discount & technical support
  let rawEntryHigh: number;
  let entryAnchor: TradePlanAnchorCode;

  if (hasFundamental) {
    const fvMod = fairValueModerate;
    const valueCeiling = isPositiveFinite(fairValueConservative)
      ? Math.min(fvMod * 0.92, Math.max(fairValueConservative, fvMod * 0.8))
      : fvMod * 0.88;

    if (currentPrice <= fvMod * 1.02) {
      if (currentPrice <= valueCeiling) {
        rawEntryHigh = currentPrice;
        entryAnchor = nearestSupport !== null ? 'VALUE_AND_SUPPORT' : 'VALUE_DISCOUNT';
      } else {
        const pullbackRef =
          nearestSupport !== null
            ? Math.min(nearestSupport, currentPrice)
            : currentPrice - 0.6 * volUnit;
        rawEntryHigh = clamp(
          Math.max(valueCeiling, pullbackRef),
          currentPrice * 0.86,
          currentPrice,
        );
        entryAnchor = nearestSupport !== null ? 'VALUE_AND_SUPPORT' : 'VALUE_DISCOUNT';
      }
    } else {
      const techAnchor = nearestSupport !== null ? nearestSupport : currentPrice - 1.5 * volUnit;
      rawEntryHigh = clamp(
        Math.min(techAnchor, Math.max(fvMod, currentPrice * 0.85)),
        currentPrice * 0.82,
        currentPrice * 0.96,
      );
      entryAnchor = nearestSupport !== null ? 'VALUE_AND_SUPPORT' : 'VALUE_DISCOUNT';
    }
  } else {
    rawEntryHigh =
      nearestSupport !== null
        ? Math.min(currentPrice, nearestSupport)
        : currentPrice - 0.5 * volUnit;
    entryAnchor = 'TECH_SUPPORT';
  }

  const entryHigh = snapValidTickFloor(rawEntryHigh);

  // Entry Low: deeper support or ~1.4x ATR below entryHigh (bounded to 2.5%..8% band width)
  const defaultEntryLow = entryHigh - clamp(1.4 * volUnit, entryHigh * 0.025, entryHigh * 0.08);
  const rawEntryLow =
    deeperSupport !== null && deeperSupport < entryHigh && deeperSupport >= entryHigh * 0.9
      ? deeperSupport
      : defaultEntryLow;
  const entryLow = snapValidTickFloor(rawEntryLow);
  const entryMid = round2((entryLow + entryHigh) / 2);

  // 4. Stop-Loss / Risk Limit Reference (strictly below entryLow when entryLow > Rp 1)
  let stopLossPrice: number | null = null;
  let stopLossRiskPct: number | null = null;
  let stopLossAnchor: TradePlanAnchorCode | null = null;
  if (entryLow > MIN_IDX_PRICE) {
    const stopDistance = clamp(1.5 * volUnit, entryLow * 0.03, entryMid * 0.1);
    stopLossPrice = Math.min(
      stepIdxPrice(entryLow, 'down'),
      snapValidTickFloor(entryLow - stopDistance),
    );
    stopLossRiskPct = round2(((stopLossPrice - entryMid) / entryMid) * 100);
    stopLossAnchor = 'ATR_STOP_BUFFER';
  }

  // 5. TP 1 (Conservative Target)
  // Always strictly above entryHigh, AND for overvalued stocks strictly above currentPrice
  // (using technical resistance with OVERVALUED_TECHNICAL_TARGET warning rather than an inverted negative TP1).
  const minTp1Base = isOvervaluedBeyondFv
    ? Math.max(stepIdxPrice(currentPrice, 'up'), currentPrice * 1.04)
    : Math.max(stepIdxPrice(entryHigh, 'up'), entryMid * 1.06);

  const tp1Candidates: Array<{ price: number; anchor: TradePlanAnchorCode }> = [];

  if (!isOvervaluedBeyondFv) {
    if (isPositiveFinite(fairValueConservative) && fairValueConservative >= minTp1Base) {
      tp1Candidates.push({
        price: Math.min(fairValueConservative, entryMid * 1.35),
        anchor: 'FV_CONSERVATIVE',
      });
    }
    if (isPositiveFinite(fairValueModerate) && fairValueModerate >= minTp1Base) {
      tp1Candidates.push({
        price: Math.min(fairValueModerate, entryMid * 1.35),
        anchor: 'FV_MODERATE',
      });
    }
  }

  const r1Ceiling = isOvervaluedBeyondFv ? currentPrice * 1.35 : entryMid * 1.35;
  if (isPositiveFinite(pivotR1) && pivotR1 >= minTp1Base && pivotR1 <= r1Ceiling) {
    tp1Candidates.push({ price: pivotR1, anchor: 'PIVOT_R1' });
  }

  let tp1Chosen: { price: number; anchor: TradePlanAnchorCode };
  if (tp1Candidates.length > 0) {
    tp1Chosen = tp1Candidates.reduce((best, cur) => (cur.price < best.price ? cur : best));
  } else {
    const techBase = Math.max(currentPrice, entryHigh);
    tp1Chosen = {
      price: Math.max(
        minTp1Base,
        techBase + clamp(2.5 * volUnit, techBase * 0.06, techBase * 0.18),
      ),
      anchor: 'ATR_PROJECTION',
    };
  }

  const tp1Price = snapValidTickCeil(tp1Chosen.price);

  // 6. TP 2 (Optimistic / Full Target) — strictly above TP 1 (at least +6% above TP 1)
  const minTp2 = Math.max(stepIdxPrice(tp1Price, 'up'), tp1Price * 1.06);
  const maxRealisticTp2 = entryMid * 2.0;
  const tp2Candidates: Array<{ price: number; anchor: TradePlanAnchorCode }> = [];

  if (!isOvervaluedBeyondFv) {
    if (isPositiveFinite(fairValueModerate) && fairValueModerate >= minTp2) {
      tp2Candidates.push({
        price: Math.min(fairValueModerate, maxRealisticTp2),
        anchor: 'FV_MODERATE',
      });
    }
    // Cyclical Peak Guard: avoid using optimistic peak DCF multiple for cyclical commodities
    if (
      !isCyclicalPeak &&
      isPositiveFinite(fairValueOptimistic) &&
      fairValueOptimistic >= minTp2
    ) {
      tp2Candidates.push({
        price: Math.min(fairValueOptimistic, maxRealisticTp2),
        anchor: 'FV_OPTIMISTIC',
      });
    }
  }
  if (isPositiveFinite(high52w) && high52w >= minTp2 && high52w <= maxRealisticTp2) {
    tp2Candidates.push({ price: high52w, anchor: 'HIGH_52W' });
  }

  const tp2Chosen: { price: number; anchor: TradePlanAnchorCode } =
    tp2Candidates.length > 0
      ? tp2Candidates.reduce((best, cur) => (cur.price < best.price ? cur : best))
      : {
          price: Math.max(minTp2, tp1Price + clamp(3 * volUnit, tp1Price * 0.08, tp1Price * 0.22)),
          anchor: 'ATR_PROJECTION',
        };

  const tp2Price = snapValidTickCeil(tp2Chosen.price);

  // 7. Hold Zone (between entryHigh and tp1Price)
  const holdLow = stepIdxPrice(entryHigh, 'up');
  const holdHigh = stepIdxPrice(tp1Price, 'down');
  const holdZone: PriceZoneRange | null =
    holdLow <= holdHigh ? { low: holdLow, high: holdHigh } : null;

  // 8. Position-Aware User Net BEP & Trailing Stop Intelligence
  const hasUserAvg = isPositiveFinite(avgBuyPrice);
  const userNetBepPrice = hasUserAvg
    ? ceilToIdxTick((avgBuyPrice * IDX_BUY_MULT) / IDX_SELL_MULT)
    : null;
  const isTrailingStop =
    userNetBepPrice !== null && stopLossPrice !== null && stopLossPrice > userNetBepPrice;

  if (userNetBepPrice !== null && tp1Price < userNetBepPrice) {
    warnings.push('TP1_BELOW_USER_BEP');
  }

  // 9. Risk-to-Reward & Net-of-Fees Metrics
  const riskPerShare = stopLossPrice !== null ? entryMid - stopLossPrice : 0;
  const tp1Rr = riskPerShare > 0 ? round2((tp1Price - entryMid) / riskPerShare) : null;
  const tp2Rr = riskPerShare > 0 ? round2((tp2Price - entryMid) / riskPerShare) : null;

  let rrVerdict: RiskRewardVerdict = 'UNKNOWN';
  if (tp1Rr !== null) {
    if (tp1Rr >= 2) rrVerdict = 'ATTRACTIVE';
    else if (tp1Rr >= 1.5) rrVerdict = 'FAIR';
    else {
      rrVerdict = 'UNFAVORABLE';
      warnings.push('UNFAVORABLE_RR');
    }
  }

  const tp1: TradePlanTarget = {
    price: tp1Price,
    upsideFromCurrentPct: round2(((tp1Price - currentPrice) / currentPrice) * 100),
    upsideFromEntryPct: round2(((tp1Price - entryMid) / entryMid) * 100),
    netUpsideFromEntryPct: netReturnPct(entryMid, tp1Price),
    vsUserAvgPct: hasUserAvg ? netReturnPct(avgBuyPrice, tp1Price) : null,
    riskReward: tp1Rr,
    anchor: tp1Chosen.anchor,
  };
  const tp2: TradePlanTarget = {
    price: tp2Price,
    upsideFromCurrentPct: round2(((tp2Price - currentPrice) / currentPrice) * 100),
    upsideFromEntryPct: round2(((tp2Price - entryMid) / entryMid) * 100),
    netUpsideFromEntryPct: netReturnPct(entryMid, tp2Price),
    vsUserAvgPct: hasUserAvg ? netReturnPct(avgBuyPrice, tp2Price) : null,
    riskReward: tp2Rr,
    anchor: tp2Chosen.anchor,
  };

  // 10. Determine Current Price Position Status with Institutional Guardrails
  const isHighRisk =
    valueTrapRiskLevel === 'HIGH_RISK' || (fqsScore !== null && fqsScore < 40);
  const isFallingKnife =
    technicalPhase === 'DOWNTREND' || guardrails.includes('FALLING_KNIFE_GUARD');
  const isPoorRiskReward = tp1Rr !== null && tp1Rr < 1;

  let status: TradePlanStatus;
  if (isHighRisk) {
    status = 'AVOID_HIGH_RISK';
  } else if (currentPrice >= tp1Price * 0.97) {
    status = 'NEAR_TP';
  } else if (currentPrice <= entryHigh * 1.01) {
    if (isFallingKnife) {
      status = 'WAIT_CONFIRMATION';
    } else if (isRsiOverbought || isPoorRiskReward) {
      status = 'WAIT_PULLBACK';
    } else {
      status = 'IN_ENTRY_ZONE';
    }
  } else {
    status = 'WAIT_PULLBACK';
  }

  return {
    status,
    basis,
    currentPrice,
    entryZone: { low: entryLow, high: entryHigh },
    entryMid,
    entryAnchor,
    holdZone,
    tp1,
    tp2,
    stopLossPrice,
    stopLossRiskPct,
    stopLossAnchor,
    isTrailingStop,
    userNetBepPrice,
    rrVerdict,
    warnings,
  };
}
