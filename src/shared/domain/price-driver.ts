import type { FundamentalQualitySummary } from './quality-score';
import type { TechnicalPhase } from './technical-signal';
import type { ValuationSummary } from './valuation';

export type PriceMovementDirection = 'UP' | 'DOWN' | 'FLAT';

export type PriceDriverScope =
  | 'MARKET_WIDE'
  | 'SECTOR_DRIVEN'
  | 'STOCK_SPECIFIC'
  | 'CONSOLIDATING';

export type PriceDriverCategory =
  | 'MARKET'
  | 'SECTOR'
  | 'VOLUME'
  | 'INTRADAY'
  | 'TECHNICAL'
  | 'FUNDAMENTAL'
  | 'NEWS';

export type PriceDriverImpact = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';

export type NewsCatalystTag =
  | 'EARNINGS'
  | 'DIVIDEND_CORP_ACTION'
  | 'SECTOR_MACRO'
  | 'ANALYST_FLOW'
  | 'REGULATION_RISK'
  | 'GENERAL';

export interface PriceDriverNewsInput {
  title: string;
  source: string;
  url: string;
  publishedAt: string | null;
}

export interface ClassifiedNewsItem extends PriceDriverNewsInput {
  catalyst: NewsCatalystTag;
}

export interface SectorBreadthStats {
  medianChangePct: number | null;
  advancersPct: number | null;
  peerCount: number;
}

export interface PriceDriverFactor {
  category: PriceDriverCategory;
  impact: PriceDriverImpact;
  title: string;
  detail: string;
  weight: number;
}

export interface PriceDriverInput {
  ticker: string;
  companyName: string;
  sectorLabel: string;
  currentPrice: number;
  openPrice: number | null;
  dailyChange: number | null;
  dailyChangePct: number | null;
  ihsgChangePct: number | null;
  sectorBreadth: SectorBreadthStats;
  relativeVolume: number | null;
  rsi14: number | null;
  ema20: number | null;
  ema50: number | null;
  sma200: number | null;
  high52w: number | null;
  low52w: number | null;
  technicalPhase: TechnicalPhase;
  valuation: ValuationSummary;
  quality: FundamentalQualitySummary;
  news: PriceDriverNewsInput[];
  lang: 'en' | 'id';
}

export interface PriceDriverAssessment {
  direction: PriceMovementDirection;
  scope: PriceDriverScope;
  headline: string;
  summary: string;
  factors: PriceDriverFactor[];
  news: ClassifiedNewsItem[];
}

function fmtSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function computeSectorBreadth(peerChanges: ReadonlyArray<number | null>): SectorBreadthStats {
  const valid = peerChanges
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return { medianChangePct: null, advancersPct: null, peerCount: 0 };
  }

  const mid = Math.floor(valid.length / 2);
  const median =
    valid.length % 2 === 1 ? valid[mid]! : (valid[mid - 1]! + valid[mid]!) / 2;
  const advancers = valid.filter((v) => v > 0).length;

  return {
    medianChangePct: Math.round(median * 100) / 100,
    advancersPct: Math.round((advancers / valid.length) * 100),
    peerCount: valid.length,
  };
}

export function classifyNewsCatalyst(title: string): NewsCatalystTag {
  const lower = title.toLowerCase();
  if (/(laba|rugi|kinerja|pendapatan|kuartal|earnings|profit|revenue|q[1-4]\b|fy\d{2})/.test(lower)) {
    return 'EARNINGS';
  }
  if (/(dividen|dividend|rups|buyback|rights issue|stock split|akuisisi|merger|ipo|ekspansi|capex)/.test(lower)) {
    return 'DIVIDEND_CORP_ACTION';
  }
  if (/(asing|foreign|net buy|net sell|target harga|rekomendasi|upgrade|downgrade|broker|analis|analyst)/.test(lower)) {
    return 'ANALYST_FLOW';
  }
  if (/(suspensi|suspend|uma\b|ojk|bei|sanksi|gugatan|pajak|regulasi|tarif|denda|investigasi)/.test(lower)) {
    return 'REGULATION_RISK';
  }
  if (/(ihsg|bi rate|suku bunga|rupiah|the fed|inflasi|komoditas|batu bara|nikel|emas|minyak|cpo|sektor|makro)/.test(lower)) {
    return 'SECTOR_MACRO';
  }
  return 'GENERAL';
}

function resolveDirection(dailyChangePct: number | null): PriceMovementDirection {
  if (dailyChangePct === null || Math.abs(dailyChangePct) <= 0.25) return 'FLAT';
  return dailyChangePct > 0 ? 'UP' : 'DOWN';
}

function resolveScope(
  direction: PriceMovementDirection,
  dailyChangePct: number | null,
  ihsgChangePct: number | null,
  sectorMedianChangePct: number | null,
): PriceDriverScope {
  if (direction === 'FLAT' || dailyChangePct === null) return 'CONSOLIDATING';

  const sameSign = (a: number, b: number) => (a > 0 && b > 0) || (a < 0 && b < 0);

  if (
    sectorMedianChangePct !== null &&
    sameSign(dailyChangePct, sectorMedianChangePct) &&
    Math.abs(sectorMedianChangePct) >= 0.7 &&
    Math.abs(dailyChangePct - sectorMedianChangePct) <= 1.5
  ) {
    if (
      ihsgChangePct !== null &&
      sameSign(dailyChangePct, ihsgChangePct) &&
      Math.abs(ihsgChangePct) >= 0.7 &&
      Math.abs(sectorMedianChangePct - ihsgChangePct) <= 0.8
    ) {
      return 'MARKET_WIDE';
    }
    return 'SECTOR_DRIVEN';
  }

  if (
    ihsgChangePct !== null &&
    sameSign(dailyChangePct, ihsgChangePct) &&
    Math.abs(ihsgChangePct) >= 0.8 &&
    Math.abs(dailyChangePct - ihsgChangePct) <= 1.2
  ) {
    return 'MARKET_WIDE';
  }

  return 'STOCK_SPECIFIC';
}

function buildHeadline(
  ticker: string,
  sectorLabel: string,
  direction: PriceMovementDirection,
  scope: PriceDriverScope,
  dailyChangePct: number | null,
  isId: boolean,
): string {
  if (direction === 'FLAT' || dailyChangePct === null) {
    return isId
      ? `${ticker} bergerak datar hari ini tanpa tekanan beli atau jual dominan.`
      : `${ticker} is trading flat today with balanced buying and selling pressure.`;
  }

  const moveWord = direction === 'UP' ? (isId ? 'menguat' : 'rises') : isId ? 'melemah' : 'falls';
  const pctStr = fmtSignedPct(dailyChangePct);

  if (scope === 'MARKET_WIDE') {
    return isId
      ? `${ticker} ${moveWord} ${pctStr}, dominan mengikuti arah pasar IHSG hari ini.`
      : `${ticker} ${moveWord} ${pctStr}, largely tracking broader IHSG market sentiment today.`;
  }
  if (scope === 'SECTOR_DRIVEN') {
    return isId
      ? `${ticker} ${moveWord} ${pctStr}, sejalan dengan pergerakan sektor ${sectorLabel}.`
      : `${ticker} ${moveWord} ${pctStr}, moving in tandem with the ${sectorLabel} sector.`;
  }
  return isId
    ? `${ticker} ${moveWord} ${pctStr} dengan pergerakan spesifik emiten yang menonjol dibanding pasar.`
    : `${ticker} ${moveWord} ${pctStr} on a stock-specific move diverging from the broader market.`;
}

/**
 * Deterministic, zero-hallucination Price Movement Attribution engine.
 * Synthesizes Market (IHSG), Sector Breadth, Intraday Action, Volume, Technicals,
 * Fundamental Valuation, and Classified News into clear drivers and a plain summary.
 */
export function analyzePriceDrivers(input: PriceDriverInput): PriceDriverAssessment {
  const {
    ticker,
    sectorLabel,
    currentPrice,
    openPrice,
    dailyChangePct,
    ihsgChangePct,
    sectorBreadth,
    relativeVolume,
    rsi14,
    ema20,
    sma200,
    high52w,
    low52w,
    valuation,
    quality,
    lang,
  } = input;

  const isId = lang === 'id';
  const direction = resolveDirection(dailyChangePct);
  const scope = resolveScope(
    direction,
    dailyChangePct,
    ihsgChangePct,
    sectorBreadth.medianChangePct,
  );
  const factors: PriceDriverFactor[] = [];

  // 1. Market (IHSG) context
  if (dailyChangePct !== null && ihsgChangePct !== null) {
    const spread = dailyChangePct - ihsgChangePct;
    const aligned = (dailyChangePct > 0 && ihsgChangePct > 0) || (dailyChangePct < 0 && ihsgChangePct < 0);
    if (aligned && Math.abs(ihsgChangePct) >= 0.6) {
      factors.push({
        category: 'MARKET',
        impact: ihsgChangePct > 0 ? 'POSITIVE' : 'NEGATIVE',
        title: isId ? 'Dorongan Sentimen IHSG' : 'Broad IHSG Tailwind / Drag',
        detail: isId
          ? `IHSG bergerak ${fmtSignedPct(ihsgChangePct)} hari ini, searah dengan ${ticker} (${fmtSignedPct(dailyChangePct)}).`
          : `IHSG is moving ${fmtSignedPct(ihsgChangePct)} today, aligned with ${ticker} (${fmtSignedPct(dailyChangePct)}).`,
        weight: 85,
      });
    } else if (Math.abs(spread) >= 1.5) {
      factors.push({
        category: 'MARKET',
        impact: spread > 0 ? 'POSITIVE' : 'NEGATIVE',
        title: isId
          ? spread > 0
            ? 'Mengungguli IHSG (Outperform)'
            : 'Tertinggal dari IHSG (Underperform)'
          : spread > 0
            ? 'Outperforming IHSG'
            : 'Lagging IHSG',
        detail: isId
          ? `${ticker} (${fmtSignedPct(dailyChangePct)}) berselisih ${fmtSignedPct(spread)} terhadap IHSG (${fmtSignedPct(ihsgChangePct)}), menandakan pendorong spesifik emiten.`
          : `${ticker} (${fmtSignedPct(dailyChangePct)}) diverges by ${fmtSignedPct(spread)} vs IHSG (${fmtSignedPct(ihsgChangePct)}), pointing to stock-specific drivers.`,
        weight: 82,
      });
    }
  }

  // 2. Sector peer breadth
  if (
    sectorBreadth.peerCount >= 3 &&
    sectorBreadth.medianChangePct !== null &&
    sectorBreadth.advancersPct !== null
  ) {
    const secMed = sectorBreadth.medianChangePct;
    if (Math.abs(secMed) >= 0.5) {
      factors.push({
        category: 'SECTOR',
        impact: secMed > 0 ? 'POSITIVE' : 'NEGATIVE',
        title: isId ? `Arus Sektor ${sectorLabel}` : `${sectorLabel} Sector Flow`,
        detail: isId
          ? `Median sektor ${sectorLabel} berada di ${fmtSignedPct(secMed)} (${sectorBreadth.advancersPct}% dari ${sectorBreadth.peerCount} saham menguat).`
          : `${sectorLabel} sector median is ${fmtSignedPct(secMed)} (${sectorBreadth.advancersPct}% of ${sectorBreadth.peerCount} peers advancing).`,
        weight: scope === 'SECTOR_DRIVEN' ? 92 : 76,
      });
    }
  }

  // 3. Volume conviction
  if (relativeVolume !== null) {
    if (relativeVolume >= 1.8) {
      const impact: PriceDriverImpact =
        direction === 'UP' ? 'POSITIVE' : direction === 'DOWN' ? 'NEGATIVE' : 'NEUTRAL';
      factors.push({
        category: 'VOLUME',
        impact,
        title: isId
          ? direction === 'DOWN'
            ? 'Lonjakan Volume Jual'
            : 'Lonjakan Volume Beli'
          : direction === 'DOWN'
            ? 'Heavy Selling Volume'
            : 'Strong Buying Volume',
        detail: isId
          ? `Volume transaksi melonjak ${relativeVolume.toFixed(2)}x dari rata-rata 10 hari, mengonfirmasi partisipasi pasar yang kuat.`
          : `Trading volume surged to ${relativeVolume.toFixed(2)}x its 10-day average, confirming strong market conviction.`,
        weight: 90,
      });
    } else if (relativeVolume < 0.65 && direction !== 'FLAT') {
      factors.push({
        category: 'VOLUME',
        impact: 'NEUTRAL',
        title: isId ? 'Volume Transaksi Tipis' : 'Low-Volume Move',
        detail: isId
          ? `Volume hanya ${relativeVolume.toFixed(2)}x rata-rata 10 hari, sehingga pergerakan harga belum didukung arus dana besar.`
          : `Volume is only ${relativeVolume.toFixed(2)}x its 10-day average, indicating limited institutional conviction.`,
        weight: 68,
      });
    }
  }

  // 4. Intraday open vs current pressure
  if (openPrice !== null && openPrice > 0 && currentPrice > 0) {
    const intradayPct = ((currentPrice - openPrice) / openPrice) * 100;
    if (Math.abs(intradayPct) >= 1.2) {
      factors.push({
        category: 'INTRADAY',
        impact: intradayPct > 0 ? 'POSITIVE' : 'NEGATIVE',
        title: isId
          ? intradayPct > 0
            ? 'Tekanan Beli Intraday Menguat'
            : 'Tekanan Jual / Profit-Taking Intraday'
          : intradayPct > 0
            ? 'Intraday Buying Continuation'
            : 'Intraday Selling / Profit-Taking',
        detail: isId
          ? `Harga bergerak ${fmtSignedPct(intradayPct)} sejak pembukaan sesi (Open Rp ${Math.round(openPrice).toLocaleString('en-US')}).`
          : `Price moved ${fmtSignedPct(intradayPct)} since market open (Rp ${Math.round(openPrice).toLocaleString('en-US')}).`,
        weight: 74,
      });
    }
  }

  // 5. Technical triggers (RSI / 52W extremes / EMA20 vs SMA200)
  if (rsi14 !== null && rsi14 >= 70) {
    factors.push({
      category: 'TECHNICAL',
      impact: direction === 'DOWN' ? 'NEGATIVE' : 'NEUTRAL',
      title: isId ? 'Area Jenuh Beli (RSI Overbought)' : 'Overbought RSI Territory',
      detail: isId
        ? `RSI(14) di ${rsi14.toFixed(1)} menandakan momentum tinggi namun rawan aksi ambil untung jangka pendek.`
        : `RSI(14) at ${rsi14.toFixed(1)} signals stretched momentum prone to short-term profit-taking.`,
      weight: 72,
    });
  } else if (rsi14 !== null && rsi14 <= 30) {
    factors.push({
      category: 'TECHNICAL',
      impact: direction === 'UP' ? 'POSITIVE' : 'NEGATIVE',
      title: isId ? 'Area Jenuh Jual (RSI Oversold)' : 'Oversold RSI Zone',
      detail: isId
        ? `RSI(14) di ${rsi14.toFixed(1)} mencerminkan tekanan jual ekstrem yang kerap memicu technical rebound.`
        : `RSI(14) at ${rsi14.toFixed(1)} reflects stretched selling that can trigger technical bounce buyers.`,
      weight: 72,
    });
  }

  if (high52w !== null && high52w > 0 && currentPrice >= high52w * 0.97) {
    factors.push({
      category: 'TECHNICAL',
      impact: 'POSITIVE',
      title: isId ? 'Dekat Puncak 52 Minggu' : 'Near 52-Week High',
      detail: isId
        ? `Harga menguji area puncak tahunan (52W High Rp ${Math.round(high52w).toLocaleString('en-US')}), menarik perhatian trader momentum.`
        : `Price is testing its 52-week high (Rp ${Math.round(high52w).toLocaleString('en-US')}), attracting breakout interest.`,
      weight: 70,
    });
  } else if (low52w !== null && low52w > 0 && currentPrice <= low52w * 1.04) {
    factors.push({
      category: 'TECHNICAL',
      impact: 'NEGATIVE',
      title: isId ? 'Dekat Dasar 52 Minggu' : 'Near 52-Week Low',
      detail: isId
        ? `Harga mendekati titik terendah tahunan (52W Low Rp ${Math.round(low52w).toLocaleString('en-US')}), memperberat sentimen jangka pendek.`
        : `Price is hovering near its 52-week low (Rp ${Math.round(low52w).toLocaleString('en-US')}), weighing on sentiment.`,
      weight: 70,
    });
  } else if (ema20 !== null && sma200 !== null) {
    const aboveBoth = currentPrice > ema20 && currentPrice > sma200;
    const belowBoth = currentPrice < ema20 && currentPrice < sma200;
    if (aboveBoth) {
      factors.push({
        category: 'TECHNICAL',
        impact: 'POSITIVE',
        title: isId ? 'Di Atas Tren EMA20 & SMA200' : 'Above EMA20 & SMA200 Trend',
        detail: isId
          ? `Struktur harga bertahan di atas garis tren pendek dan panjang, menjaga minat beli.`
          : `Price holds above both short-term and long-term trend averages, supporting demand.`,
        weight: 60,
      });
    } else if (belowBoth) {
      factors.push({
        category: 'TECHNICAL',
        impact: 'NEGATIVE',
        title: isId ? 'Di Bawah Tren EMA20 & SMA200' : 'Below EMA20 & SMA200 Trend',
        detail: isId
          ? `Harga masih tertahan di bawah rata-rata tren pendek dan panjang sehingga rentan tekanan jual.`
          : `Price remains below both short-term and long-term trend lines, keeping supply overhead.`,
        weight: 60,
      });
    }
  }

  // 6. Fundamental / Valuation backdrop
  if (valuation.valueTrapShield.riskLevel === 'HIGH_RISK') {
    factors.push({
      category: 'FUNDAMENTAL',
      impact: 'NEGATIVE',
      title: isId ? 'Tekanan Fundamental / Value Trap' : 'Fundamental Strain / Value Trap Flag',
      detail: isId
        ? `Value Trap Shield menandai risiko tinggi (FQS ${quality.score ?? '-'}/100) yang membebani kepercayaan investor.`
        : `Value Trap Shield flags high risk (FQS ${quality.score ?? '-'}/100), weighing on investor confidence.`,
      weight: 66,
    });
  } else if (valuation.mosPct !== null && valuation.mosPct >= 20 && (quality.score ?? 0) >= 70) {
    factors.push({
      category: 'FUNDAMENTAL',
      impact: 'POSITIVE',
      title: isId ? 'Dukungan Valuasi Terdiskon' : 'Discounted Valuation Support',
      detail: isId
        ? `Fundamental kuat (Grade ${quality.grade}) dengan diskon ${fmtSignedPct(valuation.mosPct)} dari nilai wajar menjadi bantalan minat beli.`
        : `Solid fundamentals (Grade ${quality.grade}) at a ${fmtSignedPct(valuation.mosPct)} fair-value discount provide valuation support.`,
      weight: 58,
    });
  }

  // 7. Classify news & highlight top catalyst if available
  const classifiedNews: ClassifiedNewsItem[] = input.news.slice(0, 5).map((item) => ({
    ...item,
    catalyst: classifyNewsCatalyst(item.title),
  }));

  if (classifiedNews.length > 0) {
    const topNews = classifiedNews[0]!;
    factors.push({
      category: 'NEWS',
      impact: 'NEUTRAL',
      title: isId ? 'Berita & Katalis Terbaru' : 'Recent News Catalyst',
      detail: isId
        ? `Terdapat ${classifiedNews.length} berita terbaru terkait ${ticker}, termasuk: "${topNews.title}".`
        : `${classifiedNews.length} recent headline(s) mention ${ticker}, including: "${topNews.title}".`,
      weight: 80,
    });
  }

  const sortedFactors = factors.sort((a, b) => b.weight - a.weight).slice(0, 4);

  const headline = buildHeadline(ticker, sectorLabel, direction, scope, dailyChangePct, isId);

  const summarySentences: string[] = [headline];
  for (const factor of sortedFactors.slice(0, 2)) {
    summarySentences.push(factor.detail);
  }
  if (sortedFactors.length === 0) {
    summarySentences.push(
      isId
        ? `Belum ada anomali volume, sektor, atau berita besar yang menonjol pada sesi ini.`
        : `No major volume spike, sector divergence, or breaking catalyst stands out in this session.`,
    );
  }

  return {
    direction,
    scope,
    headline,
    summary: summarySentences.join(' '),
    factors: sortedFactors,
    news: classifiedNews,
  };
}
