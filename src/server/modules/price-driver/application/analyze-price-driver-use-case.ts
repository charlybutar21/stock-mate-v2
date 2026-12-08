import type { MarketStockDto, PriceDriverAnalysisDto } from '@/shared/contracts';
import {
  analyzePriceDrivers,
  computeSectorBreadth,
  type IdxSector,
  type PriceDriverNewsInput,
} from '@/shared/domain';
import { GetIdxQuoteUseCase } from '@/server/modules/market-data/application/get-idx-quote-use-case';
import type { IdxMarketDataProvider } from '@/server/modules/market-data/domain/market-data.types';
import { mapIdxStockToMarketDto } from '@/server/modules/watchlist/application/watchlist-catalog-use-cases';
import {
  extractQualityColumnsFromInput,
  extractTechnicalPerformanceColumnsFromInput,
  toBps,
  toX100,
} from '@/server/modules/watchlist/application/watchlist-use-cases';
import type { IdxCatalogRepository } from '@/server/modules/watchlist/domain/watchlist.types';
import type { CatalogSnapshotStore } from '@/server/modules/watchlist/infra/catalog-snapshot-store';
import { BoundedTtlCache } from '@/server/shared/cache/bounded-ttl-cache';
import { notFoundError } from '@/server/shared/http/problem';
import type { PriceDriverSummarizer, StockNewsProvider } from '../domain/price-driver.ports';

const INSIGHT_ISOLATE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const INSIGHT_KV_TTL_SECONDS = 15 * 60; // 15 minutes

const SECTOR_LABELS: Record<'en' | 'id', Record<IdxSector, string>> = {
  en: {
    FINANCIALS: 'Financials',
    ENERGY: 'Energy',
    BASIC_MATERIALS: 'Basic Materials',
    INDUSTRIALS: 'Industrials',
    CONSUMER_NON_CYCLICALS: 'Consumer Staples',
    CONSUMER_CYCLICALS: 'Consumer Cyclicals',
    HEALTHCARE: 'Healthcare',
    PROPERTY_REAL_ESTATE: 'Property & Real Estate',
    TECHNOLOGY: 'Technology',
    INFRASTRUCTURE: 'Infrastructure',
    TRANSPORTATION_LOGISTICS: 'Transport & Logistics',
  },
  id: {
    FINANCIALS: 'Keuangan',
    ENERGY: 'Energi',
    BASIC_MATERIALS: 'Barang Baku',
    INDUSTRIALS: 'Perindustrian',
    CONSUMER_NON_CYCLICALS: 'Konsumer Primer',
    CONSUMER_CYCLICALS: 'Konsumer Non-Primer',
    HEALTHCARE: 'Kesehatan',
    PROPERTY_REAL_ESTATE: 'Properti & Real Estat',
    TECHNOLOGY: 'Teknologi',
    INFRASTRUCTURE: 'Infrastruktur',
    TRANSPORTATION_LOGISTICS: 'Transportasi & Logistik',
  },
};

export interface AnalyzePriceDriverDeps {
  snapshotStore: CatalogSnapshotStore;
  idxCatalogRepo: IdxCatalogRepository;
  marketDataProvider: IdxMarketDataProvider;
  newsProvider: StockNewsProvider;
  summarizer: PriceDriverSummarizer;
  insightCache?: BoundedTtlCache<string, PriceDriverAnalysisDto>;
  kv?: KVNamespace;
}

export function createPriceDriverCache(): BoundedTtlCache<string, PriceDriverAnalysisDto> {
  return new BoundedTtlCache<string, PriceDriverAnalysisDto>(INSIGHT_ISOLATE_TTL_MS, 300);
}

export class AnalyzePriceDriverUseCase {
  private readonly deps: AnalyzePriceDriverDeps;

  constructor(deps: AnalyzePriceDriverDeps) {
    this.deps = deps;
  }

  async execute(params: {
    ticker: string;
    lang: 'en' | 'id';
    forceRefresh?: boolean;
  }): Promise<PriceDriverAnalysisDto> {
    const ticker = params.ticker.trim().toUpperCase();
    const { lang, forceRefresh = false } = params;
    const cacheKey = `price-driver:v1:${ticker}:${lang}`;

    if (!forceRefresh) {
      const fromIsolate = this.deps.insightCache?.get(cacheKey);
      if (fromIsolate) return fromIsolate;

      if (this.deps.kv) {
        try {
          const fromKv = await this.deps.kv.get<PriceDriverAnalysisDto>(cacheKey, 'json');
          if (fromKv && fromKv.ticker === ticker && fromKv.lang === lang) {
            this.deps.insightCache?.set(cacheKey, fromKv);
            return fromKv;
          }
        } catch {
          // Graceful fallback on KV failure
        }
      }
    }

    // 1. Load market context from Edge/KV snapshot (0 D1 reads when warm)
    const { snapshot } = await this.deps.snapshotStore.getSnapshot({
      kv: this.deps.kv,
      loadFromD1: async () => {
        const stocks = await this.deps.idxCatalogRepo.listAll();
        const latestSyncedAt =
          stocks.reduce((max, s) => (s.syncedAt > max ? s.syncedAt : max), 0) || null;
        return { stocks, latestSyncedAt };
      },
    });

    let targetStock: MarketStockDto | null =
      snapshot?.items.find((item) => item.ticker === ticker) ?? null;

    // Fallback to live/D1 single quote if stock is missing from snapshot
    if (!targetStock) {
      const quoteUc = new GetIdxQuoteUseCase(
        this.deps.marketDataProvider,
        this.deps.idxCatalogRepo,
      );
      const quote = await quoteUc.execute(ticker);
      if (!quote) {
        throw notFoundError(`Stock ${ticker} was not found in the IDX universe.`);
      }
      const nowMs = Date.now();
      targetStock = mapIdxStockToMarketDto(
        {
          ticker: quote.ticker,
          companyName: quote.companyName,
          sector: quote.sector,
          currentPrice: quote.currentPrice,
          openPrice: quote.openPrice ?? null,
          dailyChange: quote.dailyChange ?? null,
          dailyChangeBps: toBps(quote.dailyChangePct ?? null),
          periodLabel: quote.periodLabel,
          eps: quote.fundamentals.eps,
          bvps: quote.fundamentals.bvps,
          dps: quote.fundamentals.dps,
          roeBps: toBps(quote.fundamentals.roePct),
          derX100: toX100(quote.fundamentals.der),
          epsGrowthBps: toBps(quote.fundamentals.epsGrowthPct),
          targetPerX100: toX100(quote.fundamentals.targetPer),
          targetPbvX100: toX100(quote.fundamentals.targetPbv),
          ...extractQualityColumnsFromInput(quote.fundamentals),
          ...extractTechnicalPerformanceColumnsFromInput(quote.technical, quote.performance),
          source: quote.source,
          syncedAt: nowMs,
        },
        [],
        nowMs,
      );
    }

    // 2. Compute sector peer breadth & IHSG benchmark
    const sectorPeers = (snapshot?.items ?? []).filter(
      (item) => item.sector === targetStock.sector && item.ticker !== ticker,
    );
    const sectorBreadth = computeSectorBreadth(sectorPeers.map((p) => p.dailyChangePct));
    const ihsgChangePct = snapshot?.benchmark?.dailyChangePct ?? null;
    const sectorLabel = SECTOR_LABELS[lang][targetStock.sector];

    // 3. Fetch live news (soft-fail to [] if unavailable)
    let news: PriceDriverNewsInput[] = [];
    try {
      news = await this.deps.newsProvider.fetchLatestNews(ticker, targetStock.companyName, lang);
    } catch {
      news = [];
    }

    // 4. Deterministic domain attribution
    const assessment = analyzePriceDrivers({
      ticker: targetStock.ticker,
      companyName: targetStock.companyName,
      sectorLabel,
      currentPrice: targetStock.currentPrice,
      openPrice: targetStock.openPrice,
      dailyChange: targetStock.dailyChange,
      dailyChangePct: targetStock.dailyChangePct,
      ihsgChangePct,
      sectorBreadth,
      relativeVolume: targetStock.technical.relativeVolume,
      rsi14: targetStock.technical.rsi14,
      ema20: targetStock.technical.ema20,
      ema50: targetStock.technical.ema50,
      sma200: targetStock.technical.sma200,
      high52w: targetStock.technical.high52w,
      low52w: targetStock.technical.low52w,
      technicalPhase: targetStock.signal.technical.phase,
      valuation: targetStock.valuation,
      quality: targetStock.quality,
      news,
      lang,
    });

    // 5. Optional Cloudflare Workers AI synthesis with automatic deterministic fallback
    const aiSummary = await this.deps.summarizer.summarize({
      ticker: targetStock.ticker,
      companyName: targetStock.companyName,
      sectorLabel,
      lang,
      direction: assessment.direction,
      scope: assessment.scope,
      currentPrice: targetStock.currentPrice,
      dailyChangePct: targetStock.dailyChangePct,
      ihsgChangePct,
      sectorMedianChangePct: sectorBreadth.medianChangePct,
      factors: assessment.factors,
      newsTitles: assessment.news.map((n) => n.title),
    });

    const dto: PriceDriverAnalysisDto = {
      ticker: targetStock.ticker,
      companyName: targetStock.companyName,
      lang,
      direction: assessment.direction,
      scope: assessment.scope,
      currentPrice: targetStock.currentPrice,
      dailyChange: targetStock.dailyChange,
      dailyChangePct: targetStock.dailyChangePct,
      ihsgChangePct,
      sectorMedianChangePct: sectorBreadth.medianChangePct,
      sectorAdvancersPct: sectorBreadth.advancersPct,
      sectorPeerCount: sectorBreadth.peerCount,
      headline: assessment.headline,
      summary: aiSummary ?? assessment.summary,
      factors: assessment.factors,
      news: assessment.news,
      synthesisMode: aiSummary ? 'workers_ai' : 'deterministic',
      analyzedAt: new Date().toISOString(),
    };

    this.deps.insightCache?.set(cacheKey, dto);
    if (this.deps.kv) {
      try {
        await this.deps.kv.put(cacheKey, JSON.stringify(dto), {
          expirationTtl: INSIGHT_KV_TTL_SECONDS,
        });
      } catch {
        // Non-fatal cache write failure
      }
    }

    return dto;
  }
}
