import React, { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, History, Link2, Plus, ShieldCheck, XCircle } from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { useAuth } from "../../../hooks/useAuthSimple";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";

type ModuleKey = "ads" | "orders_inventory" | "inbox" | "hr";
type LevelKey = "NONE" | "REPORT_ONLY" | "MANAGE" | "MANAGE_SPEND";

const MODULE_LABELS: Record<ModuleKey, string> = {
  ads: "الإعلانات",
  orders_inventory: "الأوردرات والمخزون",
  inbox: "الرسايل والقنوات",
  hr: "الموارد البشرية",
};

const LEVEL_LABELS: Record<LevelKey, string> = {
  NONE: "بدون",
  REPORT_ONLY: "تقرير فقط",
  MANAGE: "إدارة",
  MANAGE_SPEND: "إدارة + صرف",
};

export const AgencyPartnershipsSection: React.FC<{ onRefreshClients?: () => void }> = ({
  onRefreshClients,
}) => {
  const { switchCompany } = useAuth();
  const [partnerships, setPartnerships] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [targetIdentifier, setTargetIdentifier] = useState("");
  const [note, setNote] = useState("");
  const [modules, setModules] = useState<Record<ModuleKey, LevelKey>>({
    ads: "MANAGE",
    orders_inventory: "REPORT_ONLY",
    inbox: "REPORT_ONLY",
    hr: "NONE",
  });
  const [feedback, setFeedback] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<{ partnershipId: string; rows: any[] } | null>(null);

  const fetchPartnerships = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ success: boolean; data: any[] }>("/agency/partnerships");
      setPartnerships(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPartnerships();
  }, [fetchPartnerships]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiClient.post<{ success: boolean; data: any }>("/agency/partnerships", {
        targetCompanyIdentifier: targetIdentifier.trim() || null,
        requestedModules: modules,
        note: note.trim() || undefined,
      });
      const created = res.data?.data;
      setTargetIdentifier("");
      setNote("");
      setShowForm(false);
      setFeedback(
        created?.inviteUrl
          ? `تم إنشاء طلب الشراكة. رابط الموافقة للعميل: ${created.inviteUrl}`
          : "تم إرسال طلب الشراكة بنجاح",
      );
      await fetchPartnerships();
      onRefreshClients?.();
    } catch (err: any) {
      setFeedback(err?.response?.data?.message || "تعذر إرسال طلب الشراكة");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await apiClient.post(`/agency/partnerships/${id}/revoke`, {});
      await fetchPartnerships();
      onRefreshClients?.();
    } catch {
      // ignore
    }
  };

  const handleOpenAudit = async (partnershipId: string) => {
    try {
      const res = await apiClient.get<{ success: boolean; data: any[] }>(
        `/agency/partnerships/${partnershipId}/audit?limit=25`,
      );
      setAuditLogs({ partnershipId, rows: Array.isArray(res.data?.data) ? res.data.data : [] });
    } catch {
      setAuditLogs({ partnershipId, rows: [] });
    }
  };

  return (
    <div className="mt-6 space-y-3 rounded-2xl border border-border/70 bg-card p-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-indigo-600" />
          <div>
            <h3 className="text-sm font-bold text-foreground">شراكات إدارة الشركات (Managed Companies)</h3>
            <p className="text-[11px] text-muted-foreground">
              أرسل طلب شراكة أو رابط دعوة لصاحب الشركة ليوافق بضغطة واحدة مع تحديد صلاحيات كل وحدة.
            </p>
          </div>
        </div>
        <Button type="button" size="sm" onClick={() => setShowForm((v) => !v)}>
          <Plus className="me-1 size-3.5" />
          طلب شراكة جديد
        </Button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-indigo-400/40 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200 break-all">
          {feedback}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={targetIdentifier}
              onChange={(e) => setTargetIdentifier(e.target.value)}
              placeholder="اسم الشركة أو الكود أو الإيميل (أو اتركه فارغاً لرابط عام)"
              className="h-9 text-xs"
            />
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="رسالة قصيرة لصاحب الشركة (اختياري)"
              className="h-9 text-xs"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((modKey) => (
              <label key={modKey} className="space-y-1 text-[11px] font-semibold text-foreground">
                <span>{MODULE_LABELS[modKey]}</span>
                <select
                  value={modules[modKey]}
                  onChange={(e) =>
                    setModules((prev) => ({ ...prev, [modKey]: e.target.value as LevelKey }))
                  }
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {(Object.keys(LEVEL_LABELS) as LevelKey[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {LEVEL_LABELS[lvl]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>
              إلغاء
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              <Link2 className="me-1 size-3.5" />
              إرسال الطلب وتوليد الرابط
            </Button>
          </div>
        </form>
      )}

      {loading && partnerships.length === 0 ? (
        <p className="text-xs text-muted-foreground">جاري تحميل الشراكات...</p>
      ) : partnerships.length === 0 ? (
        <p className="text-xs text-muted-foreground">لا توجد طلبات شراكة مسجلة بعد.</p>
      ) : (
        <div className="divide-y divide-border/60">
          {partnerships.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground">
                    {p.clientName || "دعوة مفتوحة بانتظار قبول العميل"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      p.status === "ACTIVE"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : p.status === "REVOKED"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {p.status === "ACTIVE" ? "مفعّلة" : p.status === "REVOKED" ? "مسحوبة" : "بانتظار الموافقة"}
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {Object.entries(p.approvedModules || p.requestedModules || {})
                    .filter(([, v]) => v !== "NONE")
                    .map(([k, v]) => `${MODULE_LABELS[k as ModuleKey] || k}: ${LEVEL_LABELS[v as LevelKey] || v}`)
                    .join(" · ")}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {p.status === "PENDING" && p.inviteUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(p.inviteUrl);
                      setFeedback(`تم نسخ رابط الدعوة: ${p.inviteUrl}`);
                    }}
                  >
                    <Copy className="me-1 size-3" />
                    نسخ رابط الموافقة
                  </Button>
                )}
                {p.status === "ACTIVE" && p.clientCompanyId && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => switchCompany(p.clientCompanyId)}
                  >
                    <ExternalLink className="me-1 size-3" />
                    فتح مساحة الشركة
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={() => handleOpenAudit(p.id)}>
                  <History className="me-1 size-3" />
                  التدقيق
                </Button>
                {p.status !== "REVOKED" && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => handleRevoke(p.id)}>
                    <XCircle className="size-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {auditLogs && (
        <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>سجل تدقيق الشراكة</span>
            <button type="button" onClick={() => setAuditLogs(null)} className="text-muted-foreground hover:text-foreground">
              إغلاق
            </button>
          </div>
          {auditLogs.rows.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">لا توجد حركات مسجلة.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-border/50 text-[11px]">
              {auditLogs.rows.map((r) => (
                <div key={r.id} className="flex justify-between gap-2 py-1.5">
                  <span>{r.description} ({r.actor?.name || "النظام"})</span>
                  <span className="text-muted-foreground font-mono" dir="ltr">
                    {new Date(r.createdAt).toLocaleString("ar-EG")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
