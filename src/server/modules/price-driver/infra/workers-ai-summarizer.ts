import type { PriceDriverSummarizer, PriceDriverSummaryPromptInput } from '../domain/price-driver.ports';

const WORKERS_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const AI_TIMEOUT_MS = 6_000;

interface WorkersAiBinding {
  run(
    model: string,
    inputs: {
      messages: Array<{ role: 'system' | 'user'; content: string }>;
      max_tokens?: number;
      temperature?: number;
    },
  ): Promise<unknown>;
}

function extractAiText(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
  };

  if (typeof obj.response === 'string' && obj.response.trim()) {
    return obj.response.trim();
  }
  const choiceText = obj.choices?.[0]?.message?.content;
  if (typeof choiceText === 'string' && choiceText.trim()) {
    return choiceText.trim();
  }
  return null;
}

function sanitizeSummary(raw: string): string | null {
  const cleaned = raw
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 30 || cleaned.length > 650) {
    return null;
  }
  return cleaned;
}

export class WorkersAiPriceDriverSummarizer implements PriceDriverSummarizer {
  private readonly ai?: WorkersAiBinding;

  constructor(ai?: WorkersAiBinding) {
    this.ai = ai;
  }

  async summarize(input: PriceDriverSummaryPromptInput): Promise<string | null> {
    if (!this.ai) return null;

    const isId = input.lang === 'id';
    const systemPrompt = isId
      ? 'Anda adalah analis riset ekuitas IDX yang ringkas, objektif, dan patuh OJK. Rangkum dalam 2-3 kalimat bahasa Indonesia yang natural dan mudah dipahami pemula mengenai KENAPA harga saham bergerak hari ini HANYA berdasarkan fakta data yang diberikan. Dilarang mengarang angka, dilarang memberi rekomendasi beli/jual, dan langsung tulis paragraf rangkuman tanpa pembuka atau bullet.'
      : 'You are an objective, concise IDX equity research assistant. Summarize in 2-3 plain-English sentences WHY the stock is moving today using ONLY the provided facts. Never invent numbers, never give buy/sell advice, and output only the summary paragraph without bullet points or preamble.';

    const factLines = [
      `Ticker: ${input.ticker} (${input.companyName})`,
      `Sector: ${input.sectorLabel}`,
      `Price: Rp ${Math.round(input.currentPrice)} | Today: ${input.dailyChangePct !== null ? `${input.dailyChangePct.toFixed(2)}%` : 'N/A'} | Direction: ${input.direction} | Scope: ${input.scope}`,
      `IHSG Today: ${input.ihsgChangePct !== null ? `${input.ihsgChangePct.toFixed(2)}%` : 'N/A'} | Sector Median Today: ${input.sectorMedianChangePct !== null ? `${input.sectorMedianChangePct.toFixed(2)}%` : 'N/A'}`,
      `Key Drivers: ${input.factors.map((f) => `${f.title}: ${f.detail}`).join(' | ') || 'None'}`,
      `Recent Headlines: ${input.newsTitles.length > 0 ? input.newsTitles.slice(0, 3).join(' ; ') : 'No recent news headlines found'}`,
    ];

    try {
      const result = await Promise.race([
        this.ai.run(WORKERS_AI_MODEL, {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: factLines.join('\n') },
          ],
          max_tokens: 220,
          temperature: 0.2,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), AI_TIMEOUT_MS)),
      ]);

      const text = extractAiText(result);
      return text ? sanitizeSummary(text) : null;
    } catch {
      return null;
    }
  }
}
