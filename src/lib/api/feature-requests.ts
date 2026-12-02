import { apiClient } from './client';

export type FeatureCategory = 'billing' | 'auth' | 'api' | 'dashboard' | 'analytics' | 'other';

export interface FeatureRequestImage {
  url: string;
  name?: string;
}

export interface FeatureRequest {
  id: string;
  title: string;
  description?: string;
  featureDetails?: string;
  currentBehavior?: string;
  whyItMatters?: string;
  category?: FeatureCategory;
  images?: FeatureRequestImage[];
  status: 'new' | 'under_review' | 'planned' | 'in_progress' | 'completed' | 'declined';
  /** Dispatch's public word on the request. */
  publicUpdate?: string;
  publicUpdatedAt?: string;
  commentCount?: number;
  voteCount: number;
  /** Whether the signed-in person has voted for it. */
  hasVoted?: boolean;
  /** Whether the signed-in person sent it. The board never says who else did. */
  isMine?: boolean;
  authorId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureAuthor {
  email?: string;
  name?: string;
  account?: string;
}

/** What Dispatch staff get; the server refuses everyone else. */
export interface StaffFeatureRequest extends FeatureRequest {
  internalNotes?: string;
  hidden: boolean;
  mergedIntoId?: string;
  author: FeatureAuthor;
}

export interface FeatureComment {
  id: string;
  body: string;
  from: 'dispatch' | 'customer';
  isMine: boolean;
  createdAt: string;
  /** Staff only. */
  author?: FeatureAuthor;
}

export interface StaffFeatureUpdate {
  title?: string;
  featureDetails?: string;
  status?: FeatureRequest['status'];
  category?: FeatureCategory | null;
  publicUpdate?: string;
  internalNotes?: string;
  hidden?: boolean;
}

export interface FeatureRequestsResponse {
  requests: FeatureRequest[];
}

export interface FeatureActivityResponse {
  voted: FeatureRequest[];
  authored: FeatureRequest[];
}

export interface CreateFeatureRequestInput {
  title: string;
  featureDetails: string;
  currentBehavior?: string;
  whyItMatters?: string;
  category?: FeatureCategory;
  images?: FeatureRequestImage[];
}

export const featureRequestsApi = {
  list: async (params?: {
    status?: string;
    sortBy?: string;
    limit?: number;
  }): Promise<FeatureRequestsResponse> => {
    const response = await apiClient.get<FeatureRequestsResponse>(
      '/feature-requests',
      { params }
    );
    return response.data;
  },

  create: async (data: CreateFeatureRequestInput): Promise<FeatureRequest> => {
    const response = await apiClient.post<FeatureRequest>(
      '/feature-requests',
      data
    );
    return response.data;
  },

  vote: async (requestId: string): Promise<{ success: boolean }> => {
    const response = await apiClient.post<{ success: boolean }>(
      `/feature-requests/${requestId}/vote`
    );
    return response.data;
  },

  unvote: async (requestId: string): Promise<{ success: boolean }> => {
    const response = await apiClient.delete<{ success: boolean }>(
      `/feature-requests/${requestId}/vote`
    );
    return response.data;
  },

  getActivity: async (): Promise<FeatureActivityResponse> => {
    const response = await apiClient.get<FeatureActivityResponse>(
      '/feature-requests/activity'
    );
    return response.data;
  },

  comments: async (requestId: string, staff: boolean): Promise<{ comments: FeatureComment[] }> => {
    const response = await apiClient.get<{ comments: FeatureComment[] }>(
      `/feature-requests/${staff ? 'staff/' : ''}${requestId}/comments`
    );
    return response.data;
  },

  addComment: async (requestId: string, body: string): Promise<FeatureComment> => {
    const response = await apiClient.post<FeatureComment>(`/feature-requests/${requestId}/comments`, { body });
    return response.data;
  },

  deleteComment: async (requestId: string, commentId: string): Promise<void> => {
    await apiClient.delete(`/feature-requests/${requestId}/comments/${commentId}`);
  },

  /** 404 for anyone who is not Dispatch staff. */
  staffMe: async (): Promise<{ staff: true }> => {
    const response = await apiClient.get<{ staff: true }>('/feature-requests/staff/me');
    return response.data;
  },

  staffList: async (): Promise<{ requests: StaffFeatureRequest[] }> => {
    const response = await apiClient.get<{ requests: StaffFeatureRequest[] }>('/feature-requests/staff');
    return response.data;
  },

  staffUpdate: async (requestId: string, data: StaffFeatureUpdate): Promise<void> => {
    await apiClient.patch(`/feature-requests/staff/${requestId}`, data);
  },

  staffMerge: async (requestId: string, intoId: string): Promise<{ voteCount: number }> => {
    const response = await apiClient.post<{ voteCount: number }>(`/feature-requests/staff/${requestId}/merge`, { intoId });
    return response.data;
  },
};
