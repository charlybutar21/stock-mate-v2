import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MarketStockDto } from '@/shared/contracts';
import { Badge, Input } from '@/client/components/ui/primitives';
import { useI18n } from '@/client/i18n/useI18n';
import { formatIdr } from '@/client/lib/formatters';

export function SimulatorStockPicker({
  allStocks,
  selectedTicker,
  selectedCompanyName,
  onSelectTicker,
}: {
  allStocks: MarketStockDto[];
  selectedTicker: string;
  selectedCompanyName: string;
  onSelectTicker: (ticker: string) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const { portfolioMatches, marketMatches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q
      ? allStocks.filter(
          (s) => s.ticker.toLowerCase().includes(q) || s.companyName.toLowerCase().includes(q),
        )
      : allStocks;

    const portfolio = matches.filter((s) => s.ownedLots > 0).slice(0, 8);
    const portfolioTickers = new Set(portfolio.map((s) => s.ticker));
    const market = matches
      .filter((s) => !portfolioTickers.has(s.ticker))
      .sort((a, b) => (b.fundamentals.marketCapIdr ?? 0) - (a.fundamentals.marketCapIdr ?? 0))
      .slice(0, 12);

    return { portfolioMatches: portfolio, marketMatches: market };
  }, [allStocks, query]);

  const handlePick = (ticker: string) => {
    setQuery('');
    setOpen(false);
    onSelectTicker(ticker);
  };

  return (
    <div ref={containerRef} className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-brand-600"
        aria-hidden="true"
      />
      <Input
        value={open ? query : `${selectedTicker} — ${selectedCompanyName}`}
        onFocus={() => {
          setQuery('');
          setOpen(true);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder={t.simulator.searchStockPlaceholder}
        aria-label={t.simulator.selectStock}
        className="h-10 pl-9 font-medium"
      />

      {open && (
        <div className="absolute right-0 left-0 z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-border bg-panel shadow-xl divide-y divide-border/70">
          {portfolioMatches.length > 0 && (
            <div>
              <div className="bg-subtle/70 px-3 py-1.5 text-[10px] font-bold tracking-wider text-muted uppercase">
                {t.simulator.groupPortfolio}
              </div>
              {portfolioMatches.map((s) => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => handlePick(s.ticker)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-brand-50/70 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-bold text-ink">{s.ticker}</span>
                    <span className="ml-2 truncate text-muted">{s.companyName}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                    <Badge tone="info">
                      {s.ownedLots} {t.common.lots}
                    </Badge>
                    <span className="font-semibold text-ink">{formatIdr(s.currentPrice)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="bg-subtle/70 px-3 py-1.5 text-[10px] font-bold tracking-wider text-muted uppercase">
              {t.simulator.groupMarket}
            </div>
            {marketMatches.length > 0 ? (
              marketMatches.map((s) => (
                <button
                  key={s.ticker}
                  type="button"
                  onClick={() => handlePick(s.ticker)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-brand-50/70 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-bold text-ink">{s.ticker}</span>
                    <span className="ml-2 truncate text-muted">{s.companyName}</span>
                  </div>
                  <span className="shrink-0 font-mono font-semibold text-ink tabular-nums">
                    {formatIdr(s.currentPrice)}
                  </span>
                </button>
              ))
            ) : (
              <div className="px-3 py-3 text-xs text-muted">{t.watchlist.emptyAllStocksTitle}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
