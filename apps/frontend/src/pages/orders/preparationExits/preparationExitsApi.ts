import type { TFunction } from "i18next";
import { apiClient } from "../../../services/apiClient";
import { getStatusDisplay, registerCustomStatuses } from "../../../utils/statusRegistry";

export type ActorKind = "person" | "carrier" | "customer" | "rule" | "system";

export type GroupKey =
  | "to_confirm"
  | "cancelled"
  | "shortage"
  | "on_hold"
  | "removed"
  | "other"
  | "returned"
  | "shipped"
  | "in_queue"
  | "never";

export type PeriodPreset = "today" | "yesterday" | "last7" | "last30" | "custom";

export interface ExitActor {
  name: string;
  kind: ActorKind;
}

export interface ExitMove {
  from: string | null;
  to: string;
  at: string;
  by: ExitActor;
  reason: string | null;
}

export interface PreparationExitRow {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  group: GroupKey;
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

export interface ExitGroupSummary {
  key: GroupKey;
  count: number;
  auto: number;
}

export interface ExitStageSummary {
  code: string;
  count: number;
}

export interface ExitActorSummary {
  key: string;
  name: string;
  kind: ActorKind;
  count: number;
}

export interface PreparationExitsPagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface PreparationExitsResponse {
  inQueue: number;
  total: number;
  truncated: boolean;
  customStatuses: { code: string; name: string }[];
  groups: ExitGroupSummary[];
  stages: ExitStageSummary[];
  actors: ExitActorSummary[];
  rows: PreparationExitRow[];
  pagination: PreparationExitsPagination;
}

export interface PreparationExitsQueryParams {
  from?: string;
  to?: string;
  group?: GroupKey | "";
  stage?: string;
  actor?: string;
  q?: string;
  page?: number;
  limit?: number;
  all?: "1";
}

export interface BulkStatusResultItem {
  id: string;
  success: boolean;
  error?: string;
}

export interface BulkStatusResponse {
  totalRequested: number;
  successCount: number;
  results: BulkStatusResultItem[];
}

export const DEFAULT_PAGE_LIMIT = 25;
export const MIN_SEARCH_LENGTH = 3;

export const GROUP_ORDER: readonly GroupKey[] = [
  "to_confirm",
  "cancelled",
  "shortage",
  "on_hold",
  "removed",
  "other",
  "returned",
  "shipped",
  "in_queue",
  "never",
];

const GROUP_KEY_SET: ReadonlySet<string> = new Set(GROUP_ORDER);

export function isGroupKey(value: string | null): value is GroupKey {
  return value !== null && GROUP_KEY_SET.has(value);
}

export function sortGroups(groups: ExitGroupSummary[]): ExitGroupSummary[] {
  const rank = (key: GroupKey) => {
    const idx = GROUP_ORDER.indexOf(key);
    return idx === -1 ? GROUP_ORDER.length : idx;
  };
  return [...groups].sort((a, b) => rank(a.key) - rank(b.key));
}

export function getGroupLabel(group: GroupKey, t: TFunction): string {
  switch (group) {
    case "to_confirm":
      return t("preparationExits.groups.to_confirm");
    case "cancelled":
      return t("preparationExits.groups.cancelled");
    case "shortage":
      return t("preparationExits.groups.shortage");
    case "on_hold":
      return t("preparationExits.groups.on_hold");
    case "removed":
      return t("preparationExits.groups.removed");
    case "other":
      return t("preparationExits.groups.other");
    case "returned":
      return t("preparationExits.groups.returned");
    case "shipped":
      return t("preparationExits.groups.shipped");
    case "in_queue":
      return t("preparationExits.groups.in_queue");
    case "never":
      return t("preparationExits.groups.never");
  }
}

/** The exact status under a group name, only for groups that hold more than one. */
export function getExactStatus(row: PreparationExitRow): string | null {
  const sameThing: GroupKey[] = ["to_confirm", "cancelled", "shortage"];
  if (!row.toStatus || sameThing.includes(row.group)) return null;
  return getStatusDisplay(row.toStatus).label;
}

export function getActorDisplay(
  actor: ExitActor | null,
  t: TFunction,
): { label: string; isAuto: boolean } {
  if (!actor) return { label: "—", isAuto: false };
  switch (actor.kind) {
    case "person":
      return { label: actor.name || "—", isAuto: false };
    case "carrier":
      return { label: actor.name || "—", isAuto: true };
    case "customer":
      return { label: t("preparationExits.actors.customer"), isAuto: false };
    case "rule":
      return { label: t("preparationExits.actors.rule"), isAuto: false };
    case "system":
      return { label: t("preparationExits.actors.system"), isAuto: false };
  }
}

export function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isLocalDateString(value: string | null): value is string {
  return value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function addLocalDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

export function getPresetRange(
  preset: Exclude<PeriodPreset, "custom">,
  now: Date = new Date(),
): { from: string; to: string } {
  const today = toLocalDateString(now);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = toLocalDateString(addLocalDays(now, -1));
      return { from: y, to: y };
    }
    case "last7":
      return { from: toLocalDateString(addLocalDays(now, -6)), to: today };
    case "last30":
      return { from: toLocalDateString(addLocalDays(now, -29)), to: today };
  }
}

export function detectPreset(
  from: string,
  to: string,
  now: Date = new Date(),
): PeriodPreset {
  const presets: readonly Exclude<PeriodPreset, "custom">[] = [
    "today",
    "yesterday",
    "last7",
    "last30",
  ];
  for (const preset of presets) {
    const range = getPresetRange(preset, now);
    if (range.from === from && range.to === to) return preset;
  }
  return "custom";
}

export function formatExitDateTime(iso: string | null, lang?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const locale = lang?.startsWith("en") ? "en-US" : "ar-EG-u-nu-latn";
  const includeYear = date.getFullYear() !== new Date().getFullYear();
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    ...(includeYear ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function getOrderDetailsPath(orderNumber: string): string {
  return `/orders/${encodeURIComponent(orderNumber)}`;
}

export function getPrepQueueSearchPath(orderNumber: string): string {
  return `/orders/preparation?search=${encodeURIComponent(orderNumber)}`;
}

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
    if (params.group) cleanParams["group"] = params.group;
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
  registerCustomStatuses(response.data.data.customStatuses);
  return response.data.data;
}

export async function returnOrdersToPreparation(
  orderIds: string[],
  notes: string,
): Promise<BulkStatusResponse> {
  const response = await apiClient.post<{ data: BulkStatusResponse }>(
    "/orders-new/bulk/status",
    { orderIds, status: "CONFIRMED", notes },
  );
  return response.data.data;
}
