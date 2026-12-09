import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, Clock, MessageCircle, RefreshCw, Settings, X } from "lucide-react";
import { tryApiFetch } from "../types";

type FollowUpStatus = "PENDING" | "PENDING_APPROVAL" | "SENT" | "CANCELLED" | "FAILED";
type StatusFilter = "ALL" | FollowUpStatus;

interface FollowUpItem {
  id: string; recipientName?: string | null; recipientPhone?: string | null;
  content?: string | null; status: string; scheduledAt?: string | null;
}
interface FollowUpCounts {
  pending: number; sent: number; cancelled: number; failed: number; pendingApproval: number; total: number;
}
interface FollowUpsData { items: FollowUpItem[]; counts: FollowUpCounts; total: number; }

type ApprovalMode = "auto" | "approve" | "suggest";
interface FollowUpPolicy { enabled: boolean; dailyCap: number; maxDelayMinutes: number; approvalMode: ApprovalMode; }
interface PolicyData { policy: FollowUpPolicy; limits: { dailyCapMin: number; dailyCapMax: number; maxDelayMax: number }; }

const EMPTY_COUNTS: FollowUpCounts = { pending: 0, sent: 0, cancelled: 0, failed: 0, pendingApproval: 0, total: 0 };

const FILTERS: Array<[StatusFilter, string, keyof FollowUpCounts]> = [
  ["ALL", "الكل", "total"],
  ["PENDING", "قادم", "pending"],
  ["PENDING_APPROVAL", "بانتظار الموافقة", "pendingApproval"],
  ["SENT", "اتبعت", "sent"],
  ["CANCELLED", "اتلغى", "cancelled"],
  ["FAILED", "فشل", "failed"],
];

const STATUS_META: Record<FollowUpStatus, { label: string; className: string }> = {
  PENDING: { label: "قادم", className: "bg-primary/10 text-primary border-primary/20" },
  PENDING_APPROVAL: { label: "بانتظار الموافقة", className: "bg-warning/10 text-warning border-warning/20" },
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

const FIELD_CLASS = "w-full rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs tabular-nums text-foreground outline-none focus:border-primary/50";

const PolicyPanel: React.FC<{ agentId: string; agentSlug: string | null }> = ({ agentId, agentSlug }) => {
  const [policy, setPolicy] = useState<FollowUpPolicy | null>(null);
  const [baseline, setBaseline] = useState<FollowUpPolicy | null>(null);
  const [limits, setLimits] = useState<PolicyData["limits"] | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (agentId) params.set("agentId", agentId);
    if (agentSlug) params.set("agentSlug", agentSlug);
    void (async () => {
      const res = await tryApiFetch<{ success: boolean; data: PolicyData }>(`/agent-automation/followups/policy?${params.toString()}`);
      if (!res?.data?.policy) { setNotice({ ok: false, text: "تعذر تحميل السياسة" }); return; }
      setPolicy(res.data.policy); setBaseline(res.data.policy); setLimits(res.data.limits);
    })();
  }, [agentId, agentSlug]);

  const dirty = !!policy && !!baseline && JSON.stringify(policy) !== JSON.stringify(baseline);
  const update = (patch: Partial<FollowUpPolicy>) => setPolicy((prev) => (prev ? { ...prev, ...patch } : prev));

  const save = async () => {
    if (!policy || !dirty || saving) return;
    setSaving(true); setNotice(null);
    const res = await tryApiFetch<{ success: boolean; data: { policy: FollowUpPolicy } }>("/agent-automation/followups/policy", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, agentSlug, enabled: policy.enabled, dailyCap: policy.dailyCap, maxDelayMinutes: policy.maxDelayMinutes, approvalMode: policy.approvalMode }),
    });
    setSaving(false);
    if (!res?.data?.policy) { setNotice({ ok: false, text: "تعذر الحفظ — راجع القيم" }); return; }
    setPolicy(res.data.policy); setBaseline(res.data.policy); setNotice({ ok: true, text: "اتحفظ" });
  };

  if (!policy) return <div className="border-b border-border/70 px-4 py-3 text-[11px] text-muted-foreground">{notice?.text || "جارٍ تحميل السياسة"}</div>;

  return (
    <div className="space-y-3 border-b border-border/70 bg-muted/20 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center justify-between gap-2 text-xs text-foreground sm:justify-start">المتابعات مسموحة
          <input type="checkbox" checked={policy.enabled} onChange={(e) => update({ enabled: e.target.checked })} className="size-4 accent-primary" />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground"><span>حد يومي</span>
          <input type="number" dir="ltr" className={FIELD_CLASS} min={limits?.dailyCapMin ?? 1} max={limits?.dailyCapMax ?? 10} value={policy.dailyCap} onChange={(e) => update({ dailyCap: Number(e.target.value) })} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground"><span>أقصى تأخير (دقيقة)</span>
          <input type="number" dir="ltr" className={FIELD_CLASS} min={5} max={limits?.maxDelayMax ?? 1440} value={policy.maxDelayMinutes} onChange={(e) => update({ maxDelayMinutes: Number(e.target.value) })} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground"><span>وضع الإرسال</span>
          <select className={FIELD_CLASS} value={policy.approvalMode} onChange={(e) => update({ approvalMode: e.target.value as ApprovalMode })}>
            <option value="auto">تلقائي</option><option value="approve">بموافقة</option><option value="suggest">اقتراح فقط</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">الافتراضي: 3/يوم · 24 ساعة · تلقائي</p>
        <div className="flex items-center gap-2">
          {notice && <span className={`text-[11px] ${notice.ok ? "text-success" : "text-destructive"}`}>{notice.text}</span>}
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50">
            {saving && <RefreshCw className="size-3 animate-spin" />} حفظ
          </button>
        </div>
      </div>
    </div>
  );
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);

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
      setCounts({ ...EMPTY_COUNTS, ...(res.data.counts || {}) });
    } else {
      setFailed(true);
    }
    setLoading(false);
  }, [agentId, agentSlug, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCancel = async (item: FollowUpItem) => {
    if (busyId || !window.confirm("إلغاء المتابعة المجدولة؟")) return;
    setBusyId(item.id);
    setActionError(null);
    const res = await tryApiFetch(`/agent-automation/followups/${encodeURIComponent(item.id)}/cancel`, {
      method: "POST",
    });
    setBusyId(null);
    if (!res) setActionError("تعذر إلغاء المتابعة");
    await load();
  };

  const handleAction = async (item: FollowUpItem, action: "approve" | "reject") => {
    if (busyId) return;
    if (action === "reject" && !window.confirm("رفض المتابعة؟")) return;
    setBusyId(item.id);
    setActionError(null);
    const res = await tryApiFetch(`/agent-automation/followups/${encodeURIComponent(item.id)}/${action}`, {
      method: "POST",
    });
    setBusyId(null);
    if (!res) setActionError("تعذر التنفيذ — يمكن اتغيرت حالة المتابعة");
    await load();
  };

  if (!agentId && !agentSlug) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b border-border/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageCircle className="size-4 text-primary" /> المتابعات
        </h4>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {FILTERS.map(([key, label, countKey]) => (
              <button
                key={key} type="button" aria-pressed={filter === key}
                onClick={() => { setActionError(null); setFilter(key); }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] transition-colors ${filter === key ? "border-primary bg-primary/10 font-medium text-primary" : "border-border/70 text-muted-foreground hover:bg-muted/40"}`}
              >
                {label} <span className="tabular-nums opacity-80">{counts[countKey]}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPolicyOpen((open) => !open)} aria-expanded={policyOpen} aria-label="إعدادات المتابعة" className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${policyOpen ? "border-primary bg-primary/10 text-primary" : "border-border/70 text-muted-foreground hover:bg-muted/40"}`}>
            <Settings className="size-3.5" />
          </button>
        </div>
      </div>

      {policyOpen && <PolicyPanel agentId={agentId} agentSlug={agentSlug} />}

      {actionError && (
        <div className="flex items-center gap-2 border-b border-border/70 bg-destructive/5 px-4 py-2 text-[11px] text-destructive">
          <AlertCircle className="size-3.5 shrink-0" />
          <span>{actionError}</span>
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
                    type="button" onClick={() => void handleCancel(item)} disabled={busyId === item.id}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
                  >
                    {busyId === item.id ? <RefreshCw className="size-3 animate-spin" /> : <X className="size-3" />} إلغاء
                  </button>
                )}
                {item.status === "PENDING_APPROVAL" && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button" onClick={() => void handleAction(item, "approve")} disabled={busyId === item.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-success/40 px-2.5 py-1 text-[11px] text-success transition-colors hover:bg-success/10 disabled:opacity-50"
                    >
                      {busyId === item.id ? <RefreshCw className="size-3 animate-spin" /> : <Check className="size-3" />} موافقة
                    </button>
                    <button
                      type="button" onClick={() => void handleAction(item, "reject")} disabled={busyId === item.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
                    >
                      <X className="size-3" /> رفض
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
