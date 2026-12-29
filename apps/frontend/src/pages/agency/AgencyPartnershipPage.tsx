import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  History,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { useAuth } from "../../hooks/useAuthSimple";
import { Button } from "../../components/ui/button";

type ModuleKey = "ads" | "orders_inventory" | "inbox" | "hr";
type LevelKey = "NONE" | "REPORT_ONLY" | "MANAGE" | "MANAGE_SPEND";

const MODULE_LABELS: Record<ModuleKey, { title: string; desc: string }> = {
  ads: {
    title: "الإعلانات والحملات",
    desc: "حسابات Meta/TikTok/Google الإعلانية، التقارير، والميزانيات",
  },
  orders_inventory: {
    title: "الأوردرات والمخزون",
    desc: "الطلبات، الشحن، المرتجعات، المنتجات، والمخزون",
  },
  inbox: {
    title: "رسائل العملاء والقنوات",
    desc: "صندوق الوارد الموحد، واتساب، ماسنجر، إنستجرام، وتليجرام",
  },
  hr: {
    title: "الموارد البشرية",
    desc: "الموظفون، الحضور والانصراف، والرواتب",
  },
};

const LEVEL_OPTIONS: { value: LevelKey; label: string }[] = [
  { value: "NONE", label: "بدون صلاحية" },
  { value: "REPORT_ONLY", label: "تقرير فقط" },
  { value: "MANAGE", label: "إدارة" },
  { value: "MANAGE_SPEND", label: "إدارة + صرف" },
];

export default function AgencyPartnershipPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const token = searchParams.get("token")?.trim() || null;
  const isDirectInvitePath = location.pathname === "/agency-partnership";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [inviteData, setInviteData] = useState<any>(null);
  const [inviteModules, setInviteModules] = useState<Record<ModuleKey, LevelKey>>({
    ads: "MANAGE",
    orders_inventory: "REPORT_ONLY",
    inbox: "REPORT_ONLY",
    hr: "NONE",
  });

  const [managedByAgency, setManagedByAgency] = useState<any>(null);
  const [incomingList, setIncomingList] = useState<any[]>([]);
  const [requestModuleDrafts, setRequestModuleDrafts] = useState<
    Record<string, Record<ModuleKey, LevelKey>>
  >({});
  const [activeModules, setActiveModules] = useState<Record<ModuleKey, LevelKey>>({
    ads: "NONE",
    orders_inventory: "NONE",
    inbox: "NONE",
    hr: "NONE",
  });
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setInviteError(null);

    if (token) {
      try {
        const res = await apiClient.get<{ success: boolean; data: any }>(
          `/agency-partnership/invite/${encodeURIComponent(token)}`,
        );
        const d = res.data?.data;
        setInviteData(d);
        if (d?.requestedModules) {
          setInviteModules(d.requestedModules);
        }
      } catch (err: any) {
        setInviteData(null);
        setInviteError(
          err?.response?.data?.message || "رابط دعوة الشراكة غير صالح أو منتهي الصلاحية",
        );
      }
    } else {
      setInviteData(null);
    }

    try {
      const inc = await apiClient.get<{ success: boolean; data: any }>(
        "/agency-partnership/incoming",
      );
      const incData = inc.data?.data || {};
      setManagedByAgency(incData.managedByAgency || null);
      const list = Array.isArray(incData.partnerships) ? incData.partnerships : [];
      setIncomingList(list);
      setRequestModuleDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (item?.id && !next[item.id] && item?.requestedModules) {
            next[item.id] = item.requestedModules;
          }
        }
        return next;
      });
      if (incData.managedByAgency?.approvedModules) {
        setActiveModules(incData.managedByAgency.approvedModules);
      }
      if (incData.managedByAgency?.partnershipId) {
        const auditRes = await apiClient.get<{ success: boolean; data: any[] }>(
          `/agency-partnership/${incData.managedByAgency.partnershipId}/audit?limit=40`,
        );
        setAuditLogs(Array.isArray(auditRes.data?.data) ? auditRes.data.data : []);
      } else {
        setAuditLogs([]);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "تعذر تحميل بيانات الشراكة");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleApproveInvite = async () => {
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiClient.post(`/agency-partnership/invite/${encodeURIComponent(token)}/approve`, {
        approvedModules: inviteModules,
      });
      await refreshUser();
      setSuccessMsg("تمت الموافقة وتفعيل الشراكة بنجاح!");
      navigate("/settings/agency-partnership", { replace: true });
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || "تعذر الموافقة على الشراكة");
    } finally {
      setSaving(false);
    }
  };

  const handleApproveRequest = async (reqItem: any) => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const chosenModules = requestModuleDrafts[reqItem.id] || reqItem.requestedModules;
      await apiClient.post(`/agency-partnership/${reqItem.id}/approve`, {
        agencyCompanyId: reqItem.agencyCompanyId,
        approvedModules: chosenModules,
      });
      await refreshUser();
      setSuccessMsg(`تمت الموافقة على شراكة وكالة ${reqItem.agencyName}`);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || "تعذر الموافقة على الطلب");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!managedByAgency?.partnershipId) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiClient.patch(`/agency-partnership/${managedByAgency.partnershipId}/permissions`, {
        approvedModules: activeModules,
      });
      await refreshUser();
      setSuccessMsg("تم تحديث صلاحيات الوكالة بنجاح");
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || "تعذر تحديث الصلاحيات");
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (partnershipId: string, agencyCompanyId?: string) => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiClient.post(`/agency-partnership/${partnershipId}/revoke`, {
        agencyCompanyId,
      });
      await refreshUser();
      setSuccessMsg("تم سحب الشراكة وإيقاف وصول الوكالة فوراً");
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || "تعذر سحب الشراكة");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center" dir="rtl">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">شراكات وإدارة الوكالات</h1>
          <p className="text-xs text-muted-foreground">
            تحكم كامل لصاحب الشركة في الموافقة على الوكالة، ضبط صلاحيات كل وحدة، مراجعة سجل التدقيق، أو السحب في أي وقت.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadData} disabled={saving}>
          <RefreshCw className="me-1.5 size-3.5" />
          تحديث
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      {isDirectInvitePath && !token && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/50 bg-amber-50/70 px-4 py-3.5 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Info className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <div className="font-bold">رابط الدعوة لا يحتوي على رمز الدعوة (Token)</div>
            <p className="text-xs leading-relaxed">
              إذا كنت تحاول فتح رابط دعوة من وكالة، يرجى فتح رابط الدعوة الكامل المتضمن لرمز التفعيل
              (<span className="font-mono" dir="ltr">?token=...</span>)، أو مراجعة طلبات الشراكة
              الواردة لشركتك في القائمة أدناه للموافقة أو الرفض مباشرة.
            </p>
          </div>
        </div>
      )}

      {token && inviteError && (
        <div className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3.5 text-sm text-destructive">
          <XCircle className="mt-0.5 size-5 shrink-0" />
          <div className="space-y-1">
            <div className="font-bold">تعذر فتح رابط دعوة الشراكة</div>
            <p className="text-xs leading-relaxed">{inviteError}</p>
          </div>
        </div>
      )}

      {token && inviteData && (
        <div className="space-y-4 rounded-2xl border border-indigo-400/50 bg-card p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                <ShieldCheck className="size-4" />
                دعوة شراكة وكالة
              </div>
              <h2 className="text-lg font-bold text-foreground">
                تطلب وكالة «{inviteData.agencyName}» ربط شركتك تحت إدارتها
              </h2>
              {inviteData.note && (
                <p className="text-xs text-muted-foreground">{inviteData.note}</p>
              )}
            </div>
          </div>

          {!inviteData.matchesCurrentCompany ? (
            <div className="rounded-lg border border-amber-400/50 bg-amber-50/70 p-3 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              هذه الدعوة موجهة لشركة أخرى ({inviteData.clientName || inviteData.clientCompanyId}). بدّل إلى الشركة المطلوبة أولاً للموافقة.
            </div>
          ) : inviteData.status === "ACTIVE" ? (
            <div className="rounded-lg border border-emerald-400/50 bg-emerald-50/70 p-3 text-xs text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
              هذه الشراكة مفعّلة بالفعل. يمكنك تعديل صلاحياتها من الأسفل.
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((modKey) => (
                  <div key={modKey} className="rounded-xl border border-border/70 p-3 space-y-2">
                    <div>
                      <div className="text-sm font-bold text-foreground">{MODULE_LABELS[modKey].title}</div>
                      <div className="text-[11px] text-muted-foreground">{MODULE_LABELS[modKey].desc}</div>
                    </div>
                    <select
                      value={inviteModules[modKey] || "NONE"}
                      onChange={(e) =>
                        setInviteModules((prev) => ({ ...prev, [modKey]: e.target.value as LevelKey }))
                      }
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                    >
                      {LEVEL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" onClick={handleApproveInvite} disabled={saving}>
                  <CheckCircle2 className="me-1.5 size-4" />
                  موافقة وتفعيل الشراكة بضغطة واحدة
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {managedByAgency && (
        <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-foreground">
                  الشركة تحت إدارة وكالة: {managedByAgency.agencyName}
                </div>
                <div className="text-xs text-muted-foreground">
                  مفعّلة منذ {managedByAgency.approvedAt ? new Date(managedByAgency.approvedAt).toLocaleDateString("ar-EG") : "—"}
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={saving}
              onClick={() => handleRevoke(managedByAgency.partnershipId, managedByAgency.agencyCompanyId)}
            >
              <XCircle className="me-1.5 size-4" />
              سحب الشراكة وإيقاف الوصول
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((modKey) => (
              <div key={modKey} className="rounded-xl border border-border/70 p-3 space-y-2">
                <div>
                  <div className="text-sm font-bold text-foreground">{MODULE_LABELS[modKey].title}</div>
                  <div className="text-[11px] text-muted-foreground">{MODULE_LABELS[modKey].desc}</div>
                </div>
                <select
                  value={activeModules[modKey] || "NONE"}
                  onChange={(e) =>
                    setActiveModules((prev) => ({ ...prev, [modKey]: e.target.value as LevelKey }))
                  }
                  className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  {LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button type="button" onClick={handleSavePermissions} disabled={saving}>
              حفظ تعديل الصلاحيات
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-500" />
            طلبات الشراكة الواردة
          </h2>
          {incomingList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                معلّقة: {incomingList.filter((r) => r.status === "PENDING").length}
              </span>
              <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold text-muted-foreground">
                منتهية/ملغاة: {incomingList.filter((r) => r.status === "EXPIRED" || r.status === "REVOKED").length}
              </span>
            </div>
          )}
        </div>

        {incomingList.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            لا توجد طلبات شراكة واردة لهذه الشركة حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-border/70">
            {incomingList.map((reqItem) => {
              const isPending = reqItem.status === "PENDING";
              const isExpired = reqItem.status === "EXPIRED" || reqItem.isExpired;
              const isActive = reqItem.status === "ACTIVE";
              const draftModules = requestModuleDrafts[reqItem.id] || reqItem.requestedModules || {};
              const statusBadge = isPending
                ? { label: "بانتظار موافقتك", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" }
                : isActive
                  ? { label: "مفعّلة", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" }
                  : isExpired
                    ? { label: "منتهية الصلاحية", cls: "bg-slate-500/15 text-slate-700 dark:text-slate-300" }
                    : { label: "مرفوضة / مسحوبة", cls: "bg-destructive/15 text-destructive" };

              return (
                <div key={reqItem.id} className="space-y-3 py-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground">{reqItem.agencyName}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      </div>
                      {reqItem.note && (
                        <p className="text-xs text-muted-foreground">{reqItem.note}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                        {reqItem.createdAt && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" />
                            أُرسل في {new Date(reqItem.createdAt).toLocaleDateString("ar-EG")}
                          </span>
                        )}
                        {reqItem.expiresAt && (isPending || isExpired) && (
                          <span>
                            {isExpired ? "انتهت الصلاحية في" : "صالح حتى"}{" "}
                            {new Date(reqItem.expiresAt).toLocaleDateString("ar-EG")}
                          </span>
                        )}
                      </div>
                      {!isPending && (
                        <div className="text-xs text-muted-foreground">
                          {Object.entries(reqItem.approvedModules || reqItem.requestedModules || {})
                            .filter(([, v]) => v !== "NONE")
                            .map(([k, v]) => `${MODULE_LABELS[k as ModuleKey]?.title || k}: ${LEVEL_OPTIONS.find((o) => o.value === v)?.label || v}`)
                            .join(" · ")}
                        </div>
                      )}
                    </div>

                    {isPending && (
                      <div className="flex items-center gap-2">
                        <Button type="button" size="sm" onClick={() => handleApproveRequest(reqItem)} disabled={saving}>
                          موافقة وتفعيل
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleRevoke(reqItem.id, reqItem.agencyCompanyId)}
                          disabled={saving}
                        >
                          رفض
                        </Button>
                      </div>
                    )}
                  </div>

                  {isPending && (
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {(Object.keys(MODULE_LABELS) as ModuleKey[]).map((modKey) => (
                        <label key={modKey} className="rounded-xl border border-border/70 p-2.5 space-y-1.5 block">
                          <div className="text-xs font-bold text-foreground">{MODULE_LABELS[modKey].title}</div>
                          <select
                            aria-label={`${reqItem.agencyName} - ${MODULE_LABELS[modKey].title}`}
                            value={draftModules[modKey] || "NONE"}
                            onChange={(e) =>
                              setRequestModuleDrafts((prev) => ({
                                ...prev,
                                [reqItem.id]: {
                                  ...(prev[reqItem.id] || reqItem.requestedModules || {}),
                                  [modKey]: e.target.value as LevelKey,
                                },
                              }))
                            }
                            className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                          >
                            {LEVEL_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
          <History className="size-4 text-primary" />
          سجل التدقيق الكامل لنشاط الوكالة داخل الشركة
        </h2>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-muted-foreground">لا توجد حركات مسجلة حتى الآن.</p>
        ) : (
          <div className="divide-y divide-border/60">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-foreground">{log.description}</div>
                  <div className="text-[11px] text-muted-foreground">
                    بواسطة: {log.actor?.name || "النظام"} {log.metadata?.path ? `· ${log.metadata.method || ""} ${log.metadata.path}` : ""}
                  </div>
                </div>
                <span className="text-[11px] text-muted-foreground font-mono" dir="ltr">
                  {new Date(log.createdAt).toLocaleString("ar-EG")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
