import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type {
  AddCustomWatchlistStockRequest,
  CatalogQuery,
  CatalogResponseDto,
  CreateCustomWatchlistRequest,
  CreateWatchlistRequest,
  CustomWatchlistGroupDto,
  IdxMarketQuoteDto,
  MarketStockDto,
  UpdateCustomWatchlistRequest,
  UpdateWatchlistRequest,
  WatchlistItemDto,
  WatchlistQuery,
} from '@/shared/contracts';
import { isIdxMarketActiveWindow } from '@/shared/domain';
import { apiRequest } from '@/client/lib/apiClient';
import {
  buildMergedCatalog,
  filterCustomWatchlistFromMerged,
  filterMergedCatalog,
  queryCatalogSnapshot,
  type CatalogSnapshotResponse,
  type ClientMarketStockFilterQuery,
  type MergedCatalogState,
} from '@/client/lib/catalogOverlay';

const AUTO_REFRESH_INTERVAL_MS = 3 * 60 * 1000; // Auto-refresh personal items every 3 minutes when tab is active
const CATALOG_SNAPSHOT_STALE_MS = 2 * 60 * 1000;
const CATALOG_SNAPSHOT_REFRESH_MS = 5 * 60 * 1000; // Matches 5m IDX cron cadence

export function useCatalogSnapshot(enabled = true) {
  return useQuery<CatalogSnapshotResponse>({
    queryKey: ['catalog', 'snapshot'],
    enabled,
    staleTime: CATALOG_SNAPSHOT_STALE_MS,
    refetchInterval: () => (isIdxMarketActiveWindow() ? CATALOG_SNAPSHOT_REFRESH_MS : false),
    refetchIntervalInBackground: false,
    queryFn: () => apiRequest<CatalogSnapshotResponse>('/api/v1/catalog/snapshot'),
  });
}

export function useWatchlist(query?: Partial<WatchlistQuery>) {
  const params = new URLSearchParams();
  if (query?.search) params.set('search', query.search);
  if (query?.sector) params.set('sector', query.sector);
  if (query?.sort) params.set('sort', query.sort);
  const qs = params.toString();

  return useQuery<WatchlistItemDto[]>({
    queryKey: ['watchlist', 'list', qs],
    staleTime: 60_000,
    refetchInterval: () => (isIdxMarketActiveWindow() ? AUTO_REFRESH_INTERVAL_MS : false),
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const res = await apiRequest<{ items: WatchlistItemDto[] }>(
        `/api/v1/watchlist${qs ? `?${qs}` : ''}`,
      );
      return res.items;
    },
  });
}

export function useWatchlistItem(id: string | undefined) {
  return useQuery<WatchlistItemDto>({
    queryKey: ['watchlist', 'detail', id],
    enabled: Boolean(id),
    refetchInterval: () => (isIdxMarketActiveWindow() ? AUTO_REFRESH_INTERVAL_MS : false),
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const res = await apiRequest<{ item: WatchlistItemDto }>(
        `/api/v1/watchlist/${encodeURIComponent(id!)}`,
      );
      return res.item;
    },
  });
}

export function useCustomWatchlists() {
  return useQuery<CustomWatchlistGroupDto[]>({
    queryKey: ['watchlist', 'groups'],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiRequest<{ groups: CustomWatchlistGroupDto[] }>(
        '/api/v1/watchlist/groups',
      );
      return res.groups;
    },
  });
}

/**
 * Memoizes the merged IHSG universe (Edge snapshot + personal live-price overlay + custom memberships)
 * ONCE per data refresh so screener, custom watchlists, portfolio, and instant stock detail share
 * zero-cost O(1)/O(N) lookups without redundant re-merging or D1 queries.
 */
export function useMergedCatalog(enabled = true) {
  const snapshotQuery = useCatalogSnapshot(enabled);
  const personalQuery = useWatchlist();
  const groupsQuery = useCustomWatchlists();

  const merged = useMemo<MergedCatalogState | undefined>(() => {
    if (!snapshotQuery.data) return undefined;
    return buildMergedCatalog(
      snapshotQuery.data,
      personalQuery.data ?? [],
      groupsQuery.data ?? [],
    );
  }, [snapshotQuery.data, personalQuery.data, groupsQuery.data]);

  return {
    merged,
    personalItems: personalQuery.data ?? [],
    customGroups: groupsQuery.data ?? [],
    isLoading: snapshotQuery.isLoading,
    isPersonalLoading: personalQuery.isLoading,
    isGroupsLoading: groupsQuery.isLoading,
    isFetching: snapshotQuery.isFetching,
    isError: snapshotQuery.isError,
    refetch: snapshotQuery.refetch,
  };
}

/**
 * Edge-cached IHSG catalog screener hook: filters, sorts, and paginates the memoized merged catalog
 * in <1ms with 0 Worker CPU and 0 D1 reads per click.
 */
export function useIdxCatalog(query?: Partial<CatalogQuery>, enabled = true) {
  const { merged, isLoading, isFetching, isError, refetch } = useMergedCatalog(enabled);

  const data = useMemo<CatalogResponseDto | undefined>(() => {
    if (!merged) return undefined;
    return filterMergedCatalog(merged, query);
  }, [merged, query]);

  return {
    data,
    isLoading,
    isFetching,
    isError,
    refetch,
  };
}

/**
 * Zero-D1 client-side custom watchlist stock list derived directly from the memoized Edge snapshot
 * + personal overlay, avoiding Worker/D1 round-trips on every search keystroke or sort click.
 */
export function useCustomWatchlistStocks(
  group: CustomWatchlistGroupDto | null,
  query?: ClientMarketStockFilterQuery,
) {
  const { merged, isLoading, isError } = useMergedCatalog(Boolean(group));

  const items = useMemo<MarketStockDto[]>(() => {
    if (!group || !merged) return [];
    return filterCustomWatchlistFromMerged(merged, group, query);
  }, [group, merged, query]);

  return {
    data: group ? { group, items } : undefined,
    isLoading: Boolean(group) && isLoading,
    isError,
  };
}

export function useIdxCatalogSearch(search: string, enabled = true) {
  const trimmed = search.trim();
  const snapshotQuery = useCatalogSnapshot(enabled);

  const data = useMemo<MarketStockDto[]>(() => {
    if (!enabled || trimmed.length < 1 || !snapshotQuery.data) return [];
    const res = queryCatalogSnapshot(snapshotQuery.data, [], [], {
      search: trimmed,
      sort: 'ticker_asc',
      page: 1,
      pageSize: 10,
    });
    return res.items;
  }, [enabled, trimmed, snapshotQuery.data]);

  return {
    data,
    isLoading: enabled && trimmed.length >= 1 && snapshotQuery.isLoading,
    isFetching: enabled && trimmed.length >= 1 && snapshotQuery.isFetching,
    isError: snapshotQuery.isError,
  };
}

export function useEnsureWatchlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ticker: string) => {
      const res = await apiRequest<{ item: WatchlistItemDto }>('/api/v1/watchlist/ensure', {
        method: 'POST',
        body: JSON.stringify({ ticker: ticker.trim().toUpperCase() }),
      });
      return res.item;
    },
    onSuccess: (item) => {
      queryClient.setQueryData(['watchlist', 'detail', item.id], item);
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'list'] });
    },
  });
}

export function useCreateCustomWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateCustomWatchlistRequest) => {
      const res = await apiRequest<{ group: CustomWatchlistGroupDto }>('/api/v1/watchlist/groups', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return res.group;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'groups'] });
    },
  });
}

export function useUpdateCustomWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: UpdateCustomWatchlistRequest }) => {
      const res = await apiRequest<{ group: CustomWatchlistGroupDto }>(
        `/api/v1/watchlist/groups/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
      return res.group;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'groups'] });
    },
  });
}

export function useDeleteCustomWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<void>(`/api/v1/watchlist/groups/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'groups'] });
    },
  });
}

export function useAddStockToCustomWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      groupId,
      payload,
    }: {
      groupId: string;
      payload: AddCustomWatchlistStockRequest;
    }) => {
      const res = await apiRequest<{ item: MarketStockDto }>(
        `/api/v1/watchlist/groups/${encodeURIComponent(groupId)}/stocks`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      return res.item;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'groups'] });
    },
  });
}

export function useRemoveStockFromCustomWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, ticker }: { groupId: string; ticker: string }) =>
      apiRequest<void>(
        `/api/v1/watchlist/groups/${encodeURIComponent(groupId)}/stocks/${encodeURIComponent(ticker)}`,
        {
          method: 'DELETE',
        },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'groups'] });
    },
  });
}

export function useCreateWatchlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateWatchlistRequest) =>
      apiRequest<{ item: WatchlistItemDto }>('/api/v1/watchlist', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['watchlist', 'detail', data.item.id], data.item);
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'list'] });
    },
  });
}

export function useUpdateWatchlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWatchlistRequest }) =>
      apiRequest<{ item: WatchlistItemDto }>(`/api/v1/watchlist/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['watchlist', 'detail', data.item.id], data.item);
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'list'] });
    },
  });
}

export function useDeleteWatchlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<void>(`/api/v1/watchlist/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'list'] });
    },
  });
}

export function useFetchIdxQuote() {
  return useMutation({
    mutationFn: async (ticker: string) => {
      const clean = ticker.trim().toUpperCase();
      const res = await apiRequest<{ quote: IdxMarketQuoteDto }>(
        `/api/v1/market-data/idx/${encodeURIComponent(clean)}`,
      );
      return res.quote;
    },
  });
}

export function useSyncAllWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<{ updatedCount: number }>('/api/v1/watchlist/sync-all', {
        method: 'POST',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      queryClient.invalidateQueries({ queryKey: ['catalog', 'snapshot'] });
    },
  });
}
