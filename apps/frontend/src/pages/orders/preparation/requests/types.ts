export type PrepRequestType = "CANCEL" | "EDIT";
export type PrepRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export type PrepRequestChange =
  | {
      op: "return" | "remove" | "add";
      name: string;
      color: string | null;
      size: string | null;
      image: string | null;
      quantity: number;
    }
  | { op: "paper"; text?: string; label?: string; from?: string | null; to?: string | null };

export interface PrepRequestCarrier {
  action: "cancel" | "update";
  state: "none" | "confirmed" | "by_hand" | "too_late" | "failed" | "done_by_hand";
  error?: string | null;
}

export interface PrepRequest {
  id: string;
  orderId: string;
  type: PrepRequestType;
  status: PrepRequestStatus;
  source: "STAFF" | "CUSTOMER" | "SYSTEM";
  stage: string | null;
  reason: string | null;
  changes: PrepRequestChange[];
  requestedBy: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectCode: string | null;
  rejectReason: string | null;
  rejectNote: string | null;
  carrier: PrepRequestCarrier | null;
  createdAt: string;
  updatedAt: string;
  order: {
    id: string;
    orderNumber: string;
    customerName: string | null;
    stage: string;
    printCount: number;
    handedAt: string | null;
  };
}

export interface PrepRequestsData {
  enabled: boolean;
  reasons: { CANCEL: Record<string, string>; EDIT: Record<string, string> };
  requests: PrepRequest[];
}

export interface PreparationRequestEvent {
  id: string;
  orderId: string;
  orderNumber: string;
  type: PrepRequestType;
  status: PrepRequestStatus;
  requestedBy: string | null;
  rejectReason: string | null;
}

export interface RejectInput {
  id: string;
  version: string;
  code: string;
  note?: string;
}

export const EMPTY_REQUESTS: PrepRequestsData = {
  enabled: false,
  reasons: { CANCEL: {}, EDIT: {} },
  requests: [],
};
