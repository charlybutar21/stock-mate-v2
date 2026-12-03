import { drizzle } from 'drizzle-orm/d1';
import { describe, expect, it } from 'vitest';
import { isIdxMarketActiveWindow } from '@/shared/domain';
import * as schema from '@/server/shared/db/schema';
import { CircuitBreaker } from '@/server/shared/resilience/circuit-breaker';
import { computeBankJustifiedPbv } from '@/server/modules/market-data/domain/market-data.types';
import { WebCryptoHasher } from '@/server/modules/auth/infra/web-crypto-hasher';
import {
  CATALOG_SNAPSHOT_KV_KEY,
  CATALOG_SNAPSHOT_KV_TTL_SECONDS,
  CatalogSnapshotStore,
} from '@/server/modules/watchlist/infra/catalog-snapshot-store';
import { CachedIdxCatalogRepository } from '@/server/modules/watchlist/infra/cached-idx-catalog-repository';
import { D1IdxCatalogRepository } from '@/server/modules/watchlist/infra/d1-idx-catalog-repository';
import { D1WatchlistRepository } from '@/server/modules/watchlist/infra/d1-watchlist-repository';
import {
  CATALOG_AUTO_SYNC_TTL_MS,
  SyncIdxCatalogUseCase,
} from '@/server/modules/watchlist/application/watchlist-catalog-use-cases';
import type { IdxStockRecord } from '@/server/modules/watchlist/domain/watchlist.types';
import {
  CRON_EOD_D1_PERSIST,
  CRON_INTRADAY_KV,
  createApp,
  shouldPersistScheduledCronToD1,
  shouldRunScheduledCron,
} from '@/server/index';
import { mapRecordToDto } from '@/server/modules/watchlist/application/watchlist-use-cases';
import { createTestD1 } from './d1-test-helper';

function createMockKv() {
  const store = new Map<string, { value: string; ttl?: number }>();
  const kv = {
    async get(key: string, type?: 'text' | 'json') {
      const entry = store.get(key);
      if (!entry) return null;
      return type === 'json' ? JSON.parse(entry.value) : entry.value;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }) {
      store.set(key, { value, ttl: options?.expirationTtl });
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
  return { kv, store };
}

function makeStockRecord(ticker: string, syncedAt: number): IdxStockRecord {
  return {
    ticker,
    companyName: `PT ${ticker} Tbk`,
    sector: 'INDUSTRIALS',
    currentPrice: 1000,
    openPrice: 1000,
    dailyChange: 0,
    dailyChangeBps: 0,
    periodLabel: 'TTM',
    eps: 100,
    bvps: 1000,
    dps: 20,
    roeBps: 1200,
    derX100: 50,
    epsGrowthBps: 1000,
    targetPerX100: 1200,
    targetPbvX100: 180,
    marketCapIdr: 1_000_000_000_000,
    adtvIdr: 5_000_000_000,
    roaBps: 800,
    roicBps: 1200,
    operatingMarginBps: 1500,
    netMarginBps: 1000,
    revenueGrowthBps: 1000,
    netIncomeGrowthBps: 1000,
    currentRatioX100: 180,
    netDebtToEbitdaX100: 50,
    equityToAssetsBps: 5000,
    wholesaleDerX100: null,
    cfoToNiX100: 110,
    fcfMarginBps: 800,
    fcfYieldBps: 500,
    cfoPositive: 1,
    fcfPositive: 1,
    piotroskiFScore: 7,
    altmanZX100: 350,
    volume: 5_000_000,
    relativeVolumeX100: 110,
    rsi14X100: 5500,
    macdX100: 2500,
    macdSignalX100: 1500,
    ema20: 980,
    ema50: 950,
    sma200: 900,
    atr14: 25,
    adx14X100: 2400,
    high52w: 1150,
    low52w: 800,
    pivotS1: 960,
    pivotR1: 1040,
    tvTechRatingX100: 40,
    perf1wBps: 150,
    perf1mBps: 400,
    perf3mBps: 800,
    perf6mBps: 1200,
    perfYtdBps: 900,
    perf1yBps: 1800,
    source: 'tradingview',
    syncedAt,
  };
}

describe('Resilience, Security & Catalog Sync Guards', () => {
  it('CircuitBreaker enforces 3-state HALF-OPEN single-probe lock after cooldown', async () => {
    const breaker = new CircuitBreaker(2, 20);
    const openErr = () => new Error('CIRCUIT_OPEN');

    // Trip breaker to OPEN
    await expect(
      breaker.execute(async () => {
        throw new Error('fail-1');
      }, openErr),
    ).rejects.toThrow('fail-1');
    await expect(
      breaker.execute(async () => {
        throw new Error('fail-2');
      }, openErr),
    ).rejects.toThrow('fail-2');

    expect(breaker.isOpen()).toBe(true);

    // Wait for cooldown so breaker enters HALF-OPEN
    await new Promise((r) => setTimeout(r, 30));

    let resolveProbe!: (v: string) => void;
    const probePromise = breaker.execute(
      () => new Promise<string>((resolve) => {
        resolveProbe = resolve;
      }),
      openErr,
    );

    // Concurrent second request while probe is in-flight MUST be fast-failed
    await expect(breaker.execute(async () => 'should-not-run', openErr)).rejects.toThrow(
      'CIRCUIT_OPEN',
    );

    // Probe succeeds -> breaker closes cleanly
    resolveProbe('ok');
    await expect(probePromise).resolves.toBe('ok');
    expect(breaker.isOpen()).toBe(false);
  });

  it('WebCryptoHasher supports optional PASSWORD_PEPPER while remaining backward-compatible with legacy hashes', async () => {
    const hasher = new WebCryptoHasher();
    const pepper = 'test-pepper-secret-value';

    const legacyHash = await hasher.hash('Password123');
    expect(legacyHash.startsWith('pbkdf2_sha256$')).toBe(true);
    expect(await hasher.verify('Password123', legacyHash)).toBe(true);
    expect(await hasher.verify('Password123', legacyHash, pepper)).toBe(true);

    const pepperedHash = await hasher.hash('Password123', pepper);
    expect(pepperedHash.startsWith('pbkdf2_sha256_p$')).toBe(true);
    expect(await hasher.verify('Password123', pepperedHash, pepper)).toBe(true);
    expect(await hasher.verify('Password123', pepperedHash, 'wrong-pepper')).toBe(false);
    expect(await hasher.verify('Password123', pepperedHash)).toBe(false);
  });

  it('computeBankJustifiedPbv computes ROE-linked justified P/B clamped to [0.5x, 4.5x]', () => {
    expect(computeBankJustifiedPbv(null)).toBe(2.5);
    expect(computeBankJustifiedPbv(21.2)).toBe(2.53); // BBCA-like
    expect(computeBankJustifiedPbv(18)).toBe(2); // BMRI/BBRI-like
    expect(computeBankJustifiedPbv(6)).toBe(0.5); // Floor clamp for weak banks
    expect(computeBankJustifiedPbv(40)).toBe(4.5); // Ceiling clamp
  });

  it('D1IdxCatalogRepository refuses to prune a populated catalog on suspicious partial sync (ENG-03)', async () => {
    const { d1 } = createTestD1();
    const repo = new D1IdxCatalogRepository(drizzle(d1, { schema }));

    // Seed 220 stocks (above MIN_PRUNE_CATALOG_SIZE = 200)
    const t1 = 1_700_000_000_000;
    const initialBatch: IdxStockRecord[] = [];
    for (let i = 0; i < 220; i++) {
      const a = String.fromCharCode(65 + Math.floor(i / 26));
      const b = String.fromCharCode(65 + (i % 26));
      initialBatch.push(makeStockRecord(`AA${a}${b}`, t1));
    }
    await repo.upsertMany(initialBatch, t1);
    expect((await repo.listAll()).length).toBe(220);

    // Partial upstream failure returns only 10 stocks -> MUST NOT wipe the other 210 stocks!
    const t2 = t1 + 60_000;
    const partialBatch = initialBatch.slice(0, 10).map((s) => ({ ...s, syncedAt: t2 }));
    await repo.upsertMany(partialBatch, t2);
    expect((await repo.listAll()).length).toBe(220);

    // Healthy full sync (>= 50% and >= 200) DOES prune delisted tickers
    const t3 = t2 + 60_000;
    const healthyBatch = initialBatch.slice(0, 210).map((s) => ({ ...s, syncedAt: t3 }));
    await repo.upsertMany(healthyBatch, t3);
    expect((await repo.listAll()).length).toBe(210);
  });

  it('drops unused D1 write-amplification indexes in migration 0008 and performs delta-only catalog upserts', async () => {
    const { d1, sqlite } = createTestD1();

    // Verify unused/redundant secondary indexes were dropped by migration 0008
    const indexes = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
      .all() as Array<{ name: string }>;
    const indexNames = new Set(indexes.map((r) => r.name));
    expect(indexNames.has('idx_idx_stocks_sector')).toBe(false);
    expect(indexNames.has('idx_idx_stocks_synced_at')).toBe(false);
    expect(indexNames.has('idx_fundamentals_watchlist_item_id')).toBe(false);

    const repo = new D1IdxCatalogRepository(drizzle(d1, { schema }));
    const t1 = 1_700_000_000_000;
    const initial = [
      makeStockRecord('BBCA', t1),
      makeStockRecord('BBRI', t1),
      makeStockRecord('BMRI', t1),
    ];
    await repo.upsertMany(initial, t1);

    // Re-syncing identical stock data with a newer timestamp MUST write 0 rows (preserves t1)
    const t2 = t1 + 300_000;
    await repo.upsertMany(
      initial.map((s) => ({ ...s, syncedAt: t2 })),
      t2,
    );
    const afterNoop = await repo.listAll();
    expect(afterNoop.every((s) => s.syncedAt === t1)).toBe(true);

    // Updating only BBCA's price MUST write ONLY BBCA (BBRI & BMRI remain untouched at t1)
    const t3 = t2 + 300_000;
    await repo.upsertMany(
      initial.map((s) =>
        s.ticker === 'BBCA' ? { ...s, currentPrice: 1250, syncedAt: t3 } : { ...s, syncedAt: t3 },
      ),
      t3,
    );
    const afterDelta = new Map((await repo.listAll()).map((s) => [s.ticker, s]));
    expect(afterDelta.get('BBCA')?.currentPrice).toBe(1250);
    expect(afterDelta.get('BBCA')?.syncedAt).toBe(t3);
    expect(afterDelta.get('BBRI')?.syncedAt).toBe(t1);
    expect(afterDelta.get('BMRI')?.syncedAt).toBe(t1);
  });

  it('separates intraday KV-only catalog sync (0 D1 writes) from weekday EOD D1 persistence and serves fresh KV prices via CachedIdxCatalogRepository', async () => {
    const { d1 } = createTestD1();
    const db = drizzle(d1, { schema });
    const d1CatalogRepo = new D1IdxCatalogRepository(db);
    const watchlistRepo = new D1WatchlistRepository(db);
    const snapshotStore = new CatalogSnapshotStore();
    const { kv, store } = createMockKv();

    // Cron persistence & 7-day TTL policy
    expect(CATALOG_SNAPSHOT_KV_TTL_SECONDS).toBe(7 * 24 * 60 * 60);
    expect(CATALOG_AUTO_SYNC_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(shouldPersistScheduledCronToD1(CRON_INTRADAY_KV, true)).toBe(false);
    expect(shouldPersistScheduledCronToD1(CRON_EOD_D1_PERSIST, true)).toBe(true);
    expect(shouldPersistScheduledCronToD1(CRON_INTRADAY_KV, false)).toBe(true);

    // Official IDX trading sessions (WIB = UTC+7), including lunch breaks & Friday schedule
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T03:00:00Z'))).toBe(true); // Mon 10:00 WIB (Session I)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T05:30:00Z'))).toBe(false); // Mon 12:30 WIB (Mon-Thu lunch break)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T07:00:00Z'))).toBe(true); // Mon 14:00 WIB (Session II)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T09:15:00Z'))).toBe(true); // Mon 16:15 WIB (Post-closing)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T01:30:00Z'))).toBe(false); // Mon 08:30 WIB (pre-open)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-30T09:30:00Z'))).toBe(false); // Mon 16:30 WIB (after close)
    expect(isIdxMarketActiveWindow(Date.parse('2026-12-04T04:45:00Z'))).toBe(false); // Fri 11:45 WIB (Fri lunch break)
    expect(isIdxMarketActiveWindow(Date.parse('2026-12-04T06:30:00Z'))).toBe(false); // Fri 13:30 WIB (Fri lunch break)
    expect(isIdxMarketActiveWindow(Date.parse('2026-12-04T07:05:00Z'))).toBe(true); // Fri 14:05 WIB (Fri Session II)
    expect(isIdxMarketActiveWindow(Date.parse('2026-11-29T04:00:00Z'))).toBe(false); // Sun 11:00 WIB (weekend)

    // Scheduled cron runner skips lunch breaks & weekends
    expect(shouldRunScheduledCron(CRON_INTRADAY_KV, Date.parse('2026-11-30T05:30:00Z'))).toBe(false); // Mon 12:30 WIB
    expect(shouldRunScheduledCron(CRON_INTRADAY_KV, Date.parse('2026-11-30T03:00:00Z'))).toBe(true); // Mon 10:00 WIB
    expect(shouldRunScheduledCron(CRON_EOD_D1_PERSIST, Date.parse('2026-11-30T09:15:00Z'))).toBe(true); // Mon 16:15 WIB
    expect(shouldRunScheduledCron(CRON_EOD_D1_PERSIST, Date.parse('2026-11-29T09:15:00Z'))).toBe(false); // Sun 16:15 WIB

    const nowIso = new Date().toISOString();
    const provider = {
      async fetchIdxQuote(ticker: string) {
        return {
          ticker,
          companyName: `PT ${ticker} Tbk`,
          sector: 'FINANCIALS' as const,
          currentPrice: 9500,
          openPrice: 9400,
          dailyChange: 100,
          dailyChangePct: 1.06,
          periodLabel: 'TTM',
          fundamentals: {
            eps: 450,
            bvps: 2200,
            dps: 280,
            roePct: 21,
            der: null,
            epsGrowthPct: 10,
            targetPer: 15,
            targetPbv: 2.5,
          },
          source: 'tradingview' as const,
          fetchedAt: nowIso,
        };
      },
      async fetchAllIdxStocks() {
        return [await this.fetchIdxQuote('BBCA')];
      },
    };

    const syncUseCase = new SyncIdxCatalogUseCase(
      d1CatalogRepo,
      watchlistRepo,
      provider,
      snapshotStore,
    );

    // Intraday sync with persistToD1: false -> writes to KV (7d TTL), 0 rows written to D1!
    await syncUseCase.execute(undefined, kv, { persistToD1: false });
    expect(await d1CatalogRepo.listAll()).toHaveLength(0);
    expect(store.get(CATALOG_SNAPSHOT_KV_KEY)?.ttl).toBe(CATALOG_SNAPSHOT_KV_TTL_SECONDS);

    // CachedIdxCatalogRepository serves BBCA from KV snapshot with fresh intraday price
    // and falls back to D1 for a ticker absent from KV (TLKM)
    await d1CatalogRepo.upsertOne(makeStockRecord('TLKM', Date.now()));
    const cachedRepo = new CachedIdxCatalogRepository(d1CatalogRepo, snapshotStore, kv);
    const bbca = await cachedRepo.findByTicker('BBCA');
    expect(bbca?.currentPrice).toBe(9500);
    expect(bbca?.openPrice).toBe(9400);

    const combined = await cachedRepo.findByTickers(['BBCA', 'TLKM']);
    expect(combined.map((r) => r.ticker).sort()).toEqual(['BBCA', 'TLKM']);

    // EOD sync with persistToD1: true -> persists BBCA to D1 as well
    await syncUseCase.execute(undefined, kv, { persistToD1: true });
    expect((await d1CatalogRepo.findByTicker('BBCA'))?.currentPrice).toBe(9500);
  });

  it('prevents stale personal prices from pairing with newer intraday deltas and enforces streaming 413 + per-account login throttle', async () => {
    const tOld = 1_700_000_000_000;
    const tLive = tOld + 3_600_000;
    const baseRecord = {
      id: 'w_1',
      userId: 'u_1',
      ticker: 'BBCA',
      companyName: 'Bank Central Asia Tbk',
      sector: 'FINANCIALS' as const,
      currentPrice: 9000,
      ownedLots: 10,
      avgBuyPrice: 8800,
      avgBuyPriceX100: 880000,
      holdingTranchesJson: null,
      targetBuyPrice: null,
      investmentThesis: null,
      createdAt: tOld,
      updatedAt: tOld,
      deletedAt: null,
      fundamentals: {
        id: 'f_1',
        watchlistItemId: 'w_1',
        periodLabel: 'TTM',
        eps: 450,
        bvps: 2200,
        dps: 250,
        roeBps: 2100,
        derX100: null,
        epsGrowthBps: 1000,
        targetPerX100: 1500,
        targetPbvX100: 250,
        discountRateBps: 1200,
        projectionYears: 5,
        terminalGrowthBps: 400,
        dividendGrowthBps: null,
        marketCapIdr: null,
        adtvIdr: null,
        roaBps: null,
        roicBps: null,
        operatingMarginBps: null,
        netMarginBps: null,
        revenueGrowthBps: null,
        netIncomeGrowthBps: null,
        currentRatioX100: null,
        netDebtToEbitdaX100: null,
        equityToAssetsBps: null,
        wholesaleDerX100: null,
        cfoToNiX100: null,
        fcfMarginBps: null,
        fcfYieldBps: null,
        cfoPositive: null,
        fcfPositive: null,
        piotroskiFScore: null,
        altmanZX100: null,
        updatedAt: tOld,
      },
    };

    const liveFallback = {
      ...makeStockRecord('BBCA', tLive),
      currentPrice: 9600,
      openPrice: 9500,
      dailyChange: 100,
      dailyChangeBps: 105,
    };

    // Catalog is newer -> adopts live price 9600 + intraday stats cleanly
    const syncedDto = mapRecordToDto(baseRecord, tLive, liveFallback);
    expect(syncedDto.currentPrice).toBe(9600);
    expect(syncedDto.openPrice).toBe(9500);
    expect(syncedDto.dailyChange).toBe(100);

    // User manually edited record after catalog sync -> keeps manual price 9000 and suppresses contradictory intraday stats
    const manualDto = mapRecordToDto({ ...baseRecord, updatedAt: tLive + 60_000 }, tLive + 60_000, liveFallback);
    expect(manualDto.currentPrice).toBe(9000);
    expect(manualDto.openPrice).toBeNull();
    expect(manualDto.dailyChange).toBeNull();

    // Streaming 413 check (without Content-Length header) + per-account login throttle across rotating IPs
    const { d1 } = createTestD1();
    const app = createApp({ authRateLimitMax: 2, authRateLimitWindowMs: 60_000 });

    const oversized = JSON.stringify({
      email: 'big@example.com',
      password: 'x'.repeat(70_000),
    });
    const bigRes = await app.request(
      'http://localhost/api/v1/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversized,
      },
      { DB: d1 },
    );
    expect(bigRes.status).toBe(413);

    // Hammer the same account across 11 distinct rotating IPs -> per-account throttle triggers 429
    let hit429 = false;
    for (let i = 1; i <= 11; i++) {
      const res = await app.request(
        'http://localhost/api/v1/auth/login',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'cf-connecting-ip': `198.51.100.${i}`,
          },
          body: JSON.stringify({ email: 'victim@example.com', password: 'WrongPassword1' }),
        },
        { DB: d1 },
      );
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
