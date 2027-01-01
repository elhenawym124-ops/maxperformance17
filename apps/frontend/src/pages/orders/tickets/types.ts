export const TICKET_KINDS = [
  "EXCHANGE",
  "LATE",
  "DAMAGED",
  "RETURN",
  "COURIER",
  "MONEY",
  "OTHER",
] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];

export type TicketStatus = "NEW" | "WORKING" | "WAITING" | "SOLVED";

export const WAITING_FOR = ["CUSTOMER", "CARRIER", "WAREHOUSE"] as const;
export type WaitingFor = (typeof WAITING_FOR)[number];

export const TICKET_VIEWS = ["mine", "late", "waiting", "open", "solved"] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];

export interface TicketOrder {
  id: string;
  orderNumber: string;
  status: string;
  customStatusCode: string | null;
  total: string | number;
  currency: string | null;
  createdAt: string;
  customerName: string | null;
  customerPhone: string | null;
  trackingNumber: string | null;
  turboTrackingNumber: string | null;
}

export interface OrderTicket {
  id: string;
  number: number;
  orderId: string;
  kind: TicketKind;
  status: TicketStatus;
  waitingFor: WaitingFor | null;
  note: string | null;
  conversationId: string | null;
  assignedTo: string | null;
  assignedToName: string | null;
  dueAt: string;
  resolution: string | null;
  solvedAt: string | null;
  solvedByName: string | null;
  createdByName: string | null;
  createdAt: string;
  order: TicketOrder;
}

export type TicketLinkKind = "RETURN" | "EXCHANGE" | "CARRIER";

export interface TicketEvent {
  id: string;
  type: "CREATED" | "NOTE" | "STATUS" | "ASSIGNED" | "DUE" | "LINK" | "SOLVED" | "REOPENED";
  text: string | null;
  data: {
    status?: TicketStatus;
    waitingFor?: WaitingFor;
    dueAt?: string;
    kind?: TicketLinkKind;
    source?: string;
  } | null;
  actorName: string | null;
  createdAt: string;
}

/** The return, exchange order or carrier ticket started for a ticket, with where it stands now. */
export interface TicketLink {
  id: string;
  kind: TicketLinkKind;
  targetId: string;
  provider: string | null;
  label: string | null;
  state: string;
}

export interface TicketDetail {
  ticket: OrderTicket;
  events: TicketEvent[];
  links: TicketLink[];
  /** False: the person may read and add notes only. */
  canWork: boolean;
}

export interface TicketList {
  tickets: OrderTicket[];
  hasMore: boolean;
  counts: { mine: number; late: number; waiting: number; open: number };
}

export interface TicketPerson {
  id: string;
  name: string;
  role: string;
}

export interface NewTicket {
  /** Order id or order number. */
  orderRef: string;
  kind: TicketKind;
  note?: string;
  assignedTo?: string;
  source: "STAFF" | "CHAT";
  conversationId?: string;
}
