import { describe, expect, it } from 'vitest';
import type { IdxMarketQuoteDto, PriceDriverAnalysisDto } from '@/shared/contracts';
import { createApp } from '../index';
import type { IdxMarketDataProvider } from '../modules/market-data/domain/market-data.types';
import type { StockNewsProvider } from '../modules/price-driver/domain/price-driver.ports';
import { parseGoogleNewsRss } from '../modules/price-driver/infra/google-news-rss-provider';
import { WorkersAiPriceDriverSummarizer } from '../modules/price-driver/infra/workers-ai-summarizer';
import { createTestD1 } from './d1-test-helper';

function makeQuote(ticker: string, overrides: Partial<IdxMarketQuoteDto> = {}): IdxMarketQuoteDto {
  return {
    ticker,
    companyName: `${ticker} Tbk`,
    sector: 'FINANCIALS',
    currentPrice: 9200,
    openPrice: 9000,
    dailyChange: 250,
    dailyChangePct: 2.79,
    periodLabel: 'TTM',
    fundamentals: {
      eps: 450,
      bvps: 2100,
      dps: 270,
      roePct: 21,
      der: null,
      epsGrowthPct: 12,
      targetPer: 22,
      targetPbv: 4.5,
      marketCapIdr: 1_100_000_000_000_000,
      adtvIdr: 650_000_000_000,
      roaPct: 3.4,
      operatingMarginPct: 48,
      netMarginPct: 42,
      revenueGrowthPct: 11,
      netIncomeGrowthPct: 13,
      equityToAssetsPct: 16,
      wholesaleDer: 0.4,
      cfoPositive: true,
      fcfPositive: true,
    },
    technical: {
      volume: 85_000_000,
      relativeVolume: 2.1,
      rsi14: 61,
      macd: 40,
      macdSignal: 20,
      ema20: 8950,
      ema50: 8800,
      sma200: 8600,
      atr14: 180,
      adx14: 26,
      high52w: 10500,
      low52w: 7800,
      pivotS1: 8800,
      pivotR1: 9500,
      tvTechRating: 0.45,
    },
    performance: {
      perf1wPct: 3.2,
      perf1mPct: 5.5,
      perf3mPct: 8.1,
      perf6mPct: 10.4,
      perfYtdPct: 12.0,
      perf1yPct: 15.2,
    },
    source: 'tradingview',
    fetchedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('price-driver backend module', () => {
  it('parses Google News RSS safely with deduplication, entity decoding, and URL guard', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss><channel>
        <item>
          <title><![CDATA[BBCA Cetak Laba Kuartal III &amp; Dividen Interim - Kontan]]></title>
          <link>https://investasi.kontan.co.id/news/bbca-laba</link>
          <pubDate>Tue, 08 Dec 2026 04:00:00 GMT</pubDate>
          <source>Kontan</source>
        </item>
        <item>
          <title>BBCA Cetak Laba Kuartal III &amp; Dividen Interim - Kontan</title>
          <link>https://investasi.kontan.co.id/news/duplicate</link>
        </item>
        <item>
          <title>Malicious Link Should Be Dropped</title>
          <link>javascript:alert(1)</link>
        </item>
      </channel></rss>`;

    const items = parseGoogleNewsRss(xml, 5);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('BBCA Cetak Laba Kuartal III & Dividen Interim');
    expect(items[0]?.source).toBe('Kontan');
    expect(items[0]?.url).toBe('https://investasi.kontan.co.id/news/bbca-laba');
    expect(items[0]?.publishedAt).toBe('2026-12-08T04:00:00.000Z');
  });

  it('handles Workers AI summarizer success and graceful fallback', async () => {
    const noAi = new WorkersAiPriceDriverSummarizer(undefined);
    expect(
      await noAi.summarize({
        ticker: 'BBCA',
        companyName: 'Bank Central Asia Tbk',
        sectorLabel: 'Keuangan',
        lang: 'id',
        direction: 'UP',
        scope: 'STOCK_SPECIFIC',
        currentPrice: 9200,
        dailyChangePct: 2.8,
        ihsgChangePct: 0.2,
        sectorMedianChangePct: 0.3,
        factors: [],
        newsTitles: [],
      }),
    ).toBeNull();

    const mockAi = new WorkersAiPriceDriverSummarizer({
      async run() {
        return {
          response:
            'BBCA menguat +2.80% hari ini didorong lonjakan volume beli dan katalis rilis laba bersih kuartal terbaru.',
        };
      },
    });
    const out = await mockAi.summarize({
      ticker: 'BBCA',
      companyName: 'Bank Central Asia Tbk',
      sectorLabel: 'Keuangan',
      lang: 'id',
      direction: 'UP',
      scope: 'STOCK_SPECIFIC',
      currentPrice: 9200,
      dailyChangePct: 2.8,
      ihsgChangePct: 0.2,
      sectorMedianChangePct: 0.3,
      factors: [],
      newsTitles: ['BBCA cetak laba bersih'],
    });
    expect(out).toContain('BBCA menguat');

    const failingAi = new WorkersAiPriceDriverSummarizer({
      async run() {
        throw new Error('quota exceeded');
      },
    });
    expect(
      await failingAi.summarize({
        ticker: 'BBCA',
        companyName: 'Bank Central Asia Tbk',
        sectorLabel: 'Keuangan',
        lang: 'id',
        direction: 'UP',
        scope: 'STOCK_SPECIFIC',
        currentPrice: 9200,
        dailyChangePct: 2.8,
        ihsgChangePct: 0.2,
        sectorMedianChangePct: 0.3,
        factors: [],
        newsTitles: [],
      }),
    ).toBeNull();
  });

  it('serves authenticated GET /api/v1/insights/price-driver/:ticker with deterministic and Workers AI modes', async () => {
    const { d1 } = createTestD1();
    const provider: IdxMarketDataProvider = {
      async fetchIdxQuote(ticker) {
        return makeQuote(ticker);
      },
      async fetchIdxQuotesBatch(tickers) {
        return new Map(tickers.map((t) => [t, makeQuote(t)]));
      },
      async fetchAllIdxStocks() {
        return [
          makeQuote('BBCA', { dailyChangePct: 3.1, dailyChange: 280 }),
          makeQuote('BBRI', { dailyChangePct: 0.2, dailyChange: 10 }),
          makeQuote('BMRI', { dailyChangePct: 0.4, dailyChange: 25 }),
          makeQuote('BBNI', { dailyChangePct: -0.1, dailyChange: -5 }),
        ];
      },
      async fetchIhsgBenchmark() {
        return {
          close: 7300,
          dailyChangePct: 0.15,
          perf1wPct: 0.8,
          perf1mPct: 1.5,
          perf3mPct: 3.0,
          perf6mPct: 5.0,
          perfYtdPct: 6.0,
          perf1yPct: 8.0,
          syncedAt: new Date().toISOString(),
        };
      },
    };

    const newsProvider: StockNewsProvider = {
      async fetchLatestNews() {
        return [
          {
            title: 'BBCA laporkan pertumbuhan laba bersih 13% YoY',
            source: 'CNBC Indonesia',
            url: 'https://www.cnbcindonesia.com/market/bbca',
            publishedAt: new Date().toISOString(),
          },
        ];
      },
    };

    const app = createApp({ marketDataProvider: provider, newsProvider });
    const env = { DB: d1, JWT_SECRET: 'test-secret-key-at-least-32-chars-long' };

    // Unauthenticated rejected
    const unauth = await app.request('http://localhost/api/v1/insights/price-driver/BBCA', {}, env);
    expect(unauth.status).toBe(401);

    // Register & get session cookie
    const reg = await app.request(
      'http://localhost/api/v1/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'StockMate' },
        body: JSON.stringify({
          name: 'Investor',
          email: 'driver@example.com',
          password: 'Password123!',
        }),
      },
      env,
    );
    expect(reg.status).toBe(201);
    const cookie = reg.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');

    // Sync catalog so sector peers + IHSG benchmark are populated
    const syncRes = await app.request(
      'http://localhost/api/v1/watchlist/catalog/sync',
      {
        method: 'POST',
        headers: { Cookie: cookie, 'X-Requested-With': 'StockMate' },
      },
      env,
    );
    expect(syncRes.status).toBe(200);

    // Invalid ticker rejected with 400
    const invalid = await app.request(
      'http://localhost/api/v1/insights/price-driver/BAD1',
      { headers: { Cookie: cookie } },
      env,
    );
    expect(invalid.status).toBe(400);

    // Deterministic mode (no AI binding)
    const detRes = await app.request(
      'http://localhost/api/v1/insights/price-driver/BBCA?lang=id',
      { headers: { Cookie: cookie } },
      env,
    );
    expect(detRes.status).toBe(200);
    const detBody = (await detRes.json()) as { analysis: PriceDriverAnalysisDto };
    expect(detBody.analysis.ticker).toBe('BBCA');
    expect(detBody.analysis.direction).toBe('UP');
    expect(detBody.analysis.scope).toBe('STOCK_SPECIFIC');
    expect(detBody.analysis.synthesisMode).toBe('deterministic');
    expect(detBody.analysis.sectorPeerCount).toBe(3);
    expect(detBody.analysis.news).toHaveLength(1);
    expect(detBody.analysis.news[0]?.catalyst).toBe('EARNINGS');

    // Workers AI mode with refresh=1 bypassing cache
    const aiEnv = {
      ...env,
      AI: {
        async run() {
          return {
            response:
              'BBCA naik +3.10% jauh di atas IHSG (+0.15%) karena lonjakan volume beli 2.1x dan sentimen positif pertumbuhan laba 13% YoY.',
          };
        },
      },
    };
    const aiRes = await app.request(
      'http://localhost/api/v1/insights/price-driver/BBCA?lang=id&refresh=1',
      { headers: { Cookie: cookie } },
      aiEnv,
    );
    expect(aiRes.status).toBe(200);
    const aiBody = (await aiRes.json()) as { analysis: PriceDriverAnalysisDto };
    expect(aiBody.analysis.synthesisMode).toBe('workers_ai');
    expect(aiBody.analysis.summary).toContain('pertumbuhan laba 13% YoY');
  });
});
