import { describe, expect, it } from 'vitest';
import { getIdxTickSize } from '../idx-rules';
import { buildTradePlan, type TradePlanInput } from '../trade-plan';

function baseInput(overrides: Partial<TradePlanInput> = {}): TradePlanInput {
  return {
    currentPrice: 9500,
    fairValueConservative: 10200,
    fairValueModerate: 11500,
    fairValueOptimistic: 12800,
    valuationStatus: 'UNDERVALUED',
    mosPct: 17.4,
    valueTrapRiskLevel: 'CLEAR',
    valueTrapReasons: [],
    fqsScore: 84,
    technicalPhase: 'UPTREND',
    signalRegime: 'STRONG_BULLISH',
    guardrails: [],
    ema20: 9350,
    ema50: 9100,
    sma200: 8800,
    pivotS1: 9200,
    pivotR1: 10600,
    atr14: 180,
    rsi14: 56,
    adtvIdr: 500_000_000_000,
    high52w: 11200,
    low52w: 8400,
    avgBuyPrice: null,
    ...overrides,
  };
}

describe('buildTradePlan', () => {
  it('returns INSUFFICIENT_DATA for invalid price or missing valuation & technical anchors', () => {
    const zeroPrice = buildTradePlan(baseInput({ currentPrice: 0 }));
    expect(zeroPrice.status).toBe('INSUFFICIENT_DATA');
    expect(zeroPrice.basis).toBe('NONE');
    expect(zeroPrice.entryZone).toBeNull();
    expect(zeroPrice.rrVerdict).toBe('UNKNOWN');

    const noAnchors = buildTradePlan(
      baseInput({
        fairValueConservative: null,
        fairValueModerate: null,
        fairValueOptimistic: null,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: null,
        high52w: null,
        low52w: null,
      }),
    );
    expect(noAnchors.status).toBe('INSUFFICIENT_DATA');
    expect(noAnchors.basis).toBe('NONE');
  });

  it('produces IDX-tick-aligned Entry, Hold, TP1, TP2, Stop-Loss, net returns, and anchors for an undervalued uptrend stock', () => {
    const plan = buildTradePlan(baseInput());
    expect(plan.status).toBe('IN_ENTRY_ZONE');
    expect(plan.basis).toBe('FUNDAMENTAL_TECHNICAL');
    expect(plan.entryAnchor).toBe('VALUE_AND_SUPPORT');
    expect(plan.stopLossAnchor).toBe('ATR_STOP_BUFFER');
    expect(plan.warnings).toEqual([]);
    expect(plan.isTrailingStop).toBe(false);
    expect(plan.userNetBepPrice).toBeNull();

    // Strict monotonic ordering: SL < entryLow <= entryHigh < holdLow <= holdHigh < TP1 < TP2
    expect(plan.stopLossPrice!).toBeLessThan(plan.entryZone!.low);
    expect(plan.entryZone!.low).toBeLessThanOrEqual(plan.entryZone!.high);
    expect(plan.entryZone!.high).toBeLessThan(plan.holdZone!.low);
    expect(plan.holdZone!.high).toBeLessThan(plan.tp1!.price);
    expect(plan.tp1!.price).toBeLessThan(plan.tp2!.price);

    // Every price level respects official IDX tick fractions
    for (const p of [
      plan.stopLossPrice!,
      plan.entryZone!.low,
      plan.entryZone!.high,
      plan.tp1!.price,
      plan.tp2!.price,
    ]) {
      expect(p % getIdxTickSize(p)).toBe(0);
    }

    // Net upside after IDX fees (0.15% + 0.25%) is strictly lower than gross upside
    expect(plan.tp1!.netUpsideFromEntryPct).toBeLessThan(plan.tp1!.upsideFromEntryPct);
    expect(plan.tp1!.riskReward).toBeGreaterThanOrEqual(1.5);
    expect(['ATTRACTIVE', 'FAIR']).toContain(plan.rrVerdict);
  });

  it('enforces RSI >= 70 overbought chase guard, low liquidity slippage warning, and cyclical peak TP2 cap', () => {
    const plan = buildTradePlan(
      baseInput({
        rsi14: 74.5,
        adtvIdr: 200_000_000, // < Rp 500M
        valueTrapReasons: ['CYCLICAL_PEAK_WARNING'],
        fairValueConservative: 10200,
        fairValueModerate: 10500,
        fairValueOptimistic: 14000,
        high52w: null,
      }),
    );

    // RSI overbought blocks IN_ENTRY_ZONE and downgrades to WAIT_PULLBACK
    expect(plan.status).toBe('WAIT_PULLBACK');
    expect(plan.warnings).toContain('RSI_OVERBOUGHT');
    expect(plan.warnings).toContain('LOW_LIQUIDITY_SLIPPAGE');
    expect(plan.warnings).toContain('CYCLICAL_PEAK_CAUTION');
    // Cyclical peak guard skips optimistic DCF (14000) for TP2
    expect(plan.tp2!.anchor).not.toBe('FV_OPTIMISTIC');
  });

  it('detects position-aware Net BEP, TP1_BELOW_USER_BEP warning, and Trailing Stop profit protection', () => {
    // Case A: User bought high (Rp 11,000) -> TP1 (Rp 10,200) is below User Net BEP
    const floatingLossPlan = buildTradePlan(baseInput({ avgBuyPrice: 11000 }));
    expect(floatingLossPlan.userNetBepPrice).toBeGreaterThan(11000);
    expect(floatingLossPlan.isTrailingStop).toBe(false);
    expect(floatingLossPlan.warnings).toContain('TP1_BELOW_USER_BEP');
    expect(floatingLossPlan.tp1!.vsUserAvgPct).toBeLessThan(0);

    // Case B: User bought low (Rp 7,500) -> Stop-Loss (~8,850) sits above User Net BEP -> Trailing Stop!
    const floatingProfitPlan = buildTradePlan(baseInput({ avgBuyPrice: 7500 }));
    expect(floatingProfitPlan.isTrailingStop).toBe(true);
    expect(floatingProfitPlan.warnings).not.toContain('TP1_BELOW_USER_BEP');
    expect(floatingProfitPlan.tp1!.vsUserAvgPct).toBeGreaterThan(30);
  });

  it('never produces an inverted TP1 below currentPrice on overvalued stocks and flags OVERVALUED_TECHNICAL_TARGET', () => {
    const plan = buildTradePlan(
      baseInput({
        currentPrice: 3100,
        fairValueConservative: 2200,
        fairValueModerate: 2600,
        fairValueOptimistic: 2900,
        valuationStatus: 'OVERVALUED',
        mosPct: -19.2,
        ema20: 2950,
        ema50: 2750,
        sma200: 2500,
        pivotS1: 2920,
        pivotR1: 3350,
        atr14: 90,
        high52w: 3800,
      }),
    );

    expect(plan.status).toBe('WAIT_PULLBACK');
    expect(plan.warnings).toContain('OVERVALUED_TECHNICAL_TARGET');
    expect(plan.entryZone!.high).toBeLessThan(3100);
    expect(plan.tp1!.price).toBe(3350);
    expect(plan.tp1!.anchor).toBe('PIVOT_R1');
    expect(plan.tp1!.upsideFromCurrentPct).toBeGreaterThan(0);
    expect(plan.tp2!.price).toBe(3800);
    expect(plan.tp2!.anchor).toBe('HIGH_52W');
  });

  it('flags UNFAVORABLE_RR and blocks IN_ENTRY_ZONE when R:R < 1.0, and supports FAIR / ATTRACTIVE R:R tiers', () => {
    // Tight TP1 (~1050, >3% above currentPrice 1000) vs wide ATR stop -> R:R < 1.0 -> WAIT_PULLBACK + UNFAVORABLE_RR
    const poorRr = buildTradePlan(
      baseInput({
        currentPrice: 1000,
        fairValueConservative: 1050,
        fairValueModerate: 1200,
        fairValueOptimistic: 1350,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: 75, // 7.5% ATR -> wide stop
        high52w: null,
      }),
    );
    expect(poorRr.rrVerdict).toBe('UNFAVORABLE');
    expect(poorRr.warnings).toContain('UNFAVORABLE_RR');
    expect(poorRr.tp1!.riskReward).toBeLessThan(1);
    expect(poorRr.status).toBe('WAIT_PULLBACK');

    // ATTRACTIVE R:R (>= 2.0)
    const attractiveRr = buildTradePlan(
      baseInput({
        currentPrice: 1000,
        fairValueConservative: 1250,
        fairValueModerate: 1450,
        fairValueOptimistic: 1650,
        pivotR1: null,
        atr14: 20,
      }),
    );
    expect(attractiveRr.rrVerdict).toBe('ATTRACTIVE');
    expect(attractiveRr.tp1!.riskReward).toBeGreaterThanOrEqual(2);

    // FAIR R:R (between 1.5 and 1.99)
    const fairRr = buildTradePlan(
      baseInput({
        currentPrice: 1000,
        fairValueConservative: 1120,
        fairValueModerate: 1300,
        fairValueOptimistic: 1500,
        ema20: 980,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: 35,
      }),
    );
    expect(fairRr.rrVerdict).toBe('FAIR');
    expect(fairRr.tp1!.riskReward).toBeGreaterThanOrEqual(1.5);
    expect(fairRr.tp1!.riskReward).toBeLessThan(2);
  });

  it('returns NEAR_TP, WAIT_CONFIRMATION, and AVOID_HIGH_RISK statuses accurately', () => {
    // NEAR_TP: price already within 3% of TP1 (non-overvalued or technical-only where currentPrice approaches TP1)
    const nearTp = buildTradePlan(
      baseInput({
        currentPrice: 1000,
        fairValueConservative: null,
        fairValueModerate: 1015,
        fairValueOptimistic: 1250,
        ema20: 920,
        ema50: 880,
        sma200: null,
        pivotS1: null,
        pivotR1: 1015,
        atr14: 25,
        high52w: null,
      }),
    );
    expect(nearTp.status).toBe('NEAR_TP');

    // WAIT_CONFIRMATION: undervalued in downtrend / falling knife
    const fallingKnife = buildTradePlan(
      baseInput({
        currentPrice: 2800,
        fairValueConservative: 3400,
        fairValueModerate: 3900,
        fairValueOptimistic: 4400,
        technicalPhase: 'DOWNTREND',
        guardrails: ['FALLING_KNIFE_GUARD'],
        ema20: 2950,
        ema50: 3150,
        sma200: 3400,
        pivotS1: 2720,
        pivotR1: 3000,
        atr14: 75,
        high52w: 3800,
      }),
    );
    expect(fallingKnife.status).toBe('WAIT_CONFIRMATION');

    // AVOID_HIGH_RISK: value trap or FQS < 40
    expect(buildTradePlan(baseInput({ valueTrapRiskLevel: 'HIGH_RISK' })).status).toBe(
      'AVOID_HIGH_RISK',
    );
    expect(buildTradePlan(baseInput({ fqsScore: 32 })).status).toBe('AVOID_HIGH_RISK');
  });

  it('covers FUNDAMENTAL_ONLY, TECHNICAL_ONLY, deeper support, ATR fallback, and Rp 1 floor edge cases', () => {
    // Fundamental-only fairly valued slightly above value ceiling (VALUE_DISCOUNT anchor)
    const fundOnly = buildTradePlan(
      baseInput({
        currentPrice: 980,
        fairValueConservative: null,
        fairValueModerate: 1000,
        fairValueOptimistic: 1300,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: null,
        high52w: null,
        low52w: null,
      }),
    );
    expect(fundOnly.basis).toBe('FUNDAMENTAL_ONLY');
    expect(fundOnly.entryAnchor).toBe('VALUE_DISCOUNT');
    expect(fundOnly.tp2!.anchor).toBe('FV_OPTIMISTIC');

    // Fairly valued with nearby support present
    const fairlyWithSupport = buildTradePlan(
      baseInput({
        currentPrice: 970,
        fairValueConservative: 900,
        fairValueModerate: 1000,
        fairValueOptimistic: 1150,
        ema20: 950,
        ema50: 920,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: 20,
        high52w: null,
      }),
    );
    expect(fairlyWithSupport.entryAnchor).toBe('VALUE_AND_SUPPORT');

    // Overvalued without technical supports (hits ATR projection fallback for TP1 & TP2)
    const overvalNoTech = buildTradePlan(
      baseInput({
        currentPrice: 1200,
        fairValueConservative: 700,
        fairValueModerate: 800,
        fairValueOptimistic: 900,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: null,
        high52w: null,
        low52w: null,
      }),
    );
    expect(overvalNoTech.tp1!.anchor).toBe('ATR_PROJECTION');
    expect(overvalNoTech.tp2!.anchor).toBe('ATR_PROJECTION');
    expect(overvalNoTech.entryAnchor).toBe('VALUE_DISCOUNT');

    // Technical-only with and without nearby support
    const techWithSupport = buildTradePlan(
      baseInput({
        currentPrice: 500,
        fairValueConservative: null,
        fairValueModerate: null,
        fairValueOptimistic: null,
        ema20: 490,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: 560,
        atr14: 15,
        high52w: null,
      }),
    );
    expect(techWithSupport.basis).toBe('TECHNICAL_ONLY');
    expect(techWithSupport.entryAnchor).toBe('TECH_SUPPORT');

    const techNoSupport = buildTradePlan(
      baseInput({
        currentPrice: 500,
        fairValueConservative: null,
        fairValueModerate: null,
        fairValueOptimistic: null,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: 20,
        high52w: null,
      }),
    );
    expect(techNoSupport.basis).toBe('TECHNICAL_ONLY');

    // Rp 1 floor stock (stopLossPrice = null, holdZone = null, rrVerdict = UNKNOWN)
    const floorStock = buildTradePlan(
      baseInput({
        currentPrice: 1,
        fairValueConservative: null,
        fairValueModerate: 2,
        fairValueOptimistic: null,
        ema20: null,
        ema50: null,
        sma200: null,
        pivotS1: null,
        pivotR1: null,
        atr14: null,
        high52w: null,
      }),
    );
    expect(floorStock.stopLossPrice).toBeNull();
    expect(floorStock.stopLossAnchor).toBeNull();
    expect(floorStock.holdZone).toBeNull();
    expect(floorStock.rrVerdict).toBe('UNKNOWN');
  });
});
