export type BatchState =
  | "READY"
  | "REPRINT"
  | "WAITING"
  | "HELD"
  | "CANCELLED"
  | "PULLED"
  | "MOVED"
  | "OUT";

export interface Batch {
  id: string;
  number: number;
  createdAt: string;
  createdByName: string | null;
  today: boolean;
  total: number;
  counts: Record<BatchState, number>;
}

export interface BatchPiece {
  op: "return";
  name: string;
  color: string | null;
  size: string | null;
  image: string | null;
  quantity: number;
}

export interface BatchOrder {
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  state: BatchState;
  handedAt: string | null;
  pieces: BatchPiece[];
}

export type ScanVerdict = "OK" | "STOP" | "ALREADY";
export type ScanReason =
  | "CANCELLED"
  | "WAITING"
  | "REPRINT"
  | "HELD"
  | "NOT_CONFIRMED"
  | "OLD_WAYBILL"
  | "NOT_FOUND"
  | "HANDED"
  | "OUT";

export interface ScanResult {
  verdict: ScanVerdict;
  reason: ScanReason | null;
  order: { orderNumber: string; customerName: string | null } | null;
  batchNumber: number | null;
  handedAt: string | null;
  handedToday: number;
}

export interface BatchesData {
  enabled: boolean;
  batches: Batch[];
}
