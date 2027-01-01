import { DISABLED_STATE, type PreparationRequestsState } from "./context";
import type { PrepRequest } from "./types";

export const makeRequest = (over: Partial<PrepRequest> = {}): PrepRequest => ({
  id: "r1",
  orderId: "o1",
  type: "CANCEL",
  status: "PENDING",
  source: "STAFF",
  stage: "PREPARING",
  reason: "العميل غير رأيه",
  changes: [
    { op: "return", name: "حذاء", color: "أسود", size: "38", image: null, quantity: 2 },
    { op: "paper", label: "العنوان", from: "أ", to: "ب" },
  ],
  requestedBy: "u1",
  requestedByName: "منى",
  decidedByName: null,
  decidedAt: null,
  rejectCode: null,
  rejectReason: null,
  rejectNote: null,
  carrier: null,
  createdAt: "2027-01-01T08:00:00.000Z",
  updatedAt: "2027-01-01T08:05:00.000Z",
  order: { id: "o1", orderNumber: "1001", customerName: "سارة", stage: "PREPARING", printCount: 1, handedAt: null },
  ...over,
});

export const makeState = (over: Partial<PreparationRequestsState> = {}): PreparationRequestsState => {
  const requests = over.requests ?? [makeRequest()];
  const pending = requests.filter((r) => r.status === "PENDING");
  return {
    ...DISABLED_STATE,
    enabled: true,
    reasons: { CANCEL: { NO_STOCK: "مفيش مخزون" }, EDIT: {} },
    requests,
    pending,
    pendingByOrder: new Map(pending.map((r) => [r.order.orderNumber, r])),
    approve: jest.fn().mockResolvedValue(true),
    reject: jest.fn().mockResolvedValue(true),
    ...over,
  };
};

