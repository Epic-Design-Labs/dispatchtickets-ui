/** What a status means: drives the active list, SLA, resolver + survey, and auto-reopen. */
export type StatusCategory = 'open' | 'pending' | 'resolved' | 'closed';

export interface TicketStatusObject {
  id: string;
  brandId: string;
  name: string;
  key: string;
  color: string;
  description?: string | null;
  isSystem: boolean;
  isActive: boolean;
  category: StatusCategory;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStatusInput {
  name: string;
  key: string;
  color?: string;
  description?: string;
  category?: StatusCategory;
}

export interface UpdateStatusInput {
  name?: string;
  color?: string;
  description?: string;
  isActive?: boolean;
  category?: StatusCategory;
  sortOrder?: number;
}

export interface StatusWithCount extends TicketStatusObject {
  ticketCount: number;
}
