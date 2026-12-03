import type { IdxSector } from '../domain';

export interface TechnicalDto {
  volume: number | null;
  relativeVolume: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  ema20: number | null;
  ema50: number | null;
  sma200: number | null;
  atr14: number | null;
  adx14: number | null;
  high52w: number | null;
  low52w: number | null;
  pivotS1: number | null;
  pivotR1: number | null;
  tvTechRating: number | null;
}

export interface PerformanceDto {
  perf1wPct: number | null;
  perf1mPct: number | null;
  perf3mPct: number | null;
  perf6mPct: number | null;
  perfYtdPct: number | null;
  perf1yPct: number | null;
}

export interface IhsgBenchmarkDto {
  close: number | null;
  dailyChangePct: number | null;
  perf1wPct: number | null;
  perf1mPct: number | null;
  perf3mPct: number | null;
  perf6mPct: number | null;
  perfYtdPct: number | null;
  perf1yPct: number | null;
  syncedAt: string;
}

export interface IdxMarketQuoteDto {
  ticker: string;
  companyName: string;
  sector: IdxSector;
  currentPrice: number;
  openPrice?: number | null;
  dailyChange?: number | null;
  dailyChangePct?: number | null;
  periodLabel: string;
  fundamentals: {
    eps: number | null;
    bvps: number | null;
    dps: number | null;
    roePct: number | null;
    der: number | null;
    epsGrowthPct: number | null;
    targetPer: number;
    targetPbv: number;
    marketCapIdr?: number | null;
    adtvIdr?: number | null;
    roaPct?: number | null;
    roicPct?: number | null;
    operatingMarginPct?: number | null;
    netMarginPct?: number | null;
    revenueGrowthPct?: number | null;
    netIncomeGrowthPct?: number | null;
    currentRatio?: number | null;
    netDebtToEbitda?: number | null;
    equityToAssetsPct?: number | null;
    wholesaleDer?: number | null;
    cfoToNetIncome?: number | null;
    fcfMarginPct?: number | null;
    fcfYieldPct?: number | null;
    cfoPositive?: boolean | null;
    fcfPositive?: boolean | null;
    piotroskiFScore?: number | null;
    altmanZScore?: number | null;
  };
  technical?: TechnicalDto;
  performance?: PerformanceDto;
  source: 'tradingview' | 'idx_catalog';
  fetchedAt: string;
}
