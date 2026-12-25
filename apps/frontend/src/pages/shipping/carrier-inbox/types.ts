export type ThreadStatus = 'OPEN' | 'PENDING_MERCHANT' | 'PENDING_CUSTOMER' | 'RESOLVED' | 'CLOSED';

export interface CarrierThread {
  id: string;
  companyId: string;
  providerKey: string;
  externalId: string;
  orderId?: string | null;
  shipmentId?: string | null;
  code?: string | null;
  subject?: string | null;
  status: ThreadStatus | string;
  lastMessageAt?: string | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CarrierMessage {
  id: string;
  ticketId: string;
  direction: 'INBOUND' | 'OUTBOUND';
  externalId: string;
  body: string;
  authorName?: string | null;
  sentAt?: string | null;
  createdAt: string;
}

export interface ThreadOrderContext {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  city?: string | null;
  governorate?: string | null;
  total?: string | number | null;
  currency?: string | null;
  createdAt?: string | null;
}

export interface ThreadShipmentContext {
  id: string;
  orderId?: string | null;
  status: string;
  trackingNumber?: string | null;
  carrierType?: string | null;
  destinationCity?: string | null;
  destinationGovernorate?: string | null;
  labelUrl?: string | null;
}

export interface ThreadDetail extends CarrierThread {
  messages: CarrierMessage[];
  order: ThreadOrderContext | null;
  shipment: ThreadShipmentContext | null;
}

export interface ThreadCapabilities {
  canReply: boolean;
  canSync: boolean;
  canClose: boolean;
  reason: string | null;
  /** Carrier support number when the carrier has no reply API. */
  supportContact?: { name: string | null; phone: string } | null;
}

export interface ProviderSummary {
  providerKey: string;
  count: number;
}

export interface ThreadsResponse {
  success: boolean;
  threads: CarrierThread[];
  total: number;
  hasMore: boolean;
  nextCursor: string | null;
  providers: ProviderSummary[];
  statuses?: string[];
}

export interface ThreadDetailResponse {
  success: boolean;
  thread: ThreadDetail;
  capabilities: ThreadCapabilities;
}

export interface AutonomousAgentOption {
  id: string;
  name: string;
  role?: string | null;
  templateSlug?: string | null;
}

export interface AgentSettings {
  enabled: boolean;
  autoReply: boolean;
  autoDiscover: boolean;
  autoReturns: boolean;
  autoShipmentConversations: boolean;
  autonomousAgentId?: string | null;
  autoReplyIntents: string[];
  maxPerRun: number;
  cancelMaxTotal?: number | null;
  cancelDailyLimit?: number | null;
}

export interface InboxFilters {
  status: string;
  search: string;
  unreadOnly: boolean;
  providerKey: string;
}

export interface ThreadsQuery {
  status: string;
  search: string;
  unreadOnly: boolean;
  providerKey: string;
  limit: number;
  cursor: string | null;
}
