import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CatalogQuery, MarketStockDto } from '@/shared/contracts';
import {
  useCustomWatchlists,
  useIdxCatalog,
} from '@/client/features/watchlist/useWatchlist';
import { useDebouncedValue } from '@/client/lib/useDebouncedValue';
import type { RadarFilterState, RadarPresetId } from './ScreenerFilterPanel';

export const DEFAULT_SCREENER_FILTERS: RadarFilterState = {
  search: '',
  sector: '',
  valuationStatus: '',
  qualityGrade: '',
  qarpQuadrant: '',
  signalRegime: '',
  minMos: '',
  minFqs: '',
  minProfitability: '',
  minGrowth: '',
  minHealth: '',
  minCashFlow: '',
  minAdtvBillion: '',
  minPiotroski: '',
  excludeHighRiskTrap: false,
  sort: 'signal_desc',
};

const PRESET_FILTERS: Record<Exclude<RadarPresetId, 'custom'>, Partial<RadarFilterState>> = {
  all: { ...DEFAULT_SCREENER_FILTERS },
  signal_leaders: {
    ...DEFAULT_SCREENER_FILTERS,
    signalRegime: 'STRONG_BULLISH',
    minAdtvBillion: '1',
    excludeHighRiskTrap: true,
    sort: 'signal_desc',
  },
  prime: {
    ...DEFAULT_SCREENER_FILTERS,
    minMos: '20',
    minFqs: '76',
    minProfitability: '65',
    minHealth: '60',
    minAdtvBillion: '1',
    excludeHighRiskTrap: true,
    sort: 'qarp_desc',
  },
  compounders: {
    ...DEFAULT_SCREENER_FILTERS,
    minFqs: '82',
    minProfitability: '75',
    minGrowth: '65',
    minCashFlow: '70',
    minAdtvBillion: '1',
    excludeHighRiskTrap: true,
    sort: 'fqs_desc',
  },
  fortress: {
    ...DEFAULT_SCREENER_FILTERS,
    minMos: '15',
    minHealth: '80',
    minCashFlow: '80',
    minAdtvBillion: '1',
    excludeHighRiskTrap: true,
    sort: 'qarp_desc',
  },
  garp: {
    ...DEFAULT_SCREENER_FILTERS,
    minMos: '15',
    minGrowth: '75',
    minProfitability: '60',
    minAdtvBillion: '1',
    excludeHighRiskTrap: true,
    sort: 'qarp_desc',
  },
};

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

export function useScreener() {
  const navigate = useNavigate();

  const [preset, setPreset] = useState<RadarPresetId>('all');
  const [filters, setFilters] = useState<RadarFilterState>(DEFAULT_SCREENER_FILTERS);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [xrayStock, setXrayStock] = useState<MarketStockDto | null>(null);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [createGroupSeedTicker, setCreateGroupSeedTicker] = useState<string | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(filters.search, 200);

  const catalogQuery: Partial<CatalogQuery> = {
    search: debouncedSearch.trim() || undefined,
    sector: filters.sector || undefined,
    valuationStatus: filters.valuationStatus || undefined,
    qualityGrade: filters.qualityGrade || undefined,
    qarpQuadrant: filters.qarpQuadrant || undefined,
    signalRegime: filters.signalRegime || undefined,
    minMos: parseOptionalNumber(filters.minMos),
    minFqs: parseOptionalNumber(filters.minFqs),
    minProfitability: parseOptionalNumber(filters.minProfitability),
    minGrowth: parseOptionalNumber(filters.minGrowth),
    minHealth: parseOptionalNumber(filters.minHealth),
    minCashFlow: parseOptionalNumber(filters.minCashFlow),
    minAdtvBillion: parseOptionalNumber(filters.minAdtvBillion),
    minPiotroski: parseOptionalNumber(filters.minPiotroski),
    excludeHighRiskTrap: filters.excludeHighRiskTrap || undefined,
    sort: filters.sort,
    page,
    pageSize,
  };

  const { data: catalogData, isLoading, isFetching, isError } = useIdxCatalog(catalogQuery, true);
  const { data: customGroups = [] } = useCustomWatchlists();

  const applyPreset = (id: Exclude<RadarPresetId, 'custom'>) => {
    setPreset(id);
    setFilters({ ...DEFAULT_SCREENER_FILTERS, ...PRESET_FILTERS[id] });
    setPage(1);
  };

  const patchFilters = (patch: Partial<RadarFilterState>) => {
    setPreset('custom');
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const resetAll = () => applyPreset('all');

  const activeAdvancedCount = [
    filters.minFqs,
    filters.minMos,
    filters.minProfitability,
    filters.minGrowth,
    filters.minHealth,
    filters.minCashFlow,
    filters.minAdtvBillion,
    filters.minPiotroski,
  ].filter(Boolean).length;

  const hasAnyFilter =
    preset !== 'all' ||
    Boolean(
      filters.search ||
        filters.sector ||
        filters.valuationStatus ||
        filters.qualityGrade ||
        filters.qarpQuadrant ||
        filters.signalRegime ||
        filters.excludeHighRiskTrap ||
        activeAdvancedCount > 0,
    );

  const handleOpenDetail = (stock: MarketStockDto) => {
    navigate(`/stocks/${stock.ticker}`, { state: { from: '/screener' } });
  };

  const handleOpenSimulator = (stock: MarketStockDto) => {
    navigate(`/simulator?ticker=${stock.ticker}`);
  };

  return {
    preset,
    filters,
    advancedOpen,
    setAdvancedOpen,
    page,
    setPage,
    pageSize,
    setPageSize,
    xrayStock,
    setXrayStock,
    methodologyOpen,
    setMethodologyOpen,
    createGroupSeedTicker,
    createGroupOpen,
    openCreateGroupWithTicker: (ticker: string) => {
      setCreateGroupSeedTicker(ticker);
      setCreateGroupOpen(true);
    },
    closeCreateGroup: () => {
      setCreateGroupOpen(false);
      setCreateGroupSeedTicker(null);
    },
    catalogData,
    customGroups,
    isLoading,
    isFetching,
    isError,
    applyPreset,
    patchFilters,
    resetAll,
    activeAdvancedCount,
    hasAnyFilter,
    handleOpenDetail,
    handleOpenSimulator,
  };
}
