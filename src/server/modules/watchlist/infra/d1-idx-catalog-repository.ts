import { eq, inArray, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { IdxSector } from '@/shared/domain';
import * as schema from '@/server/shared/db/schema';
import type { IdxCatalogRepository, IdxStockRecord } from '../domain/watchlist.types';

const BATCH_CHUNK_SIZE = 100;
const MIN_PRUNE_CATALOG_SIZE = 200;

export function hasIdxStockDataChanged(existing: IdxStockRecord, incoming: IdxStockRecord): boolean {
  return (
    existing.companyName !== incoming.companyName ||
    existing.sector !== incoming.sector ||
    existing.currentPrice !== incoming.currentPrice ||
    existing.openPrice !== incoming.openPrice ||
    existing.dailyChange !== incoming.dailyChange ||
    existing.dailyChangeBps !== incoming.dailyChangeBps ||
    existing.periodLabel !== incoming.periodLabel ||
    existing.eps !== incoming.eps ||
    existing.bvps !== incoming.bvps ||
    existing.dps !== incoming.dps ||
    existing.roeBps !== incoming.roeBps ||
    existing.derX100 !== incoming.derX100 ||
    existing.epsGrowthBps !== incoming.epsGrowthBps ||
    existing.targetPerX100 !== incoming.targetPerX100 ||
    existing.targetPbvX100 !== incoming.targetPbvX100 ||
    existing.marketCapIdr !== incoming.marketCapIdr ||
    existing.adtvIdr !== incoming.adtvIdr ||
    existing.roaBps !== incoming.roaBps ||
    existing.roicBps !== incoming.roicBps ||
    existing.operatingMarginBps !== incoming.operatingMarginBps ||
    existing.netMarginBps !== incoming.netMarginBps ||
    existing.revenueGrowthBps !== incoming.revenueGrowthBps ||
    existing.netIncomeGrowthBps !== incoming.netIncomeGrowthBps ||
    existing.currentRatioX100 !== incoming.currentRatioX100 ||
    existing.netDebtToEbitdaX100 !== incoming.netDebtToEbitdaX100 ||
    existing.equityToAssetsBps !== incoming.equityToAssetsBps ||
    existing.wholesaleDerX100 !== incoming.wholesaleDerX100 ||
    existing.cfoToNiX100 !== incoming.cfoToNiX100 ||
    existing.fcfMarginBps !== incoming.fcfMarginBps ||
    existing.fcfYieldBps !== incoming.fcfYieldBps ||
    existing.cfoPositive !== incoming.cfoPositive ||
    existing.fcfPositive !== incoming.fcfPositive ||
    existing.piotroskiFScore !== incoming.piotroskiFScore ||
    existing.altmanZX100 !== incoming.altmanZX100 ||
    existing.volume !== incoming.volume ||
    existing.relativeVolumeX100 !== incoming.relativeVolumeX100 ||
    existing.rsi14X100 !== incoming.rsi14X100 ||
    existing.macdX100 !== incoming.macdX100 ||
    existing.macdSignalX100 !== incoming.macdSignalX100 ||
    existing.ema20 !== incoming.ema20 ||
    existing.ema50 !== incoming.ema50 ||
    existing.sma200 !== incoming.sma200 ||
    existing.atr14 !== incoming.atr14 ||
    existing.adx14X100 !== incoming.adx14X100 ||
    existing.high52w !== incoming.high52w ||
    existing.low52w !== incoming.low52w ||
    existing.pivotS1 !== incoming.pivotS1 ||
    existing.pivotR1 !== incoming.pivotR1 ||
    existing.tvTechRatingX100 !== incoming.tvTechRatingX100 ||
    existing.perf1wBps !== incoming.perf1wBps ||
    existing.perf1mBps !== incoming.perf1mBps ||
    existing.perf3mBps !== incoming.perf3mBps ||
    existing.perf6mBps !== incoming.perf6mBps ||
    existing.perfYtdBps !== incoming.perfYtdBps ||
    existing.perf1yBps !== incoming.perf1yBps ||
    existing.source !== incoming.source
  );
}

function mapRow(row: typeof schema.idxStocks.$inferSelect): IdxStockRecord {
  return {
    ticker: row.ticker,
    companyName: row.companyName,
    sector: row.sector as IdxSector,
    currentPrice: row.currentPrice,
    openPrice: row.openPrice,
    dailyChange: row.dailyChange,
    dailyChangeBps: row.dailyChangeBps,
    periodLabel: row.periodLabel,
    eps: row.eps,
    bvps: row.bvps,
    dps: row.dps,
    roeBps: row.roeBps,
    derX100: row.derX100,
    epsGrowthBps: row.epsGrowthBps,
    targetPerX100: row.targetPerX100,
    targetPbvX100: row.targetPbvX100,
    marketCapIdr: row.marketCapIdr,
    adtvIdr: row.adtvIdr,
    roaBps: row.roaBps,
    roicBps: row.roicBps,
    operatingMarginBps: row.operatingMarginBps,
    netMarginBps: row.netMarginBps,
    revenueGrowthBps: row.revenueGrowthBps,
    netIncomeGrowthBps: row.netIncomeGrowthBps,
    currentRatioX100: row.currentRatioX100,
    netDebtToEbitdaX100: row.netDebtToEbitdaX100,
    equityToAssetsBps: row.equityToAssetsBps,
    wholesaleDerX100: row.wholesaleDerX100,
    cfoToNiX100: row.cfoToNiX100,
    fcfMarginBps: row.fcfMarginBps,
    fcfYieldBps: row.fcfYieldBps,
    cfoPositive: row.cfoPositive,
    fcfPositive: row.fcfPositive,
    piotroskiFScore: row.piotroskiFScore,
    altmanZX100: row.altmanZX100,
    volume: row.volume,
    relativeVolumeX100: row.relativeVolumeX100,
    rsi14X100: row.rsi14X100,
    macdX100: row.macdX100,
    macdSignalX100: row.macdSignalX100,
    ema20: row.ema20,
    ema50: row.ema50,
    sma200: row.sma200,
    atr14: row.atr14,
    adx14X100: row.adx14X100,
    high52w: row.high52w,
    low52w: row.low52w,
    pivotS1: row.pivotS1,
    pivotR1: row.pivotR1,
    tvTechRatingX100: row.tvTechRatingX100,
    perf1wBps: row.perf1wBps,
    perf1mBps: row.perf1mBps,
    perf3mBps: row.perf3mBps,
    perf6mBps: row.perf6mBps,
    perfYtdBps: row.perfYtdBps,
    perf1yBps: row.perf1yBps,
    source: row.source,
    syncedAt: row.syncedAt,
  };
}

function buildUpsertSet(stock: IdxStockRecord) {
  return {
    companyName: stock.companyName,
    sector: stock.sector,
    currentPrice: stock.currentPrice,
    openPrice: stock.openPrice,
    dailyChange: stock.dailyChange,
    dailyChangeBps: stock.dailyChangeBps,
    periodLabel: stock.periodLabel,
    eps: stock.eps,
    bvps: stock.bvps,
    dps: stock.dps,
    roeBps: stock.roeBps,
    derX100: stock.derX100,
    epsGrowthBps: stock.epsGrowthBps,
    targetPerX100: stock.targetPerX100,
    targetPbvX100: stock.targetPbvX100,
    marketCapIdr: stock.marketCapIdr,
    adtvIdr: stock.adtvIdr,
    roaBps: stock.roaBps,
    roicBps: stock.roicBps,
    operatingMarginBps: stock.operatingMarginBps,
    netMarginBps: stock.netMarginBps,
    revenueGrowthBps: stock.revenueGrowthBps,
    netIncomeGrowthBps: stock.netIncomeGrowthBps,
    currentRatioX100: stock.currentRatioX100,
    netDebtToEbitdaX100: stock.netDebtToEbitdaX100,
    equityToAssetsBps: stock.equityToAssetsBps,
    wholesaleDerX100: stock.wholesaleDerX100,
    cfoToNiX100: stock.cfoToNiX100,
    fcfMarginBps: stock.fcfMarginBps,
    fcfYieldBps: stock.fcfYieldBps,
    cfoPositive: stock.cfoPositive,
    fcfPositive: stock.fcfPositive,
    piotroskiFScore: stock.piotroskiFScore,
    altmanZX100: stock.altmanZX100,
    volume: stock.volume,
    relativeVolumeX100: stock.relativeVolumeX100,
    rsi14X100: stock.rsi14X100,
    macdX100: stock.macdX100,
    macdSignalX100: stock.macdSignalX100,
    ema20: stock.ema20,
    ema50: stock.ema50,
    sma200: stock.sma200,
    atr14: stock.atr14,
    adx14X100: stock.adx14X100,
    high52w: stock.high52w,
    low52w: stock.low52w,
    pivotS1: stock.pivotS1,
    pivotR1: stock.pivotR1,
    tvTechRatingX100: stock.tvTechRatingX100,
    perf1wBps: stock.perf1wBps,
    perf1mBps: stock.perf1mBps,
    perf3mBps: stock.perf3mBps,
    perf6mBps: stock.perf6mBps,
    perfYtdBps: stock.perfYtdBps,
    perf1yBps: stock.perf1yBps,
    source: stock.source,
    syncedAt: stock.syncedAt,
  };
}

export class D1IdxCatalogRepository implements IdxCatalogRepository {
  constructor(private readonly db: DrizzleD1Database<typeof schema>) {}

  async listAll(): Promise<IdxStockRecord[]> {
    const rows = await this.db.select().from(schema.idxStocks);
    return rows.map(mapRow);
  }

  async findByTicker(ticker: string): Promise<IdxStockRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.idxStocks)
      .where(eq(schema.idxStocks.ticker, ticker))
      .limit(1);
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async findByTickers(tickers: string[]): Promise<IdxStockRecord[]> {
    if (tickers.length === 0) return [];
    const results: IdxStockRecord[] = [];
    for (let i = 0; i < tickers.length; i += BATCH_CHUNK_SIZE) {
      const slice = tickers.slice(i, i + BATCH_CHUNK_SIZE);
      const rows = await this.db
        .select()
        .from(schema.idxStocks)
        .where(inArray(schema.idxStocks.ticker, slice));
      for (const row of rows) {
        results.push(mapRow(row));
      }
    }
    return results;
  }

  async getLatestSyncedAt(): Promise<number | null> {
    const rows = await this.db
      .select({ maxSyncedAt: sql<number | null>`max(${schema.idxStocks.syncedAt})` })
      .from(schema.idxStocks);
    return rows[0]?.maxSyncedAt ?? null;
  }

  async upsertOne(stock: IdxStockRecord): Promise<void> {
    await this.db
      .insert(schema.idxStocks)
      .values(stock)
      .onConflictDoUpdate({
        target: schema.idxStocks.ticker,
        set: buildUpsertSet(stock),
      });
  }

  async upsertMany(stocks: IdxStockRecord[], pruneBeforeMs?: number): Promise<void> {
    if (stocks.length === 0) return;

    // Delta-only write optimization: read existing catalog once (~900 rows read is negligible vs
    // D1's 5M/day read quota) and ONLY write stocks that are new or whose market/fundamental data
    // actually changed — avoiding wasted D1 row writes on unchanged tickers.
    const existingRows = await this.listAll();
    const existingByTicker = new Map(existingRows.map((row) => [row.ticker, row]));
    const changedStocks = stocks.filter((stock) => {
      const prev = existingByTicker.get(stock.ticker);
      return !prev || hasIdxStockDataChanged(prev, stock);
    });

    for (let i = 0; i < changedStocks.length; i += BATCH_CHUNK_SIZE) {
      const chunk = changedStocks.slice(i, i + BATCH_CHUNK_SIZE);
      const statements = chunk.map((stock) =>
        this.db
          .insert(schema.idxStocks)
          .values(stock)
          .onConflictDoUpdate({
            target: schema.idxStocks.ticker,
            set: buildUpsertSet(stock),
          }),
      );
      await this.db.batch(statements as [typeof statements[0], ...typeof statements]);
    }

    if (pruneBeforeMs !== undefined) {
      const existingCount = existingRows.length;
      // Anti-wipe guard: never prune a populated IDX catalog if upstream returns a suspiciously small/partial batch
      const isSuspiciousPartialSync =
        existingCount >= MIN_PRUNE_CATALOG_SIZE &&
        stocks.length < Math.max(MIN_PRUNE_CATALOG_SIZE, Math.floor(existingCount * 0.5));
      if (!isSuspiciousPartialSync) {
        const incomingTickers = new Set(stocks.map((s) => s.ticker));
        const staleTickers = existingRows
          .filter((row) => !incomingTickers.has(row.ticker))
          .map((row) => row.ticker);
        for (let i = 0; i < staleTickers.length; i += BATCH_CHUNK_SIZE) {
          const slice = staleTickers.slice(i, i + BATCH_CHUNK_SIZE);
          await this.db.delete(schema.idxStocks).where(inArray(schema.idxStocks.ticker, slice));
        }
      }
    }
  }
}
