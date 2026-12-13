import { apiClient } from './client';

export interface McpConnection {
  id: string;
  createdAt: string;
  lastUsedAt: string | null;
  user: { id: string; name: string | null; email: string | null };
  /** The signed-in member's own connection. */
  mine: boolean;
}

export interface McpConnectionList {
  /** 'account' for owners/admins (everyone's), 'own' otherwise. Decided by the API. */
  scope: 'account' | 'own';
  connections: McpConnection[];
}

export const mcpConnectionsApi = {
  list: async (): Promise<McpConnectionList> => {
    const response = await apiClient.get<McpConnectionList>('/auth/mcp-connections');
    return response.data;
  },

  revoke: async (id: string): Promise<void> => {
    await apiClient.delete(`/auth/mcp-connections/${id}`);
  },
};
