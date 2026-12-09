export type ActivityTone =
  | "create"
  | "update"
  | "delete"
  | "money"
  | "sync"
  | "data"
  | "approval"
  | string;

export interface AgencyActivityItem {
  id: string;
  action: string;
  label: string;
  tone: ActivityTone;
  description: string;
  clientId?: string | null;
  clientName?: string | null;
  userName?: string | null;
  at: string;
  source?: "log" | "legacy";
  meta?: Record<string, unknown>;
}

export interface AgencyActivityStats {
  total: number;
  today: number;
  week: number;
  clients: number;
}

export interface AgencyActivityActionOption {
  key: string;
  label: string;
  tone: string;
}

export type DatePreset = "ALL" | "TODAY" | "7DAYS" | "30DAYS";

export const DATE_PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: "ALL", label: "الكل" },
  { key: "TODAY", label: "اليوم" },
  { key: "7DAYS", label: "٧ أيام" },
  { key: "30DAYS", label: "٣٠ يوم" },
];

/** مدى تاريخي للـ preset — الفلترة على السيرفر. */
export function presetRange(preset: DatePreset): { from?: string; to?: string } {
  const now = new Date();
  if (preset === "TODAY") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return { from: start.toISOString(), to: now.toISOString() };
  }
  if (preset === "7DAYS") {
    return { from: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(), to: now.toISOString() };
  }
  if (preset === "30DAYS") {
    return { from: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(), to: now.toISOString() };
  }
  return {};
}
