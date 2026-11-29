import type { IdxCatalogRepository, IdxStockRecord } from '../domain/watchlist.types';
import type { CatalogSnapshotStore } from './catalog-snapshot-store';

/**
 * Snapshot-first Decorator over D1IdxCatalogRepository:
 * - Serves findByTicker() / findByTickers() from the hot isolate / Cloudflare KV catalog
 *   snapshot whenever available (0 D1 reads + fresh 5-minute intraday prices).
 * - Falls back transparently to D1 primary-key lookups for any ticker absent from the
 *   snapshot or when KV is unbound/cold.
 * - Delegates all writes and full-catalog cold loads directly to D1.
 */
export class CachedIdxCatalogRepository implements IdxCatalogRepository {
  constructor(
    private readonly d1Repo: IdxCatalogRepository,
    private readonly snapshotStore: CatalogSnapshotStore,
    private readonly kv?: KVNamespace,
  ) {}

  listAll(): Promise<IdxStockRecord[]> {
    return this.d1Repo.listAll();
  }

  getLatestSyncedAt(): Promise<number | null> {
    return this.d1Repo.getLatestSyncedAt();
  }

  upsertMany(stocks: IdxStockRecord[], pruneBeforeMs?: number): Promise<void> {
    return this.d1Repo.upsertMany(stocks, pruneBeforeMs);
  }

  upsertOne(stock: IdxStockRecord): Promise<void> {
    return this.d1Repo.upsertOne(stock);
  }

  async findByTicker(ticker: string): Promise<IdxStockRecord | null> {
    const recordMap = await this.snapshotStore.getCachedRecordMap(this.kv);
    const cached = recordMap?.get(ticker);
    if (cached) return cached;
    return this.d1Repo.findByTicker(ticker);
  }

  async findByTickers(tickers: string[]): Promise<IdxStockRecord[]> {
    if (tickers.length === 0) return [];
    const recordMap = await this.snapshotStore.getCachedRecordMap(this.kv);
    if (!recordMap) {
      return this.d1Repo.findByTickers(tickers);
    }

    const found: IdxStockRecord[] = [];
    const missing: string[] = [];
    const seen = new Set<string>();

    for (const ticker of tickers) {
      if (seen.has(ticker)) continue;
      seen.add(ticker);
      const cached = recordMap.get(ticker);
      if (cached) {
        found.push(cached);
      } else {
        missing.push(ticker);
      }
    }

    if (missing.length > 0) {
      const fromD1 = await this.d1Repo.findByTickers(missing);
      found.push(...fromD1);
    }

    return found;
  }
}
