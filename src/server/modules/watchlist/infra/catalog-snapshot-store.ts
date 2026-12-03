import type { CatalogSummaryDto, IhsgBenchmarkDto, MarketStockDto } from '@/shared/contracts';
import type { IdxStockRecord } from '../domain/watchlist.types';
import { mapIdxStockToMarketDto } from '../application/watchlist-catalog-use-cases';
import {
  extractQualityColumnsFromInput,
  extractTechnicalPerformanceColumnsFromInput,
  toBps,
  toX100,
} from '../application/watchlist-use-cases';

export const CATALOG_SNAPSHOT_KV_KEY = 'catalog:v5:latest';
export const CATALOG_SNAPSHOT_KV_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days (survives weekends & long IDX holidays)
const ISOLATE_SNAPSHOT_TTL_MS = 30_000; // 30s hot in-isolate cache

export function marketStockDtoToIdxStockRecord(
  item: MarketStockDto,
  syncedAtMs: number,
): IdxStockRecord {
  const f = item.fundamentals;
  return {
    ticker: item.ticker,
    companyName: item.companyName,
    sector: item.sector,
    currentPrice: item.currentPrice,
    openPrice: item.openPrice,
    dailyChange: item.dailyChange,
    dailyChangeBps: toBps(item.dailyChangePct),
    periodLabel: f.periodLabel,
    eps: f.eps,
    bvps: f.bvps,
    dps: f.dps,
    roeBps: toBps(f.roePct),
    derX100: toX100(f.der),
    epsGrowthBps: toBps(f.epsGrowthPct),
    targetPerX100: toX100(f.targetPer),
    targetPbvX100: toX100(f.targetPbv),
    ...extractQualityColumnsFromInput(f),
    ...extractTechnicalPerformanceColumnsFromInput(item.technical, item.performance),
    source: 'idx_snapshot',
    syncedAt: syncedAtMs,
  };
}

export interface CatalogSnapshotPayload {
  version: 1;
  syncedAtMs: number;
  syncedAt: string;
  etag: string;
  summary: CatalogSummaryDto;
  benchmark?: IhsgBenchmarkDto | null;
  items: MarketStockDto[];
}

export function buildCatalogSnapshot(
  stocks: IdxStockRecord[],
  syncedAtMs: number,
  benchmark: IhsgBenchmarkDto | null = null,
): CatalogSnapshotPayload {
  const items: MarketStockDto[] = stocks.map((stock) =>
    mapIdxStockToMarketDto(stock, [], syncedAtMs),
  );

  const summary: CatalogSummaryDto = {
    totalStocks: items.length,
    undervalued: 0,
    fairlyValued: 0,
    overvalued: 0,
    insufficientData: 0,
    qualityScored: 0,
    eliteQuality: 0,
    strongQuality: 0,
    primeOpportunities: 0,
    strongBullish: 0,
    constructive: 0,
    neutralSignal: 0,
    cautionSignal: 0,
    lastSyncedAt: syncedAtMs > 0 ? new Date(syncedAtMs).toISOString() : null,
  };

  for (const item of items) {
    if (item.valuation.valuationStatus === 'UNDERVALUED') summary.undervalued += 1;
    else if (item.valuation.valuationStatus === 'FAIRLY_VALUED') summary.fairlyValued += 1;
    else if (item.valuation.valuationStatus === 'OVERVALUED') summary.overvalued += 1;
    else summary.insufficientData += 1;

    if (item.quality.score !== null) {
      summary.qualityScored += 1;
      if (item.quality.grade === 'S') summary.eliteQuality += 1;
      else if (item.quality.grade === 'A') summary.strongQuality += 1;
    }
    if (item.quality.qarpQuadrant === 'PRIME_OPPORTUNITY') {
      summary.primeOpportunities += 1;
    }
    if (item.signal.regime === 'STRONG_BULLISH') summary.strongBullish += 1;
    else if (item.signal.regime === 'CONSTRUCTIVE') summary.constructive += 1;
    else if (item.signal.regime === 'NEUTRAL') summary.neutralSignal += 1;
    else if (item.signal.regime === 'CAUTION') summary.cautionSignal += 1;
  }

  return {
    version: 1,
    syncedAtMs,
    syncedAt: new Date(syncedAtMs).toISOString(),
    etag: `W/"cat-${syncedAtMs}-${items.length}"`,
    summary,
    benchmark,
    items,
  };
}

/**
 * Tiered, stampede-safe catalog snapshot store:
 *   1. Hot in-isolate cache (30s) + single-flight promise coalescing
 *   2. Optional Cloudflare KV namespace (STOCK_MATE_KV) for edge-global 0-D1 reads
 *   3. D1 fallback when KV is unbound or cold
 *
 * Scoped per createApp() instance so isolated tests never leak state across runs.
 */
export class CatalogSnapshotStore {
  private hotSnapshot: {
    payload: CatalogSnapshotPayload;
    expiresAtMs: number;
    recordMap?: Map<string, IdxStockRecord>;
  } | null = null;
  private inFlightLoad: Promise<CatalogSnapshotPayload | null> | null = null;

  private getOrBuildRecordMap(): Map<string, IdxStockRecord> | null {
    if (!this.hotSnapshot) return null;
    if (!this.hotSnapshot.recordMap) {
      const map = new Map<string, IdxStockRecord>();
      const { items, syncedAtMs } = this.hotSnapshot.payload;
      for (const item of items) {
        map.set(item.ticker, marketStockDtoToIdxStockRecord(item, syncedAtMs));
      }
      this.hotSnapshot.recordMap = map;
    }
    return this.hotSnapshot.recordMap;
  }

  /**
   * Returns a ticker -> IdxStockRecord map backed by hot isolate memory or Cloudflare KV.
   * Never triggers a D1 full-table read; returns null when KV is unbound/cold so callers
   * can fall back to targeted primary-key lookups in D1.
   */
  async getCachedRecordMap(kv?: KVNamespace): Promise<Map<string, IdxStockRecord> | null> {
    const now = Date.now();
    if (this.hotSnapshot && this.hotSnapshot.expiresAtMs > now) {
      return this.getOrBuildRecordMap();
    }

    if (!kv) return null;

    try {
      const fromKv = await kv.get<CatalogSnapshotPayload>(CATALOG_SNAPSHOT_KV_KEY, 'json');
      if (fromKv && fromKv.version === 1 && Array.isArray(fromKv.items)) {
        this.hotSnapshot = {
          payload: fromKv,
          expiresAtMs: Date.now() + ISOLATE_SNAPSHOT_TTL_MS,
        };
        return this.getOrBuildRecordMap();
      }
    } catch {
      // Graceful fallback to D1 when KV read fails
    }

    return null;
  }

  async getSnapshot(options: {
    kv?: KVNamespace;
    loadFromD1: () => Promise<{ stocks: IdxStockRecord[]; latestSyncedAt: number | null }>;
  }): Promise<{ snapshot: CatalogSnapshotPayload | null; cacheStatus: 'HOT' | 'KV' | 'D1' | 'EMPTY' }> {
    const now = Date.now();
    if (this.hotSnapshot && this.hotSnapshot.expiresAtMs > now) {
      return { snapshot: this.hotSnapshot.payload, cacheStatus: 'HOT' };
    }

    if (this.inFlightLoad) {
      const coalesced = await this.inFlightLoad;
      return { snapshot: coalesced, cacheStatus: coalesced ? 'HOT' : 'EMPTY' };
    }

    let resolvedSource: 'KV' | 'D1' | 'EMPTY' = 'EMPTY';
    const loadPromise = (async (): Promise<CatalogSnapshotPayload | null> => {
      if (options.kv) {
        try {
          const fromKv = await options.kv.get<CatalogSnapshotPayload>(
            CATALOG_SNAPSHOT_KV_KEY,
            'json',
          );
          if (fromKv && fromKv.version === 1 && Array.isArray(fromKv.items)) {
            this.hotSnapshot = {
              payload: fromKv,
              expiresAtMs: Date.now() + ISOLATE_SNAPSHOT_TTL_MS,
            };
            resolvedSource = 'KV';
            return fromKv;
          }
        } catch {
          // Graceful fallback to D1 when KV read fails
        }
      }

      const { stocks, latestSyncedAt } = await options.loadFromD1();
      if (stocks.length === 0) {
        return null;
      }

      const syncedAtMs = latestSyncedAt ?? Date.now();
      const built = buildCatalogSnapshot(stocks, syncedAtMs);
      this.hotSnapshot = {
        payload: built,
        expiresAtMs: Date.now() + ISOLATE_SNAPSHOT_TTL_MS,
      };
      resolvedSource = 'D1';

      if (options.kv) {
        try {
          await options.kv.put(CATALOG_SNAPSHOT_KV_KEY, JSON.stringify(built), {
            expirationTtl: CATALOG_SNAPSHOT_KV_TTL_SECONDS,
          });
        } catch {
          // Non-fatal: snapshot is already served from D1 & hot cache
        }
      }

      return built;
    })();

    this.inFlightLoad = loadPromise;
    try {
      const snapshot = await loadPromise;
      return { snapshot, cacheStatus: resolvedSource };
    } finally {
      this.inFlightLoad = null;
    }
  }

  async publishSnapshot(
    stocks: IdxStockRecord[],
    syncedAtMs: number,
    kv?: KVNamespace,
    benchmark: IhsgBenchmarkDto | null = null,
  ): Promise<CatalogSnapshotPayload> {
    const built = buildCatalogSnapshot(stocks, syncedAtMs, benchmark);
    this.hotSnapshot = {
      payload: built,
      expiresAtMs: Date.now() + ISOLATE_SNAPSHOT_TTL_MS,
    };

    if (kv) {
      try {
        await kv.put(CATALOG_SNAPSHOT_KV_KEY, JSON.stringify(built), {
          expirationTtl: CATALOG_SNAPSHOT_KV_TTL_SECONDS,
        });
      } catch {
        // Non-fatal: D1 remains source of truth
      }
    }

    return built;
  }

  invalidateLocal(): void {
    this.hotSnapshot = null;
  }
}
