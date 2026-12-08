import type { PriceDriverNewsInput } from '@/shared/domain';
import { BoundedTtlCache } from '@/server/shared/cache/bounded-ttl-cache';
import { CircuitBreaker } from '@/server/shared/resilience/circuit-breaker';
import type { StockNewsProvider } from '../domain/price-driver.ports';

const NEWS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes in-isolate cache
const NEWS_TIMEOUT_MS = 4_500;
const MAX_RSS_BYTES = 256 * 1024; // 256 KB safety cap for streaming reads
const MAX_NEWS_ITEMS = 5;

const newsCache = new BoundedTtlCache<string, PriceDriverNewsInput[]>(NEWS_CACHE_TTL_MS, 250);
const newsCircuitBreaker = new CircuitBreaker(3, 60_000);

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string | null {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  if (!match || !match[1]) return null;
  const decoded = decodeXmlEntities(match[1]);
  return decoded || null;
}

function sanitizeNewsUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizePublishedAt(rawDate: string | null): string | null {
  if (!rawDate) return null;
  const ms = Date.parse(rawDate);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function parseGoogleNewsRss(xml: string, limit = MAX_NEWS_ITEMS): PriceDriverNewsInput[] {
  const items: PriceDriverNewsInput[] = [];
  const seenTitles = new Set<string>();
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1] ?? '';
    const rawTitle = extractTag(block, 'title');
    const url = sanitizeNewsUrl(extractTag(block, 'link'));
    if (!rawTitle || !url) continue;

    // Google News titles often end with " - Publisher Name"
    const sourceTag = extractTag(block, 'source');
    let title = rawTitle;
    let source = sourceTag ?? 'News';
    const dashIdx = rawTitle.lastIndexOf(' - ');
    if (dashIdx > 12) {
      const possibleSource = rawTitle.slice(dashIdx + 3).trim();
      title = rawTitle.slice(0, dashIdx).trim();
      if (!sourceTag && possibleSource) {
        source = possibleSource;
      }
    }

    const dedupeKey = title.toLowerCase();
    if (seenTitles.has(dedupeKey)) continue;
    seenTitles.add(dedupeKey);

    items.push({
      title,
      source,
      url,
      publishedAt: normalizePublishedAt(extractTag(block, 'pubDate')),
    });
  }

  return items;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        const overflow = received - maxBytes;
        const allowed = value.subarray(0, Math.max(0, value.byteLength - overflow));
        result += decoder.decode(allowed, { stream: false });
        await reader.cancel();
        break;
      }
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }

  return result;
}

function buildQuery(ticker: string, companyName: string, lang: 'en' | 'id'): string {
  const cleanCompany = companyName
    .replace(/\b(PT|Tbk\.?|Persero)\b/gi, '')
    .replace(/[().,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const keyword = lang === 'id' ? 'saham' : 'IDX stock';
  if (cleanCompany.length >= 4) {
    return `("${ticker}" ${keyword}) OR ("${cleanCompany}" ${keyword}) when:7d`;
  }
  return `"${ticker}" ${keyword} when:7d`;
}

export class GoogleNewsRssProvider implements StockNewsProvider {
  async fetchLatestNews(
    ticker: string,
    companyName: string,
    lang: 'en' | 'id',
  ): Promise<PriceDriverNewsInput[]> {
    const cacheKey = `${ticker}:${lang}`;
    const cached = newsCache.get(cacheKey);
    if (cached) return cached;

    if (newsCircuitBreaker.isOpen()) {
      return [];
    }

    const query = buildQuery(ticker, companyName, lang);
    const hl = lang === 'id' ? 'id' : 'en-ID';
    const ceid = lang === 'id' ? 'ID:id' : 'ID:en';
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=ID&ceid=${ceid}`;

    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'StockMateV2/1.0 (+https://stock-mate-v2)',
          Accept: 'application/rss+xml, application/xml, text/xml',
        },
        signal: AbortSignal.timeout(NEWS_TIMEOUT_MS),
      });

      if (!res.ok) {
        newsCircuitBreaker.recordFailure();
        return [];
      }

      const xml = await readBoundedText(res, MAX_RSS_BYTES);
      const parsed = parseGoogleNewsRss(xml, MAX_NEWS_ITEMS);
      newsCircuitBreaker.recordSuccess();
      newsCache.set(cacheKey, parsed);
      return parsed;
    } catch {
      newsCircuitBreaker.recordFailure();
      return [];
    }
  }
}
