import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Clock, MessageCircle, RefreshCw, X } from "lucide-react";
import { tryApiFetch } from "../types";

type FollowUpStatus = "PENDING" | "SENT" | "CANCELLED" | "FAILED";
type StatusFilter = "ALL" | FollowUpStatus;

interface FollowUpItem {
  id: string; recipientName?: string | null; recipientPhone?: string | null;
  content?: string | null; status: string; scheduledAt?: string | null;
}
interface FollowUpCounts {
  pending: number; sent: number; cancelled: number; failed: number; total: number;
}
interface FollowUpsData {
  items: FollowUpItem[]; counts: FollowUpCounts; total: number;
}

const EMPTY_COUNTS: FollowUpCounts = { pending: 0, sent: 0, cancelled: 0, failed: 0, total: 0 };

const FILTERS: Array<[StatusFilter, string, keyof FollowUpCounts]> = [
  ["ALL", "الكل", "total"],
  ["PENDING", "قادم", "pending"],
  ["SENT", "اتبعت", "sent"],
  ["CANCELLED", "اتلغى", "cancelled"],
  ["FAILED", "فشل", "failed"],
];

const STATUS_META: Record<FollowUpStatus, { label: string; className: string }> = {
  PENDING: { label: "قادم", className: "bg-primary/10 text-primary border-primary/20" },
  SENT: { label: "اتبعت", className: "bg-success/10 text-success border-success/20" },
  CANCELLED: { label: "اتلغى", className: "bg-muted text-muted-foreground border-border/70" },
  FAILED: { label: "فشل", className: "bg-destructive/10 text-destructive border-destructive/20" },
};

const arabicUnit = (n: number, one: string, two: string, many: string): string =>
  n === 1 ? one : n === 2 ? two : `${n} ${many}`;

const formatRelative = (iso?: string | null): string => {
  if (!iso) return "-";
  const at = new Date(iso).getTime();
  if (!Number.isFinite(at)) return "-";
  const diff = Math.round((at - Date.now()) / 60000);
  const minutes = Math.abs(diff);
  if (minutes < 1) return "الآن";
  const value =
    minutes < 60 ? arabicUnit(minutes, "دقيقة", "دقيقتين", "دقائق")
    : minutes < 1440 ? arabicUnit(Math.round(minutes / 60), "ساعة", "ساعتين", "ساعات")
    : arabicUnit(Math.round(minutes / 1440), "يوم", "يومين", "أيام");
  return diff >= 0 ? `بعد ${value}` : `فات ${value}`;
};

const formatAbsolute = (iso?: string | null): string => {
  if (!iso) return "-";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("ar-EG");
};

interface AgentFollowUpsSectionProps {
  agentId?: string;
  agentSlug?: string | null;
}

export const AgentFollowUpsSection: React.FC<AgentFollowUpsSectionProps> = ({
  agentId = "",
  agentSlug = null,
}) => {
  const [items, setItems] = useState<FollowUpItem[]>([]);
  const [counts, setCounts] = useState<FollowUpCounts>(EMPTY_COUNTS);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!agentId && !agentSlug) {
      setItems([]); setCounts(EMPTY_COUNTS); setFailed(false); setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({ status: filter, limit: "50", offset: "0" });
    if (agentId) params.set("agentId", agentId);
    if (agentSlug) params.set("agentSlug", agentSlug);
    const res = await tryApiFetch<{ success: boolean; data: FollowUpsData }>(
      `/agent-automation/followups?${params.toString()}`,
    );
    if (res?.data && Array.isArray(res.data.items)) {
      setItems(res.data.items);
      setCounts(res.data.counts || EMPTY_COUNTS);
    } else {
      setFailed(true);
    }
    setLoading(false);
  }, [agentId, agentSlug, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCancel = async (item: FollowUpItem) => {
    if (cancellingId || !window.confirm("إلغاء المتابعة المجدولة؟")) return;
    setCancellingId(item.id);
    setCancelError(null);
    const res = await tryApiFetch(`/agent-automation/followups/${encodeURIComponent(item.id)}/cancel`, {
      method: "POST",
    });
    setCancellingId(null);
    if (!res) setCancelError("تعذر إلغاء المتابعة");
    await load();
  };

  if (!agentId && !agentSlug) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b border-border/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageCircle className="size-4 text-primary" /> المتابعات
        </h4>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {FILTERS.map(([key, label, countKey]) => (
            <button
              key={key} type="button" aria-pressed={filter === key}
              onClick={() => { setCancelError(null); setFilter(key); }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] transition-colors ${filter === key ? "border-primary bg-primary/10 font-medium text-primary" : "border-border/70 text-muted-foreground hover:bg-muted/40"}`}
            >
              {label} <span className="tabular-nums opacity-80">{counts[countKey]}</span>
            </button>
          ))}
        </div>
      </div>

      {cancelError && (
        <div className="flex items-center gap-2 border-b border-border/70 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">
          <AlertCircle className="size-3.5 shrink-0" />
          <span>{cancelError}</span>
        </div>
      )}

      {loading ? (
        <div className="divide-y divide-border/70">
          {[0, 1, 2].map((i) => (
            <div key={i} className="animate-pulse space-y-2 px-4 py-3">
              <div className="h-3 w-32 rounded bg-muted/60" />
              <div className="h-2.5 w-3/4 rounded bg-muted/40" />
            </div>
          ))}
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <AlertCircle className="size-6 text-destructive" />
          <p className="text-xs text-muted-foreground">تعذر تحميل المتابعات.</p>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/40">
            <RefreshCw className="size-3.5" /> إعادة المحاولة
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <MessageCircle className="size-8 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            {filter === "ALL" ? "مفيش متابعات مجدولة من الوكيل" : "مفيش متابعات بالحالة المختارة"}
          </p>
          {filter === "ALL" && (
            <p className="text-xs text-muted-foreground">بتتجدول تلقائيًا لما العميل يطلب موعد أو تفاصيل.</p>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border/70">
          {items.map((item) => {
            const meta = STATUS_META[item.status as FollowUpStatus];
            return (
              <div key={item.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.recipientName || item.recipientPhone || "عميل"}
                    </span>
                    {item.recipientName && item.recipientPhone && (
                      <span dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">{item.recipientPhone}</span>
                    )}
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta?.className || "border-border/70 bg-muted text-muted-foreground"}`}>
                      {meta?.label || item.status}
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{item.content || "—"}</p>
                  <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                    <Clock className="size-3 shrink-0" />
                    <span className="tabular-nums" title={formatAbsolute(item.scheduledAt)}>
                      {formatRelative(item.scheduledAt)}
                    </span>
                    <span className="hidden truncate tabular-nums sm:inline">{formatAbsolute(item.scheduledAt)}</span>
                  </div>
                </div>
                {item.status === "PENDING" && (
                  <button
                    type="button" onClick={() => void handleCancel(item)} disabled={cancellingId === item.id}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
                  >
                    {cancellingId === item.id ? <RefreshCw className="size-3 animate-spin" /> : <X className="size-3" />} إلغاء
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
