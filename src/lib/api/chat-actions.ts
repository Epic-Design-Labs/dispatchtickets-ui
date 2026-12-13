import { apiClient } from './client';

/** A chat widget button (API: /brands/:brandId/chat/actions). */
export interface ChatAction {
  id: string;
  brandId: string;
  label: string;
  url: string;
  enabled: boolean;
  position: number;
  secretPreview: string;
  hasSecret: boolean;
  createdByApiKeyId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Create and rotate are the only responses that carry the full secret. */
export type ChatActionWithSecret = ChatAction & { secret: string };

export interface ChatActionInput {
  label: string;
  url: string;
  enabled?: boolean;
}

export const MAX_CHAT_ACTIONS = 3;

export const chatActionsApi = {
  list: async (brandId: string): Promise<ChatAction[]> =>
    (await apiClient.get<ChatAction[]>(`/brands/${brandId}/chat/actions`)).data,

  create: async (brandId: string, data: ChatActionInput): Promise<ChatActionWithSecret> =>
    (await apiClient.post<ChatActionWithSecret>(`/brands/${brandId}/chat/actions`, data)).data,

  update: async (brandId: string, id: string, data: Partial<ChatActionInput>): Promise<ChatAction> =>
    (await apiClient.patch<ChatAction>(`/brands/${brandId}/chat/actions/${id}`, data)).data,

  remove: async (brandId: string, id: string): Promise<void> => {
    await apiClient.delete(`/brands/${brandId}/chat/actions/${id}`);
  },

  rotateSecret: async (brandId: string, id: string): Promise<ChatActionWithSecret> =>
    (await apiClient.post<ChatActionWithSecret>(`/brands/${brandId}/chat/actions/${id}/rotate-secret`)).data,
};
