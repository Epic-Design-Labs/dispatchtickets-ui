import { Contact } from './contact';
import { Category } from './category';
import { Tag } from './tag';
import { TicketStatusObject } from './status';

// Legacy status key type (for backwards compatibility)
export type TicketStatusKey = 'open' | 'pending' | 'resolved' | 'closed' | 'spam' | string | null;
// Keep TicketStatus as an alias for backwards compatibility
export type TicketStatus = TicketStatusKey;
export type TicketPriority = 'low' | 'normal' | 'medium' | 'high' | 'urgent' | null;
export type TicketSource = 'api' | 'email' | 'slack' | 'sms' | 'web' | 'chat' | 'live' | 'other';
export type CloseReason = 'no_response' | 'out_of_scope' | 'customer_left' | 'duplicate';

export const CLOSE_REASONS: { value: CloseReason; label: string }[] = [
  { value: 'no_response', label: 'No Response' },
  { value: 'out_of_scope', label: 'Out of Scope' },
  { value: 'customer_left', label: 'Contact Left' },
  { value: 'duplicate', label: 'Duplicate' },
];

export interface Ticket {
  id: string;
  brandId: string;
  ticketNumber: number;  // Sequential number for public ID (e.g., 1001)
  title: string;
  body?: string;
  status: TicketStatus;  // Status key (e.g., 'open', 'pending')
  statusId?: string | null;  // Reference to TicketStatus
  statusRef?: TicketStatusObject | null;  // Full status object
  closeReason?: CloseReason | null;  // Reason for closing (only when status=closed)
  priority: TicketPriority;
  source: TicketSource;
  sourceId?: string;
  sourceData?: Record<string, unknown>;
  assigneeId?: string;
  customerId?: string;
  customer?: Contact;
  /** Who the ticket is for. Can differ from the contact's own company. */
  companyId?: string | null;
  company?: { id: string; name: string } | null;
  /** Copied on every customer email about this ticket. Email only. */
  cc?: string[];
  categoryId?: string | null;
  category?: Category | null;
  tags?: Tag[];
  links?: string[];
  customFields?: Record<string, unknown>;
  /** Snapshot from the brand's context endpoint (Core B). */
  enrichment?: { sections: Array<{ title: string; fields: Array<{ label: string; value: string; href?: string; status?: 'ok' | 'warn' | 'error' | 'neutral' }> }> } | null;
  enrichedAt?: string | null;
  metadata?: Record<string, unknown>;
  createdBy?: string;
  commentCount?: number;
  attachmentCount?: number;
  dueAt?: string | null;
  isSpam?: boolean;
  /**
   * The inbound email's DMARC verdict: 'fail' when the sender's domain disowned it,
   * null when unknown or not email. Never 'pass' (api/src/modules/email/sender-auth.ts).
   */
  senderAuth?: 'fail' | 'pass' | null;
  /** Computed by the API on every message (tickets/reply-state.ts). */
  lastSpeaker?: 'customer' | 'agent' | null;
  /** When the customer started waiting; null when nobody is. */
  awaitingReplySince?: string | null;
  /** Escalations sent for this wait: 0 none, 1 warning (amber), 2 critical (red). */
  awaitingReplyLevel?: number;
  /** Set when an agent turned this chat into an email ticket. */
  chatConvertedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WatcherInput {
  memberId: string;
  memberEmail: string;
  memberName?: string;
}

export interface CreateTicketInput {
  title: string;
  body?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  source?: TicketSource;
  assigneeId?: string;
  customFields?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  dueAt?: string;
  notifyCustomer?: boolean;
  watchers?: WatcherInput[];
  attachmentIds?: string[];
  cc?: string[];
}

export interface UpdateTicketInput {
  title?: string;
  body?: string;
  status?: TicketStatus;
  closeReason?: CloseReason;
  priority?: TicketPriority;
  assigneeId?: string | null;
  /**
   * Claim rather than assign: the API puts the "nobody holds it" test in the
   * UPDATE's own WHERE and answers 409 { error: 'already_assigned', assigneeId }
   * when someone else got there first. Needs an assigneeId to claim for.
   */
  ifUnassigned?: boolean;
  categoryId?: string | null;
  companyId?: string | null;
  tags?: string[];
  customFields?: Record<string, unknown>;
  dueAt?: string | null;
  isSpam?: boolean;
  cc?: string[];
}

export interface TicketFilters {
  status?: string;
  priority?: string;
  assigneeId?: string;
  customerId?: string;
  companyId?: string;
  categoryId?: string;
  tagIds?: string[];
  source?: TicketSource;
  search?: string;
  cursor?: string;
  limit?: number;
  isSpam?: boolean;
  /** Chats turned into tickets (true) or still live (false). */
  chatConverted?: boolean;
  sort?: string;
  order?: 'asc' | 'desc';
}

// Dashboard types for cross-brand tickets
export interface DashboardTicketFilters extends TicketFilters {
  brandIds?: string[];
  /** A brand group: only its brands (the API intersects with the member's access). */
  groupId?: string;
  customerId?: string;
}

export interface BrandInfo {
  id: string;
  name: string;
  slug: string;
  ticketPrefix: string;
  iconUrl?: string;
}

export interface DashboardTicket extends Ticket {
  brand: BrandInfo;
}

export interface BrandStats {
  name: string;
  prefix: string;
  total: number;
  open: number;
  pending: number;
}

export interface ResponseMetrics {
  avgFirstResponseMinutes: number | null;
  avgResolutionMinutes: number | null;
  ticketsWithResponse: number;
  ticketsResolved: number;
}

export interface DashboardStats {
  total: number;
  open: number;
  pending: number;
  resolved: number;
  closed: number;
  byBrand: Record<string, BrandStats>;
  responseMetrics?: ResponseMetrics;
}

export interface TrendDataPoint {
  date: string;
  created: number;
  resolved: number;
}

export interface TicketTrends {
  data: TrendDataPoint[];
  period: {
    start: string;
    end: string;
  };
}
