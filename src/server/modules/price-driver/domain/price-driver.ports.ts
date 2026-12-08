import type { PriceDriverFactor, PriceDriverNewsInput, PriceDriverScope, PriceMovementDirection } from '@/shared/domain';

export interface StockNewsProvider {
  fetchLatestNews(
    ticker: string,
    companyName: string,
    lang: 'en' | 'id',
  ): Promise<PriceDriverNewsInput[]>;
}

export interface PriceDriverSummaryPromptInput {
  ticker: string;
  companyName: string;
  sectorLabel: string;
  lang: 'en' | 'id';
  direction: PriceMovementDirection;
  scope: PriceDriverScope;
  currentPrice: number;
  dailyChangePct: number | null;
  ihsgChangePct: number | null;
  sectorMedianChangePct: number | null;
  factors: PriceDriverFactor[];
  newsTitles: string[];
}

export interface PriceDriverSummarizer {
  summarize(input: PriceDriverSummaryPromptInput): Promise<string | null>;
}
