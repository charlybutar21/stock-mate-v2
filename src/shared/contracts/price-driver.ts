import type {
  ClassifiedNewsItem,
  PriceDriverFactor,
  PriceDriverScope,
  PriceMovementDirection,
} from '../domain';

export type StockNewsItemDto = ClassifiedNewsItem;

export interface PriceDriverAnalysisDto {
  ticker: string;
  companyName: string;
  lang: 'en' | 'id';
  direction: PriceMovementDirection;
  scope: PriceDriverScope;
  currentPrice: number;
  dailyChange: number | null;
  dailyChangePct: number | null;
  ihsgChangePct: number | null;
  sectorMedianChangePct: number | null;
  sectorAdvancersPct: number | null;
  sectorPeerCount: number;
  headline: string;
  summary: string;
  factors: PriceDriverFactor[];
  news: StockNewsItemDto[];
  synthesisMode: 'workers_ai' | 'deterministic';
  analyzedAt: string;
}
