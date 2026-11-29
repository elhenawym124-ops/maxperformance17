export interface StatusAlertEvents {
  newOrder: boolean;
  statusChange: boolean;
}

export interface StatusAlertMessageFields {
  items: boolean;
  totals: boolean;
  address: boolean;
  payment: boolean;
  orderLink: boolean;
}

export interface OrderAlertLogEntry {
  id: string;
  channel: 'whatsapp' | 'telegram';
  recipient: string;
  recipientName?: string | null;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  reason?: string | null;
  eventType?: string | null;
  orderId?: string | null;
  createdAt?: string | null;
}
