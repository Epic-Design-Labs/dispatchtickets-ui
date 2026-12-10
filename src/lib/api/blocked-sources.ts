import { apiClient } from './client';

export type BlockedSourceType = 'EMAIL' | 'DOMAIN';

export interface BlockedSource {
  id: string;
  brandId: string;
  type: BlockedSourceType;
  value: string;
  reason: string | null;
  blockedBy: string | null;
  blockedAt: string;
}

export const blockedSourcesApi = {
  list: async (brandId: string): Promise<BlockedSource[]> => {
    const response = await apiClient.get<BlockedSource[]>(`/brands/${brandId}/blocked-sources`);
    return response.data;
  },

  block: async (
    brandId: string,
    data: { type: BlockedSourceType; value: string; reason?: string },
  ): Promise<BlockedSource> => {
    const response = await apiClient.post<BlockedSource>(`/brands/${brandId}/blocked-sources`, data);
    return response.data;
  },

  unblock: async (brandId: string, sourceId: string): Promise<void> => {
    await apiClient.delete(`/brands/${brandId}/blocked-sources/${sourceId}`);
  },
};
