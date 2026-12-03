import type { FundamentalQualitySummary } from './quality-score';
import type { RadarSignalSummary, TechnicalPhase } from './technical-signal';
import type { ValuationSummary } from './valuation';

export interface QuickSummaryInput {
  ticker: string;
  currentPrice: number;
  valuation: ValuationSummary;
  quality: FundamentalQualitySummary;
  signal: RadarSignalSummary;
  roePct: number | null;
  revenueGrowthPct: number | null;
  adtvIdr: number | null;
  marketCapIdr: number | null;
  rsi14: number | null;
  relativeVolume: number | null;
  perf1yPct: number | null;
  perfYtdPct: number | null;
  lang: 'en' | 'id';
}

export interface StockQuickSummary {
  headline: string;
  paragraphs: string[];
  strengths: string[];
  watchouts: string[];
}

function fmtPct(val: number, withSign = false): string {
  const sign = withSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

function fmtCompactRp(val: number, lang: 'en' | 'id'): string {
  const abs = Math.abs(val);
  if (abs >= 1e12) return `Rp ${(val / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `Rp ${(val / 1e9).toFixed(1)}${lang === 'id' ? 'M' : 'B'}`;
  if (abs >= 1e6) return `Rp ${(val / 1e6).toFixed(0)}${lang === 'id' ? 'Jt' : 'M'}`;
  return `Rp ${Math.round(val).toLocaleString('en-US')}`;
}

function phaseLabel(phase: TechnicalPhase, lang: 'en' | 'id'): string {
  if (lang === 'id') {
    if (phase === 'UPTREND') return 'tren naik (uptrend)';
    if (phase === 'DOWNTREND') return 'tren turun (downtrend)';
    if (phase === 'CONSOLIDATION') return 'fase konsolidasi';
    return 'tren belum terkonfirmasi';
  }
  if (phase === 'UPTREND') return 'an uptrend';
  if (phase === 'DOWNTREND') return 'a downtrend';
  if (phase === 'CONSOLIDATION') return 'consolidation';
  return 'an unconfirmed trend';
}

/**
 * Deterministic, rules-based Executive Quick Summary generator.
 * Produces transparent, zero-hallucination, OJK-compliant descriptive summaries
 * synchronized 100% with the stock's FQS, Core-3 Valuation, Technicals, and Guardrails.
 */
export function buildStockQuickSummary(input: QuickSummaryInput): StockQuickSummary {
  const {
    ticker,
    valuation,
    quality,
    signal,
    roePct,
    revenueGrowthPct,
    adtvIdr,
    marketCapIdr,
    rsi14,
    relativeVolume,
    perf1yPct,
    perfYtdPct,
    lang,
  } = input;

  const isId = lang === 'id';
  const mos = valuation.mosPct;
  const fqs = quality.score;
  const tms = signal.technical.score;
  const trap = valuation.valueTrapShield.riskLevel;

  // 1. Build Headline
  let headline: string;
  if (signal.regime === 'STRONG_BULLISH') {
    headline = isId
      ? `${ticker} menunjukkan keselarasan kuat antara kualitas bisnis (FQS ${fqs ?? '-'}), valuasi, dan momentum teknikal (Skor ${signal.score}/100).`
      : `${ticker} exhibits strong alignment across business quality (FQS ${fqs ?? '-'}), valuation, and technical momentum (Score ${signal.score}/100).`;
  } else if (signal.regime === 'CONSTRUCTIVE') {
    headline = isId
      ? `${ticker} berada dalam kondisi konstruktif (Skor ${signal.score}/100) dengan keseimbangan fundamental dan tren pasar yang positif.`
      : `${ticker} sits in a constructive setup (Score ${signal.score}/100) with balanced fundamentals and supportive market trend.`;
  } else if (signal.regime === 'NEUTRAL') {
    if (signal.guardrails.includes('FALLING_KNIFE_GUARD')) {
      headline = isId
        ? `${ticker} memiliki fundamental dan diskon valuasi solid, namun tren teknikal masih melemah — layak dipantau menunggu konfirmasi tren.`
        : `${ticker} combines solid fundamentals and valuation discount, but technical momentum remains weak — monitor for trend stabilization.`;
    } else {
      headline = isId
        ? `${ticker} berada pada kondisi netral (Skor ${signal.score}/100); perhatikan keselarasan valuasi dan tren sebelum mengambil keputusan.`
        : `${ticker} reads neutral overall (Score ${signal.score}/100); monitor valuation and trend confirmation closely.`;
    }
  } else if (signal.regime === 'CAUTION') {
    headline = isId
      ? `${ticker} berada di zona waspada (Skor ${signal.score}/100) karena tekanan fundamental, risiko valuasi, atau tren harga yang lemah.`
      : `${ticker} flags in the caution zone (Score ${signal.score}/100) due to fundamental strain, valuation risk, or weak price momentum.`;
  } else {
    headline = isId
      ? `Data kuantitatif ${ticker} masih terbatas untuk menghasilkan skor komposit penuh.`
      : `Quantitative data for ${ticker} is currently incomplete for a full composite assessment.`;
  }

  // 2. Paragraph 1: Fundamental & Valuation
  const p1Parts: string[] = [];
  if (fqs !== null) {
    p1Parts.push(
      isId
        ? `Secara fundamental, ${ticker} meraih Grade ${quality.grade} (FQS ${fqs}/100)`
        : `Fundamentally, ${ticker} earns Grade ${quality.grade} (FQS ${fqs}/100)`,
    );
  } else {
    p1Parts.push(
      isId
        ? `Skor kualitas fundamental ${ticker} belum tersedia lengkap`
        : `Fundamental quality coverage for ${ticker} is currently partial`,
    );
  }

  if (mos !== null) {
    const valDesc =
      valuation.valuationStatus === 'UNDERVALUED'
        ? isId
          ? `terdiskon ${fmtPct(mos, true)} dari estimasi nilai wajar median`
          : `trading at a ${fmtPct(mos, true)} discount to median fair value`
        : valuation.valuationStatus === 'FAIRLY_VALUED'
          ? isId
            ? `berada dekat harga wajar (MoS ${fmtPct(mos, true)})`
            : `trading near fair value (MoS ${fmtPct(mos, true)})`
          : isId
            ? `berada di atas estimasi harga wajar (MoS ${fmtPct(mos, true)})`
            : `trading above median fair value (MoS ${fmtPct(mos, true)})`;
    p1Parts.push(isId ? `dengan valuasi ${valDesc}.` : `while ${valDesc}.`);
  } else {
    p1Parts.push(
      isId
        ? `namun estimasi harga wajar belum dapat dihitung penuh.`
        : `though composite fair value is unavailable.`,
    );
  }

  // 3. Paragraph 2: Technical & Performance
  const p2Parts: string[] = [];
  if (tms !== null) {
    const pText = phaseLabel(signal.technical.phase, lang);
    const rsiFragment =
      rsi14 !== null
        ? isId
          ? ` dan RSI(14) di ${rsi14.toFixed(1)}`
          : ` with RSI(14) at ${rsi14.toFixed(1)}`
        : '';
    p2Parts.push(
      isId
        ? `Dari sisi teknikal, harga berada pada ${pText} (Skor Teknikal ${tms}/100, ${signal.technical.bullishSignals}/${signal.technical.totalSignals} indikator positif${rsiFragment}).`
        : `Technically, price action is in ${pText} (Technical Score ${tms}/100, ${signal.technical.bullishSignals}/${signal.technical.totalSignals} bullish signals${rsiFragment}).`,
    );
  }
  const perfRef = perf1yPct ?? perfYtdPct;
  const perfHorizon = perf1yPct !== null ? '1Y' : 'YTD';
  if (perfRef !== null) {
    p2Parts.push(
      isId
        ? `Performa historis ${perfHorizon} tercatat ${fmtPct(perfRef, true)}.`
        : `Historical ${perfHorizon} price return stands at ${fmtPct(perfRef, true)}.`,
    );
  }

  // 4. Paragraph 3: Liquidity & Risk
  const p3Parts: string[] = [];
  if (marketCapIdr !== null && adtvIdr !== null) {
    const capTier =
      marketCapIdr >= 10e12
        ? 'Big Cap'
        : marketCapIdr >= 1e12
          ? 'Mid Cap'
          : 'Small Cap';
    p3Parts.push(
      isId
        ? `Emiten masuk kategori ${capTier} (MCap ${fmtCompactRp(marketCapIdr, lang)}) dengan rata-rata transaksi harian ${fmtCompactRp(adtvIdr, lang)}.`
        : `Classified as ${capTier} (MCap ${fmtCompactRp(marketCapIdr, lang)}) with ${fmtCompactRp(adtvIdr, lang)} 30D average daily turnover.`,
    );
  }
  if (trap === 'CLEAR') {
    p3Parts.push(
      isId
        ? `Pengecekan Value Trap Shield bersih tanpa peringatan utama.`
        : `Value Trap Shield reports no major structural red flags.`,
    );
  } else if (trap === 'WATCH') {
    p3Parts.push(
      isId
        ? `Terdapat peringatan kehati-hatian (WATCH) pada Value Trap Shield yang perlu diverifikasi.`
        : `Value Trap Shield flags a WATCH caution that warrants deeper review.`,
    );
  } else {
    p3Parts.push(
      isId
        ? `Peringatan risiko tinggi (HIGH RISK) aktif pada Value Trap Shield — perlukan kehati-hatian ekstra.`
        : `Value Trap Shield flags HIGH RISK — exercise heightened due diligence.`,
    );
  }

  const paragraphs = [p1Parts.join(' '), p2Parts.join(' '), p3Parts.join(' ')].filter(Boolean);

  // 5. Strengths (up to 3)
  const strengths: string[] = [];
  if (fqs !== null && fqs >= 76) {
    strengths.push(
      isId
        ? `Kualitas fundamental kuat (Grade ${quality.grade}, FQS ${fqs}/100)`
        : `Strong business quality (Grade ${quality.grade}, FQS ${fqs}/100)`,
    );
  }
  if (mos !== null && mos >= 20 && trap !== 'HIGH_RISK') {
    strengths.push(
      isId
        ? `Margin of Safety menarik (${fmtPct(mos, true)})`
        : `Attractive Margin of Safety (${fmtPct(mos, true)})`,
    );
  }
  if (signal.technical.phase === 'UPTREND' && tms !== null && tms >= 65) {
    strengths.push(
      isId
        ? `Momentum teknikal konstruktif (${signal.technical.bullishSignals}/${signal.technical.totalSignals} sinyal bullish)`
        : `Constructive uptrend (${signal.technical.bullishSignals}/${signal.technical.totalSignals} bullish signals)`,
    );
  }
  if (roePct !== null && roePct >= 15 && strengths.length < 3) {
    strengths.push(
      isId ? `Profitabilitas ROE tinggi (${fmtPct(roePct)})` : `High ROE profitability (${fmtPct(roePct)})`,
    );
  }
  if (relativeVolume !== null && relativeVolume >= 1.5 && strengths.length < 3) {
    strengths.push(
      isId
        ? `Lonjakan volume transaksi (${relativeVolume.toFixed(2)}x rata-rata)`
        : `Elevated trading volume (${relativeVolume.toFixed(2)}x average)`,
    );
  }
  if (adtvIdr !== null && adtvIdr >= 5_000_000_000 && strengths.length < 3) {
    strengths.push(
      isId
        ? `Likuiditas tinggi (ADTV ${fmtCompactRp(adtvIdr, lang)}/hari)`
        : `High daily liquidity (ADTV ${fmtCompactRp(adtvIdr, lang)}/day)`,
    );
  }

  // 6. Watchouts (up to 3)
  const watchouts: string[] = [];
  if (trap === 'HIGH_RISK') {
    watchouts.push(
      isId
        ? `Risiko Value Trap tinggi (cek tren laba & leverage)`
        : `High Value Trap risk detected (review earnings & leverage)`,
    );
  } else if (trap === 'WATCH') {
    watchouts.push(
      isId
        ? `Waspada siklus komoditas / profitabilitas rendah`
        : `Cyclical peak or low-ROE caution active`,
    );
  }
  if (adtvIdr !== null && adtvIdr < 500_000_000) {
    watchouts.push(
      isId
        ? `Likuiditas rendah (${fmtCompactRp(adtvIdr, lang)}/hari) — rawan spread lebar`
        : `Low liquidity (${fmtCompactRp(adtvIdr, lang)}/day) — higher slippage risk`,
    );
  }
  if (signal.guardrails.includes('FALLING_KNIFE_GUARD')) {
    watchouts.push(
      isId
        ? `Tren teknikal masih turun — tunggu konfirmasi pembalikan`
        : `Downtrend still active — wait for technical stabilization`,
    );
  }
  if (rsi14 !== null && rsi14 >= 72 && watchouts.length < 3) {
    watchouts.push(
      isId
        ? `RSI(14) di ${rsi14.toFixed(1)} memasuki area jenuh beli (overbought)`
        : `RSI(14) at ${rsi14.toFixed(1)} approaching overbought territory`,
    );
  }
  if (mos !== null && mos < 0 && watchouts.length < 3) {
    watchouts.push(
      isId
        ? `Harga di atas estimasi nilai wajar (${fmtPct(mos, true)})`
        : `Price trades above median fair value (${fmtPct(mos, true)})`,
    );
  }
  if (revenueGrowthPct !== null && revenueGrowthPct < -5 && watchouts.length < 3) {
    watchouts.push(
      isId
        ? `Pendapatan tahunan terkontraksi (${fmtPct(revenueGrowthPct, true)})`
        : `Annual revenue contracting (${fmtPct(revenueGrowthPct, true)})`,
    );
  }

  return {
    headline,
    paragraphs,
    strengths: strengths.slice(0, 3),
    watchouts: watchouts.slice(0, 3),
  };
}
