import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  Radar,
  Search,
  Settings2,
  Target,
  TrendingDown,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { MarketStockDto, WatchlistItemDto } from '@/shared/contracts';
import { DEFAULT_BUY_FEE_PCT, DEFAULT_SELL_FEE_PCT } from '@/shared/domain';
import {
  Badge,
  Card,
  cn,
  Field,
  Input,
  Skeleton,
  TermTooltip,
} from '@/client/components/ui/primitives';
import { useMergedCatalog } from '@/client/features/watchlist/useWatchlist';
import { useI18n } from '@/client/i18n/useI18n';
import { formatIdr, formatPercent } from '@/client/lib/formatters';
import { useCalcMode } from '@/client/lib/useCalcMode';
import { statusTone } from '@/client/lib/valuationTone';
import { ForwardTab } from './ForwardTab';

const GoalSeekTab = lazy(() =>
  import('./GoalSeekTab').then((m) => ({ default: m.GoalSeekTab })),
);
const PyramidingTab = lazy(() =>
  import('./PyramidingTab').then((m) => ({ default: m.PyramidingTab })),
);
const TakeProfitTab = lazy(() =>
  import('./TakeProfitTab').then((m) => ({ default: m.TakeProfitTab })),
);

type SimulatorTabMode = 'forward' | 'pyramiding' | 'takeProfit' | 'goalSeek';

function marketStockToSimulatorItem(stock: MarketStockDto): WatchlistItemDto {
  return {
    id: stock.watchlistItemId ?? `cat_${stock.ticker}`,
    ticker: stock.ticker,
    companyName: stock.companyName,
    sector: stock.sector,
    currentPrice: stock.currentPrice,
    openPrice: stock.openPrice,
    dailyChange: stock.dailyChange,
    dailyChangePct: stock.dailyChangePct,
    ownedLots: stock.ownedLots,
    avgBuyPrice: stock.avgBuyPrice,
    holdingTranches: stock.holdingTranches,
    targetBuyPrice: stock.targetBuyPrice,
    investmentThesis: stock.investmentThesis,
    createdAt: stock.updatedAt,
    updatedAt: stock.updatedAt,
    isStale: stock.isStale,
    fundamentals: stock.fundamentals,
    valuation: stock.valuation,
    quality: stock.quality,
    technical: stock.technical,
    performance: stock.performance,
    signal: stock.signal,
  };
}

/**
 * Position & Execution Simulator (/simulator):
 * Works immediately for ALL ~900 active IHSG stocks (zero empty-state dead-end for beginners)
 * while automatically seeding owned lots & average buy price for portfolio stocks.
 */
export function SimulatorPage() {
  const { t } = useI18n();
  const { isBrokerGross } = useCalcMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const { merged, personalItems, isLoading, isPersonalLoading } = useMergedCatalog(true);

  const requestedTicker = searchParams.get('ticker')?.trim().toUpperCase() || null;
  const requestedId = searchParams.get('stockId');
  const requestedTabParam = searchParams.get('tab');
  const initialTab: SimulatorTabMode =
    requestedTabParam === 'pyramiding' ||
    requestedTabParam === 'takeProfit' ||
    requestedTabParam === 'goalSeek' ||
    requestedTabParam === 'forward'
      ? requestedTabParam
      : 'forward';

  const [selectedTicker, setSelectedTicker] = useState<string>('');
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [feesOpen, setFeesOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SimulatorTabMode>(initialTab);
  const pickerRef = useRef<HTMLDivElement>(null);

  const [buyFeePct, setBuyFeePct] = useState(String(DEFAULT_BUY_FEE_PCT));
  const [sellFeePct, setSellFeePct] = useState(String(DEFAULT_SELL_FEE_PCT));
  const [includeStampDuty, setIncludeStampDuty] = useState(false);
  const [existingAvgIncludesBuyFee, setExistingAvgIncludesBuyFee] = useState(isBrokerGross);

  useEffect(() => {
    if (!pickerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  const allStocks = useMemo(() => merged?.items ?? [], [merged]);

  const effectiveStock = useMemo<MarketStockDto | null>(() => {
    if (allStocks.length === 0) return null;
    if (selectedTicker) {
      const hit = merged?.byTicker.get(selectedTicker);
      if (hit) return hit;
    }
    if (requestedTicker) {
      const hit = merged?.byTicker.get(requestedTicker);
      if (hit) return hit;
    }
    if (requestedId) {
      const byId = allStocks.find((s) => s.watchlistItemId === requestedId);
      if (byId) return byId;
      const fromPersonal = personalItems.find((p) => p.id === requestedId);
      if (fromPersonal) return merged?.byTicker.get(fromPersonal.ticker) ?? null;
    }
    // Prefer first owned portfolio stock, otherwise default to BBCA or first large-cap IHSG stock
    const firstOwned = allStocks.find((s) => s.ownedLots > 0);
    if (firstOwned) return firstOwned;
    return merged?.byTicker.get('BBCA') ?? allStocks[0] ?? null;
  }, [allStocks, merged, selectedTicker, requestedTicker, requestedId, personalItems]);

  const linkedStock = useMemo(
    () => (effectiveStock ? marketStockToSimulatorItem(effectiveStock) : null),
    [effectiveStock],
  );

  // Grouped search suggestions: Portfolio first, then full IHSG universe
  const { portfolioMatches, marketMatches } = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const matches = q
      ? allStocks.filter(
          (s) =>
            s.ticker.toLowerCase().includes(q) || s.companyName.toLowerCase().includes(q),
        )
      : allStocks;

    const portfolio = matches.filter((s) => s.ownedLots > 0).slice(0, 8);
    const portfolioTickers = new Set(portfolio.map((s) => s.ticker));
    const market = matches
      .filter((s) => !portfolioTickers.has(s.ticker))
      .sort((a, b) => (b.fundamentals.marketCapIdr ?? 0) - (a.fundamentals.marketCapIdr ?? 0))
      .slice(0, 12);

    return { portfolioMatches: portfolio, marketMatches: market };
  }, [allStocks, pickerQuery]);

  const handleSelectTicker = (ticker: string) => {
    setSelectedTicker(ticker);
    setPickerQuery('');
    setPickerOpen(false);
    setSearchParams({ ticker }, { replace: true });
  };

  if (isLoading && isPersonalLoading && allStocks.length === 0) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!linkedStock) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            {t.simulator.title}
          </h1>
          <p className="mt-0.5 text-sm text-muted">{t.simulator.subtitle}</p>
        </div>
        <Card variant="display" className="py-14 text-center">
          <h2 className="text-base font-semibold text-ink">{t.simulator.emptyTitle}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">{t.simulator.emptyBody}</p>
          <Link
            to="/screener"
            className="mt-5 inline-flex h-9 items-center gap-2 rounded-lg bg-brand-solid px-4 text-sm font-medium text-white transition-colors hover:bg-brand-solid-hover"
          >
            <Radar className="h-4 w-4" aria-hidden="true" />
            {t.simulator.emptyAction}
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Title & IDX Tick Guide */}
      <div className="flex flex-col gap-3 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t.simulator.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{t.simulator.subtitle}</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-display px-3 py-2 text-[11px] text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-brand-600" aria-hidden="true" />
          <span>{t.simulator.tickRulesHint}</span>
        </div>
      </div>

      {/* Top Strip: Universal Searchable Stock Picker (Left) + Selected Stock Reference (Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card variant="editable" className="space-y-3.5 p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">{t.simulator.selectStock}</span>
            <button
              type="button"
              onClick={() => setFeesOpen((v) => !v)}
              aria-expanded={feesOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-brand-600/40 hover:text-ink cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
              <span>
                {t.simulator.feeSettingsToggle} ({buyFeePct}% / {sellFeePct}%)
              </span>
              {feesOpen ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Searchable Stock Combobox across Portfolio + All IHSG */}
          <div ref={pickerRef} className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-brand-600"
              aria-hidden="true"
            />
            <Input
              value={
                pickerOpen
                  ? pickerQuery
                  : `${linkedStock.ticker} — ${linkedStock.companyName}`
              }
              onFocus={() => {
                setPickerQuery('');
                setPickerOpen(true);
              }}
              onChange={(e) => {
                setPickerQuery(e.target.value);
                setPickerOpen(true);
              }}
              placeholder={t.simulator.searchStockPlaceholder}
              aria-label={t.simulator.selectStock}
              className="h-10 pl-9 font-medium"
            />

            {pickerOpen && (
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
                        onClick={() => handleSelectTicker(s.ticker)}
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
                        onClick={() => handleSelectTicker(s.ticker)}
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

          {/* Collapsible Fee & Stamp Duty Drawer */}
          {feesOpen && (
            <div className="space-y-3 rounded-lg border border-border bg-panel/80 p-3.5 animate-fade-up">
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.simulator.buyFeePct} htmlFor="sim-buy-fee">
                  <Input
                    id="sim-buy-fee"
                    type="number"
                    min={0}
                    max={10}
                    step="0.01"
                    value={buyFeePct}
                    onChange={(e) => setBuyFeePct(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </Field>
                <Field label={t.simulator.sellFeePct} htmlFor="sim-sell-fee">
                  <Input
                    id="sim-sell-fee"
                    type="number"
                    min={0}
                    max={10}
                    step="0.01"
                    value={sellFeePct}
                    onChange={(e) => setSellFeePct(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </Field>
              </div>
              <div className="space-y-2 border-t border-border/80 pt-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    id="sim-stamp-duty"
                    type="checkbox"
                    checked={includeStampDuty}
                    onChange={(e) => setIncludeStampDuty(e.target.checked)}
                    className="h-4 w-4 rounded border-input-border accent-brand-600 cursor-pointer"
                  />
                  <label htmlFor="sim-stamp-duty" className="cursor-pointer">
                    {t.simulator.includeStampDuty}
                  </label>
                  <TermTooltip
                    label={t.simulator.stampDutyLabel}
                    definition={t.glossary.stampDuty}
                    iconOnly
                  />
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    id="sim-existing-avg-fee"
                    type="checkbox"
                    checked={existingAvgIncludesBuyFee}
                    onChange={(e) => setExistingAvgIncludesBuyFee(e.target.checked)}
                    className="h-4 w-4 rounded border-input-border accent-brand-600 cursor-pointer"
                  />
                  <label htmlFor="sim-existing-avg-fee" className="cursor-pointer">
                    {t.simulator.existingAvgIncludesBuyFee}
                  </label>
                  <TermTooltip
                    label={t.simulator.existingAvgIncludesBuyFee}
                    definition={t.glossary.existingAvgIncludesBuyFee}
                    iconOnly
                  />
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Read-Only Selected Stock Snapshot Card */}
        <Card variant="display" className="flex flex-col justify-between overflow-hidden p-0 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-subtle/60 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Link
                to={`/stocks/${linkedStock.ticker}`}
                state={{ from: '/simulator' }}
                className="font-mono text-sm font-bold text-brand-700 hover:underline"
              >
                {linkedStock.ticker}
              </Link>
              <span className="truncate text-xs text-muted">{linkedStock.companyName}</span>
            </div>
            <Badge tone="neutral">{t.sectors[linkedStock.sector]}</Badge>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-2.5 p-4 sm:grid-cols-3">
            <div className="flex flex-col justify-center rounded-lg border border-border bg-panel/70 px-3 py-2.5">
              <div className="text-[11px] text-muted">{t.simulator.linkedPrice}</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums whitespace-nowrap">
                {formatIdr(linkedStock.currentPrice)}
              </div>
            </div>
            <div className="flex flex-col justify-center rounded-lg border border-brand-600/25 bg-brand-50/75 px-3 py-2.5">
              <div className="text-[11px] text-brand-700">
                <TermTooltip
                  label={t.simulator.linkedFairValue}
                  definition={t.glossary.fairValueMedian}
                />
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-brand-900 tabular-nums whitespace-nowrap">
                {formatIdr(linkedStock.valuation.fairValue.moderate)}
              </div>
            </div>
            <div className="flex flex-col justify-center rounded-lg border border-border bg-panel/70 px-3 py-2.5">
              <div className="text-[11px] text-muted">
                <TermTooltip
                  label={t.simulator.linkedMos}
                  definition={t.glossary.marginOfSafety}
                />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                <span className="font-mono text-sm font-bold text-ink tabular-nums whitespace-nowrap">
                  {formatPercent(linkedStock.valuation.mosPct, true)}
                </span>
                <Badge tone={statusTone(linkedStock.valuation.valuationStatus)}>
                  {t.valuationStatus[linkedStock.valuation.valuationStatus]}
                </Badge>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Balanced 4-Column Mode Switcher */}
      <div
        className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-subtle p-1 sm:grid-cols-4"
        role="tablist"
        aria-label="Simulator modes"
      >
        {(
          [
            ['forward', t.simulator.tabForward, TrendingDown],
            ['pyramiding', t.simulator.tabPyramiding, Layers],
            ['takeProfit', t.simulator.tabTakeProfit, ArrowUpRight],
            ['goalSeek', t.simulator.tabGoalSeek, Target],
          ] as const
        ).map(([mode, label, Icon]) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={activeTab === mode}
            onClick={() => setActiveTab(mode)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm cursor-pointer',
              activeTab === mode
                ? 'bg-panel text-brand-700 shadow-xs ring-1 ring-border'
                : 'text-muted hover:text-ink',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'forward' && (
        <ForwardTab
          key={`fwd-${linkedStock.ticker}-${linkedStock.ownedLots}-${linkedStock.avgBuyPrice ?? ''}`}
          linkedStock={linkedStock}
          buyFeePct={Number(buyFeePct || 0)}
          sellFeePct={Number(sellFeePct || 0)}
          includeStampDuty={includeStampDuty}
          existingAvgIncludesBuyFee={existingAvgIncludesBuyFee}
        />
      )}

      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        {activeTab === 'pyramiding' && (
          <PyramidingTab
            key={`pyr-${linkedStock.ticker}-${linkedStock.ownedLots}-${linkedStock.avgBuyPrice ?? ''}`}
            linkedStock={linkedStock}
            buyFeePct={Number(buyFeePct || 0)}
            sellFeePct={Number(sellFeePct || 0)}
            includeStampDuty={includeStampDuty}
            existingAvgIncludesBuyFee={existingAvgIncludesBuyFee}
          />
        )}

        {activeTab === 'takeProfit' && (
          <TakeProfitTab
            key={`tp-${linkedStock.ticker}-${linkedStock.ownedLots}-${linkedStock.avgBuyPrice ?? ''}`}
            linkedStock={linkedStock}
            buyFeePct={Number(buyFeePct || 0)}
            sellFeePct={Number(sellFeePct || 0)}
            includeStampDuty={includeStampDuty}
            existingAvgIncludesBuyFee={existingAvgIncludesBuyFee}
          />
        )}

        {activeTab === 'goalSeek' && (
          <GoalSeekTab
            key={`gs-${linkedStock.ticker}-${linkedStock.ownedLots}-${linkedStock.avgBuyPrice ?? ''}`}
            linkedStock={linkedStock}
            buyFeePct={Number(buyFeePct || 0)}
            includeStampDuty={includeStampDuty}
          />
        )}
      </Suspense>
    </div>
  );
}
