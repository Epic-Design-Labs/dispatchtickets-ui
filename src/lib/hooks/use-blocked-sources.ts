'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { blockedSourcesApi, BlockedSourceType } from '@/lib/api/blocked-sources';

export const blockedSourceKeys = {
  list: (brandId: string) => ['blocked-sources', brandId] as const,
};

export function useBlockedSources(brandId: string) {
  return useQuery({
    queryKey: blockedSourceKeys.list(brandId),
    queryFn: () => blockedSourcesApi.list(brandId),
    enabled: !!brandId,
  });
}

export function useBlockSource(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { type: BlockedSourceType; value: string; reason?: string }) =>
      blockedSourcesApi.block(brandId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: blockedSourceKeys.list(brandId) });
    },
  });
}

export function useUnblockSource(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => blockedSourcesApi.unblock(brandId, sourceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: blockedSourceKeys.list(brandId) });
    },
  });
}
