import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PriceDriverAnalysisDto } from '@/shared/contracts';
import { apiRequest } from '@/client/lib/apiClient';

export function priceDriverQueryKey(ticker: string | undefined, lang: 'en' | 'id') {
  return ['insights', 'price-driver', ticker?.toUpperCase() ?? '', lang] as const;
}

export function usePriceDriver(ticker: string | undefined, lang: 'en' | 'id') {
  const queryClient = useQueryClient();
  const normalized = ticker?.trim().toUpperCase();

  const query = useQuery({
    queryKey: priceDriverQueryKey(normalized, lang),
    enabled: Boolean(normalized && /^[A-Z]{4}$/.test(normalized)),
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const res = await apiRequest<{ analysis: PriceDriverAnalysisDto }>(
        `/api/v1/insights/price-driver/${normalized}?lang=${lang}`,
      );
      return res.analysis;
    },
  });

  const refreshMutation = useMutation({
    mutationFn: async () => {
      if (!normalized) throw new Error('Missing ticker');
      const res = await apiRequest<{ analysis: PriceDriverAnalysisDto }>(
        `/api/v1/insights/price-driver/${normalized}?lang=${lang}&refresh=1`,
      );
      return res.analysis;
    },
    onSuccess: (analysis) => {
      queryClient.setQueryData(priceDriverQueryKey(normalized, lang), analysis);
    },
  });

  return {
    analysis: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    isRefreshing: refreshMutation.isPending,
    refetch: query.refetch,
    refresh: () => refreshMutation.mutate(),
  };
}
