import type { TFunction } from "i18next";
import { apiClient } from "../../../services/apiClient";
import { getStatusDisplay, type StatusDisplayInfo } from "../../../utils/statusRegistry";

export type ActorKind = "person" | "carrier" | "customer" | "rule" | "system";
export type FlagKey = "cancelled_shipped" | "cancelled_in_work" | "shortage_expired";
export type GroupKey =
  | "to_confirm" | "cancelled" | "shortage" | "on_hold" | "removed"
  | "other" | "returned" | "shipped" | "in_queue" | "never";
export type RowGroup = GroupKey | "inside";
export type GroupParam = "not_shipped" | GroupKey | "inside";
export type PeriodPreset = "today" | "yesterday" | "last7" | "last30" | "custom";

export interface ExitActor { name: string; kind: ActorKind }
export interface ExitMove { from: string | null; to: string; at: string; by: ExitActor; reason: string | null }
export interface ExitAttentionSummary { key: FlagKey; count: number }
export interface ExitGroupSummary { key: GroupKey; count: number; auto: number; byCustomer: number }
export interface ExitStageSummary { code: string; count: number }
export interface ExitActorSummary { key: string; name: string; kind: ActorKind; count: number }
export interface PreparationExitsPagination { total: number; page: number; limit: number; pages: number }

export interface PreparationExitRow {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  group: RowGroup;
  flag: FlagKey | null;
  early: boolean;
  customerAsked: boolean;
  wasPacked: boolean;
  fromStage: string | null;
  toStatus: string | null;
  at: string | null;
  by: ExitActor | null;
  reason: string | null;
  nowStatus: string;
  trackingNumber: string | null;
  canReturn: boolean;
  moves: ExitMove[];
}

export interface PreparationExitsResponse {
  inQueue: number;
  total: number;
  truncated: boolean;
  notShipped: number;
  shippedEarly: number;
  inside: number;
  attention: ExitAttentionSummary[];
  groups: ExitGroupSummary[];
  statusNames: Record<string, string>;
  stages: ExitStageSummary[];
  actors: ExitActorSummary[];
  rows: PreparationExitRow[];
  pagination: PreparationExitsPagination;
}

export interface PreparationExitsQueryParams {
  from?: string;
  to?: string;
  group?: GroupParam;
  flag?: FlagKey | "";
  early?: "1" | "";
  stage?: string;
  actor?: string;
  q?: string;
  page?: number;
  limit?: number;
  all?: "1";
}

export interface ReturnOrdersPayload {
  orderNumbers: string[];
  reason: string;
  customerAskedConfirmed: boolean;
}

export interface BulkStatusResultItem { id: string; success: boolean; error?: string }
export interface BulkStatusResponse {
  totalRequested: number;
  successCount: number;
  results: BulkStatusResultItem[];
}

export const DEFAULT_PAGE_LIMIT = 25;
export const MIN_SEARCH_LENGTH = 3;
export const FLAG_ORDER: readonly FlagKey[] = ["cancelled_shipped", "cancelled_in_work", "shortage_expired"];
export const GROUP_ORDER: readonly GroupKey[] = [
  "to_confirm", "cancelled", "shortage", "on_hold", "removed",
  "other", "returned", "shipped", "in_queue", "never",
];

const FLAG_KEY_SET: ReadonlySet<string> = new Set(FLAG_ORDER);
const GROUP_KEY_SET: ReadonlySet<string> = new Set(GROUP_ORDER);

const GROUP_LABEL_KEYS = {
  not_shipped: "preparationExits.groups.not_shipped",
  to_confirm: "preparationExits.groups.to_confirm",
  cancelled: "preparationExits.groups.cancelled",
  shortage: "preparationExits.groups.shortage",
  on_hold: "preparationExits.groups.on_hold",
  removed: "preparationExits.groups.removed",
  other: "preparationExits.groups.other",
  returned: "preparationExits.groups.returned",
  shipped: "preparationExits.groups.shipped",
  inside: "preparationExits.groups.inside",
  in_queue: "preparationExits.groups.in_queue",
  never: "preparationExits.groups.never",
} as const satisfies Record<GroupParam, string>;

const ATTENTION_LABEL_KEYS = {
  cancelled_shipped: "preparationExits.attention.cancelled_shipped",
  cancelled_in_work: "preparationExits.attention.cancelled_in_work",
  shortage_expired: "preparationExits.attention.shortage_expired",
} as const satisfies Record<FlagKey, string>;

export const isFlagKey = (value: string | null): value is FlagKey =>
  value !== null && FLAG_KEY_SET.has(value);
export const isGroupKey = (value: string | null): value is GroupKey =>
  value !== null && GROUP_KEY_SET.has(value);
export const isGroupParam = (value: string | null): value is GroupParam =>
  value === "not_shipped" || value === "inside" || isGroupKey(value);

export function sortGroups(groups: ExitGroupSummary[]): ExitGroupSummary[] {
  const rank = (key: GroupKey) => {
    const idx = GROUP_ORDER.indexOf(key);
    return idx === -1 ? GROUP_ORDER.length : idx;
  };
  return [...groups].sort((a, b) => rank(a.key) - rank(b.key));
}

export function getStatusInfo(code: string, names: Record<string, string> = {}): StatusDisplayInfo {
  const display = getStatusDisplay(code);
  const key = code.toUpperCase().trim();
  const custom = names[key] ?? names[key.replace(/\s+/g, "_")];
  return custom ? { ...display, label: custom } : display;
}

export const getGroupLabel = (group: GroupParam, t: TFunction): string => t(GROUP_LABEL_KEYS[group]);
export const getAttentionLabel = (flag: FlagKey, t: TFunction): string => t(ATTENTION_LABEL_KEYS[flag]);

export function getRowDestination(row: PreparationExitRow, names: Record<string, string>, t: TFunction): string {
  return row.group === "inside" && row.toStatus
    ? getStatusInfo(row.toStatus, names).label
    : getGroupLabel(row.group, t);
}

/** Exact status shown under a group name when a group holds multiple statuses. */
export function getExactStatus(row: PreparationExitRow, names: Record<string, string> = {}): string | null {
  const sameThing: readonly RowGroup[] = ["to_confirm", "cancelled", "shortage", "inside"];
  if (!row.toStatus || sameThing.includes(row.group)) return null;
  return getStatusInfo(row.toStatus, names).label;
}

export function getRowBadgeText(row: PreparationExitRow, t: TFunction): string {
  const labels: string[] = [];
  if (row.flag === "cancelled_shipped") labels.push(t("preparationExits.badges.shippedAnyway"));
  if (row.early && row.group === "shipped") labels.push(t("preparationExits.badges.shippedEarly"));
  return labels.join(" · ");
}

export function getActorDisplay(actor: ExitActor | null, t: TFunction): { label: string; isAuto: boolean } {
  if (!actor) return { label: "—", isAuto: false };
  switch (actor.kind) {
    case "person": return { label: actor.name || "—", isAuto: false };
    case "carrier": return { label: actor.name || "—", isAuto: true };
    case "customer": return { label: t("preparationExits.actors.customer"), isAuto: false };
    case "rule": return { label: t("preparationExits.actors.rule"), isAuto: false };
    case "system": return { label: t("preparationExits.actors.system"), isAuto: false };
  }
}

export function getServerErrorMessage(error: unknown): string | null {
  if (error && typeof error === "object" && "response" in error) {
    const response = (error as { response?: unknown }).response;
    if (response && typeof response === "object" && "data" in response) {
      const data = (response as { data?: unknown }).data;
      if (data && typeof data === "object") {
        const rec = data as Record<string, unknown>;
        if (typeof rec["message"] === "string" && rec["message"].trim()) return rec["message"].trim();
        if (typeof rec["error"] === "string" && rec["error"].trim()) return rec["error"].trim();
      }
    }
  }
  return error instanceof Error && error.message.trim() ? error.message.trim() : null;
}

export {
  detectPreset, formatExitDateTime, getOrderDetailsPath, getPrepQueueSearchPath,
  getPresetRange, isLocalDateString, toLocalDateString,
} from "./exitsDates";

export async function fetchPreparationExits(
  params: PreparationExitsQueryParams,
  signal?: AbortSignal,
): Promise<PreparationExitsResponse> {
  const cleanParams: Record<string, string | number> = {};
  const trimmedQ = params.q?.trim() ?? "";
  if (trimmedQ) {
    cleanParams["q"] = trimmedQ;
  } else {
    if (params.from) cleanParams["from"] = params.from;
    if (params.to) cleanParams["to"] = params.to;
    if (params.flag) {
      cleanParams["flag"] = params.flag;
    } else {
      cleanParams["group"] = params.group ?? "not_shipped";
      if (params.early === "1") cleanParams["early"] = "1";
    }
    if (params.stage) cleanParams["stage"] = params.stage;
    if (params.actor) cleanParams["actor"] = params.actor;
  }
  if (params.all === "1") {
    cleanParams["all"] = "1";
  } else {
    cleanParams["page"] = params.page ?? 1;
    cleanParams["limit"] = params.limit ?? DEFAULT_PAGE_LIMIT;
  }
  const response = await apiClient.get<{ data: PreparationExitsResponse }>(
    "/orders-new/preparation/exits",
    { params: cleanParams, signal },
  );
  return response.data.data;
}

export interface CancelReasonCount { label: string; count: number }
export interface MonthlyCancels {
  month: string;
  preparation: {
    total: number; stopped: number; rejected: number; waiting: number; shippedAnyway: number;
    reasons: CancelReasonCount[];
  };
  whatsapp: {
    asked: number; changed: number; postponed: number; kept: number; cancelled: number;
    reasons: CancelReasonCount[];
  };
}

export async function fetchMonthlyCancels(month: string, signal?: AbortSignal): Promise<MonthlyCancels> {
  const response = await apiClient.get<{ data: MonthlyCancels }>(
    "/orders-new/preparation/exits/cancels",
    { params: { month }, signal },
  );
  return response.data.data;
}

export async function returnOrdersToPreparation(payload: ReturnOrdersPayload): Promise<BulkStatusResponse> {
  const response = await apiClient.post<{ data: BulkStatusResponse }>(
    "/orders-new/preparation/exits/return",
    payload,
  );
  return response.data.data;
}
