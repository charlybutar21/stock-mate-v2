import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthRepository, PasswordHasher } from '@/server/modules/auth/domain/auth.types';
import type { IdxMarketDataProvider } from '@/server/modules/market-data/domain/market-data.types';
import type { IdxCatalogRepository } from '@/server/modules/watchlist/domain/watchlist.types';
import type { CatalogSnapshotStore } from '@/server/modules/watchlist/infra/catalog-snapshot-store';
import { createAuthMiddleware } from '@/server/shared/http/auth-mw';
import { zodToValidationError } from '@/server/shared/http/problem';
import { createRateLimitMiddleware } from '@/server/shared/http/rate-limit-mw';
import type { SessionRevocationStore } from '@/server/shared/http/session-token';
import type { AppEnv } from '@/server/shared/types';
import type { PriceDriverAnalysisDto } from '@/shared/contracts';
import type { BoundedTtlCache } from '@/server/shared/cache/bounded-ttl-cache';
import { AnalyzePriceDriverUseCase } from '../application/analyze-price-driver-use-case';
import type { PriceDriverSummarizer, StockNewsProvider } from '../domain/price-driver.ports';
import { WorkersAiPriceDriverSummarizer } from './workers-ai-summarizer';

const priceDriverRequestSchema = z.object({
  ticker: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}$/, 'Must be a 4-letter IDX ticker (e.g. BBCA)'),
  lang: z.enum(['en', 'id']).default('id'),
  refresh: z
    .enum(['0', '1', 'true', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true'),
});

export function createPriceDriverRoutes(
  getDeps: (db: D1Database, kv?: KVNamespace) => {
    authRepo: AuthRepository;
    hasher: PasswordHasher;
    revocationStore: SessionRevocationStore;
    idxCatalogRepo: IdxCatalogRepository;
    snapshotStore: CatalogSnapshotStore;
    marketDataProvider: IdxMarketDataProvider;
    newsProvider: StockNewsProvider;
    priceDriverCache: BoundedTtlCache<string, PriceDriverAnalysisDto>;
    priceDriverSummarizer?: PriceDriverSummarizer;
  },
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const requireAuth = createAuthMiddleware(getDeps);
  const priceDriverLimiter = createRateLimitMiddleware({
    maxRequests: 30,
    windowMs: 60_000,
    keyBy: 'userOrIp',
    keyPrefix: 'insights:price-driver',
  });

  router.use('*', requireAuth);

  router.get('/price-driver/:ticker', priceDriverLimiter, async (c) => {
    const parsed = priceDriverRequestSchema.safeParse({
      ticker: c.req.param('ticker'),
      lang: c.req.query('lang') ?? 'id',
      refresh: c.req.query('refresh'),
    });
    if (!parsed.success) {
      throw zodToValidationError(parsed.error);
    }

    const deps = getDeps(c.env.DB, c.env.STOCK_MATE_KV);
    const summarizer =
      deps.priceDriverSummarizer ?? new WorkersAiPriceDriverSummarizer(c.env.AI);

    const useCase = new AnalyzePriceDriverUseCase({
      snapshotStore: deps.snapshotStore,
      idxCatalogRepo: deps.idxCatalogRepo,
      marketDataProvider: deps.marketDataProvider,
      newsProvider: deps.newsProvider,
      summarizer,
      insightCache: deps.priceDriverCache,
      kv: c.env.STOCK_MATE_KV,
    });

    const analysis = await useCase.execute({
      ticker: parsed.data.ticker,
      lang: parsed.data.lang,
      forceRefresh: parsed.data.refresh,
    });

    return c.json({ analysis }, 200);
  });

  return router;
}
