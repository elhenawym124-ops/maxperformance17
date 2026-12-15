import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, Layers, Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { Button } from "../../../components/ui/button";
import { Badge } from "../../../components/ui/badge";
import { PlatformEscalationInspector } from "./PlatformEscalationInspector";
import {
  CATEGORY_LABELS,
  GroupedDemandItem,
  PlatformEscalationItem,
  STATUS_META,
  SummaryCounts,
} from "./types";

const STATUS_FILTERS = [
  { key: "ALL", label: "الكل" },
  { key: "confirmed_for_devs", label: "مؤكد للمطورين" },
  { key: "submitted", label: "بانتظار التقييم" },
  { key: "answered", label: "تم الرد" },
  { key: "shipped", label: "تم الإطلاق" },
  { key: "rejected", label: "مغلق" },
] as const;

export default function SuperAdminPlatformEscalationsPage() {
  const [items, setItems] = useState<PlatformEscalationItem[]>([]);
  const [grouped, setGrouped] = useState<GroupedDemandItem[]>([]);
  const [summary, setSummary] = useState<SummaryCounts>({
    total: 0,
    submitted: 0,
    answered: 0,
    confirmed_for_devs: 0,
    shipped: 0,
    rejected: 0,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"tickets" | "grouped">("tickets");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<string>("");

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get<{
        success: boolean;
        data?: { items: PlatformEscalationItem[]; summary: SummaryCounts; grouped: GroupedDemandItem[] };
      }>("/super-admin/ai/platform-escalations", {
        params: {
          status: statusFilter !== "ALL" ? statusFilter : undefined,
          search: searchQuery.trim() || undefined,
          grouped: "true",
        },
      });
      if (data?.success && data.data) {
        const list = data.data.items || [];
        setItems(list);
        setGrouped(data.data.grouped || []);
        if (data.data.summary) setSummary(data.data.summary);
        setSelectedId((prev) => (prev && list.some((i) => i.id === prev) ? prev : list[0]?.id || null));
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "تعذر تحميل طلبات المنصة");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) || items[0] || null,
    [items, selectedId]
  );

  useEffect(() => {
    setReplyDraft(selected?.platform_reply || "");
  }, [selected?.id, selected?.platform_reply]);

  const handleRetriage = async (id: string) => {
    setBusyId(id);
    try {
      const { data } = await apiClient.post<{ success: boolean }>(
        `/super-admin/ai/platform-escalations/${encodeURIComponent(id)}/triage`
      );
      if (data?.success) {
        toast.success("تم إعادة التقييم عبر السوبر أدمن إيجنت");
        await fetchList();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "فشل تشغيل التقييم الذكي");
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (id: string, nextStatus: string) => {
    setBusyId(id);
    try {
      const { data } = await apiClient.patch<{ success: boolean }>(
        `/super-admin/ai/platform-escalations/${encodeURIComponent(id)}`,
        { status: nextStatus, platformReply: replyDraft.trim() || undefined }
      );
      if (data?.success) {
        toast.success("تم حفظ القرار وسيتم إبلاغ التاجر في أول رد من وكيله");
        await fetchList();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "تعذر حفظ القرار");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-card border border-border/70 rounded-xl overflow-hidden" dir="rtl">
      <div className="border-b border-border/70 px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline" className="font-mono tabular-nums">الإجمالي: {summary.total}</Badge>
            <Badge variant="outline" className="border-persimmon/40 bg-persimmon-tint text-persimmon-hover font-mono tabular-nums">
              للمطورين: {summary.confirmed_for_devs}
            </Badge>
            <Badge variant="outline" className="border-success/40 text-success font-mono tabular-nums">
              تم الرد: {summary.answered}
            </Badge>
            <Badge variant="outline" className="border-primary/40 text-primary font-mono tabular-nums">
              تم الإطلاق: {summary.shipped}
            </Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={viewMode === "tickets" ? "default" : "outline"}
              className="h-7 text-xs gap-1"
              onClick={() => setViewMode("tickets")}
            >
              <Bot className="size-3.5" />
              الطلبات
            </Button>
            <Button
              size="sm"
              variant={viewMode === "grouped" ? "default" : "outline"}
              className="h-7 text-xs gap-1"
              onClick={() => setViewMode("grouped")}
            >
              <Layers className="size-3.5" />
              تجميع الطلبات ({grouped.length})
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={fetchList} disabled={loading}>
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-2.5 py-1 rounded-md text-xs shrink-0 border transition cursor-pointer ${
                  statusFilter === f.key
                    ? "bg-primary text-primary-foreground border-primary font-semibold"
                    : "bg-background text-muted-foreground border-border/70 hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="size-3.5 absolute start-2.5 top-2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالعنوان أو الأداة..."
              className="w-full h-7.5 ps-8 pe-2.5 rounded-md border border-border/70 bg-background text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      {viewMode === "grouped" ? (
        <div className="flex-1 overflow-y-auto divide-y divide-border/60">
          {grouped.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">لا توجد طلبات مجمعة حتى الآن.</div>
          ) : (
            grouped.map((g) => (
              <div key={g.dedup_key} className="p-3.5 flex flex-wrap items-center justify-between gap-2 hover:bg-muted/30">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{g.title}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {CATEGORY_LABELS[g.category] || g.category}
                    </Badge>
                  </div>
                  {g.failed_tool && <span className="text-[11px] font-mono text-muted-foreground">{g.failed_tool}</span>}
                </div>
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                  <Badge variant="outline">{g.companies_count} متجر</Badge>
                  <Badge variant="outline">{g.total_occurrences} تكرار</Badge>
                  <span className={`px-2 py-0.5 rounded border text-[11px] ${STATUS_META[g.latest_status]?.tone || ""}`}>
                    {STATUS_META[g.latest_status]?.label || g.latest_status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-border/70">
          <div className="lg:col-span-5 overflow-y-auto divide-y divide-border/60">
            {loading && items.length === 0 ? (
              <div className="p-8 flex items-center justify-center">
                <Loader2 className="size-5 animate-spin text-primary" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">لا توجد طلبات مطابقة للفلتر الحالي.</div>
            ) : (
              items.map((item) => {
                const st = STATUS_META[item.status] || { label: item.status, tone: "" };
                const active = selected?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-start p-3 transition cursor-pointer ${
                      active ? "bg-primary/5 border-s-2 border-s-primary" : "hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-foreground line-clamp-1">{item.title}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${st.tone}`}>{st.label}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{item.companyName || item.company_id}</span>
                      <span>·</span>
                      <span>{item.agent_name || item.agent_role || "وكيل"}</span>
                      <span>·</span>
                      <span>{CATEGORY_LABELS[item.category] || item.category}</span>
                      {item.occurrences_count > 1 && (
                        <span className="font-mono tabular-nums text-accent">×{item.occurrences_count}</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          <div className="lg:col-span-7 min-h-0 flex flex-col">
            <PlatformEscalationInspector
              selected={selected}
              busyId={busyId}
              replyDraft={replyDraft}
              onReplyDraftChange={setReplyDraft}
              onRetriage={handleRetriage}
              onDecision={handleDecision}
            />
          </div>
        </div>
      )}
    </div>
  );
}
