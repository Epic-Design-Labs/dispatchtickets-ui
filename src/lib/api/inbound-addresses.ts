import { apiClient } from './client';

export type InboundAddressStatus = 'receiving' | 'quiet' | 'never';

export interface InboundAddressHealth {
  address: string;
  status: InboundAddressStatus;
  lastReceivedAt: string | null;
  receivedLast30Days: number;
}

export interface InboundAddressReport {
  /** The ws_ address everything forwards to */
  dispatchAddress: string;
  addresses: InboundAddressHealth[];
  /** Addresses mail arrived at in the last 30 days that aren't listed */
  unlisted: Array<{ address: string; lastReceivedAt: string; receivedLast30Days: number }>;
  quietAfterDays: number;
}

export const inboundAddressesApi = {
  health: async (brandId: string): Promise<InboundAddressReport> => {
    const response = await apiClient.get<InboundAddressReport>(`/brands/${brandId}/inbound-addresses`);
    return response.data;
  },
};
