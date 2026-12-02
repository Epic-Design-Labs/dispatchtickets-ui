'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  featureRequestsApi,
  CreateFeatureRequestInput,
  StaffFeatureUpdate,
} from '@/lib/api/feature-requests';

export const featureRequestKeys = {
  all: ['feature-requests'] as const,
  list: (params?: { status?: string; sortBy?: string }) =>
    ['feature-requests', 'list', params] as const,
  activity: ['feature-requests', 'activity'] as const,
};

export function useFeatureRequests(params?: {
  status?: string;
  sortBy?: string;
  limit?: number;
}) {
  return useQuery({
    queryKey: featureRequestKeys.list(params),
    queryFn: () => featureRequestsApi.list(params),
  });
}

export function useFeatureActivity() {
  return useQuery({
    queryKey: featureRequestKeys.activity,
    queryFn: () => featureRequestsApi.getActivity(),
  });
}

export function useCreateFeatureRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateFeatureRequestInput) =>
      featureRequestsApi.create(data),
    onSuccess: () => {
      // Force refetch all feature request queries
      queryClient.invalidateQueries({
        queryKey: ['feature-requests'],
        refetchType: 'all',
      });
    },
  });
}

export function useVoteFeatureRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => featureRequestsApi.vote(requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: featureRequestKeys.all });
    },
  });
}

export function useUnvoteFeatureRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => featureRequestsApi.unvote(requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: featureRequestKeys.all });
    },
  });
}

/** True only once the server says so; hiding controls is cosmetic, the API decides. */
export function useIsPlatformStaff(): boolean {
  const { data } = useQuery({
    queryKey: ['feature-requests-staff-me'],
    queryFn: () => featureRequestsApi.staffMe(),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  return data?.staff === true;
}

export function useStaffFeatureRequests(enabled: boolean) {
  return useQuery({
    queryKey: ['feature-requests', 'staff'],
    queryFn: () => featureRequestsApi.staffList(),
    enabled,
  });
}

export function useFeatureComments(requestId: string, staff: boolean) {
  return useQuery({
    queryKey: ['feature-requests', 'comments', requestId, staff],
    queryFn: () => featureRequestsApi.comments(requestId, staff),
  });
}

function useBoardMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: featureRequestKeys.all }),
  });
}

export const useAddFeatureComment = () =>
  useBoardMutation((v: { requestId: string; body: string }) => featureRequestsApi.addComment(v.requestId, v.body));

export const useDeleteFeatureComment = () =>
  useBoardMutation((v: { requestId: string; commentId: string }) =>
    featureRequestsApi.deleteComment(v.requestId, v.commentId)
  );

export const useStaffUpdateFeature = () =>
  useBoardMutation((v: { requestId: string; data: StaffFeatureUpdate }) =>
    featureRequestsApi.staffUpdate(v.requestId, v.data)
  );

export const useStaffMergeFeature = () =>
  useBoardMutation((v: { requestId: string; intoId: string }) => featureRequestsApi.staffMerge(v.requestId, v.intoId));
