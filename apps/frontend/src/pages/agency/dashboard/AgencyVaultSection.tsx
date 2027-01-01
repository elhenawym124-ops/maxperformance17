import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { apiClient } from "../../../services/apiClient";
import type { AgencyClient } from "./types";

interface VaultEntry {
  id: string;
  clientId: string | null;
  clientName: string | null;
  scope: "AGENCY" | "CLIENT";
  label: string;
  credentialType: string;
  credentialTypeLabel?: string;
  username?: string | null;
  targetUrl?: string | null;
  secretMasked: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED" | "FAILED" | string;
  expiresAt?: string | null;
  usageCount: number;
  lastUsedAt?: string | null;
  lastUsedBy?: string | null;
  lastUsedPurpose?: string | null;
  lastError?: string | null;
  lastErrorAt?: string | null;
  createdAt?: string | null;
}

interface VaultRequest {
  id: string;
  clientId: string | null;
  clientName: string | null;
  scope: "AGENCY" | "CLIENT";
  label: string;
  credentialType: string;
  credentialTypeLabel?: string;
  reason?: string | null;
  requestedByAgent?: string | null;
  status: string;
  createdAt?: string | null;
}

const CREDENTIAL_TYPE_OPTIONS = [
  { value: "META_ACCESS_TOKEN", label: "توكن Meta Ads (Access Token)" },
  { value: "PASSWORD", label: "كلمة مرور" },
  { value: "ACCOUNT_LOGIN", label: "بيانات دخول حساب موقع" },
  { value: "API_KEY", label: "مفتاح API" },
  { value: "OTHER", label: "اعتماد آخر" },
];

const STATUS_META: Record<string, { label: string; className: string }> = {
  ACTIVE: {
    label: "نشط",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  FAILED: {
    label: "فشل التحقق",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  EXPIRED: {
    label: "منتهي الصلاحية",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  REVOKED: {
    label: "مُبطل",
    className: "border-border bg-muted text-muted-foreground",
  },
};

function getInitialVaultRequestParam(): string | null {
  try {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("vaultRequest");
  } catch {
    return null;
  }
}

function formatDateAr(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

interface AgencyVaultSectionProps {
  clients?: AgencyClient[];
}

export const AgencyVaultSection: React.FC<AgencyVaultSectionProps> = ({ clients = [] }) => {
  const [credentials, setCredentials] = useState<VaultEntry[]>([]);
  const [requests, setRequests] = useState<VaultRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [credentialType, setCredentialType] = useState("META_ACCESS_TOKEN");
  const [scopeClientId, setScopeClientId] = useState<string>("__AGENCY__");
  const [username, setUsername] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const requestedIdFromUrl = useMemo(() => getInitialVaultRequestParam(), []);

  const loadVault = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get("/agency/vault", {
        _skipErrorToast: true,
      } as any);
      if (res?.data?.success && res.data.data) {
        const nextCreds = Array.isArray(res.data.data.credentials) ? res.data.data.credentials : [];
        const nextReqs = Array.isArray(res.data.data.requests) ? res.data.data.requests : [];
        setCredentials(nextCreds);
        setRequests(nextReqs);
        if (requestedIdFromUrl) {
          const hit = nextReqs.find((r: VaultRequest) => r.id === requestedIdFromUrl);
          if (hit) {
            setActiveRequestId(hit.id);
            setLabel(hit.label || "");
            setCredentialType(hit.credentialType || "META_ACCESS_TOKEN");
            setScopeClientId(hit.clientId || "__AGENCY__");
            setFormOpen(true);
          }
        }
      }
    } catch {
      // صامت لو الخزنة غير متاحة أو أثناء اختبارات بدون backend
    } finally {
      setLoading(false);
    }
  }, [requestedIdFromUrl]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const resetForm = () => {
    setActiveRequestId(null);
    setLabel("");
    setCredentialType("META_ACCESS_TOKEN");
    setScopeClientId("__AGENCY__");
    setUsername("");
    setTargetUrl("");
    setSecret("");
    setExpiresAt("");
    setFormOpen(false);
  };

  const handleFulfillRequest = (req: VaultRequest) => {
    setActiveRequestId(req.id);
    setLabel(req.label || "");
    setCredentialType(req.credentialType || "META_ACCESS_TOKEN");
    setScopeClientId(req.clientId || "__AGENCY__");
    setSecret("");
    setFormOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!label.trim()) {
      toast.error("اكتب الاسم المرجعي للاعتماد أولاً");
      return;
    }
    if (secret.trim().length < 4) {
      toast.error("أدخل قيمة التوكن أو كلمة المرور (4 أحرف على الأقل)");
      return;
    }

    const selectedClient =
      scopeClientId && scopeClientId !== "__AGENCY__"
        ? clients.find((c) => c.id === scopeClientId) || null
        : null;

    try {
      setSubmitting(true);
      const res = await apiClient.post("/agency/vault", {
        label: label.trim(),
        credentialType,
        secret: secret.trim(),
        clientId: selectedClient ? selectedClient.id : null,
        clientName: selectedClient ? selectedClient.name : null,
        username: username.trim() || null,
        targetUrl: targetUrl.trim() || null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        requestId: activeRequestId || null,
      });
      if (res?.data?.success) {
        toast.success("تم حفظ الاعتماد مشفّرًا داخل خزنة الوكالة");
        resetForm();
        await loadVault();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر حفظ الاعتماد في الخزنة");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (entry: VaultEntry) => {
    try {
      setRevokingId(entry.id);
      const res = await apiClient.post(`/agency/vault/${encodeURIComponent(entry.id)}/revoke`, {
        reason: "إبطال يدوي من شاشة خزنة الاعتمادات",
      });
      if (res?.data?.success) {
        toast.success(`تم إبطال الاعتماد "${entry.label}"`);
        await loadVault();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر إبطال الاعتماد");
    } finally {
      setRevokingId(null);
    }
  };

  const handleCancelRequest = async (req: VaultRequest) => {
    try {
      const res = await apiClient.delete(`/agency/vault/requests/${encodeURIComponent(req.id)}`);
      if (res?.data?.success) {
        toast.success("تم إلغاء طلب الاعتماد");
        if (activeRequestId === req.id) setActiveRequestId(null);
        await loadVault();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر إلغاء الطلب");
    }
  };

  return (
    <section id="agency-vault" className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
            <ShieldCheck className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[13px] font-bold text-foreground">خزنة الاعتمادات الآمنة للوكلاء</h2>
            <p className="text-[11px] text-muted-foreground">
              احفظ توكنات Meta وكلمات المرور مشفّرة (AES-256-GCM) ليستخدمها الوكيل داخليًا دون لصقها في الشات.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant={formOpen ? "outline" : "default"}
          onClick={() => (formOpen ? resetForm() : setFormOpen(true))}
          className="h-8 gap-1.5 text-[12px] font-bold"
        >
          {formOpen ? <X className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
          {formOpen ? "إغلاق النموذج" : "إضافة اعتماد مشفّر"}
        </Button>
      </div>

      {/* طلبات الاعتماد المعلّقة من الوكلاء */}
      {requests.length > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-[12px] font-bold text-foreground">
            طلبات إدخال آمن معلّقة من الوكلاء ({requests.length})
          </p>
          {requests.map((req) => {
            const isHighlighted = req.id === requestedIdFromUrl || req.id === activeRequestId;
            return (
              <div
                key={req.id}
                className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                  isHighlighted
                    ? "border-primary bg-primary/5"
                    : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KeyRound className="size-3.5 text-primary" aria-hidden="true" />
                    <span className="text-[12px] font-bold text-foreground">{req.label}</span>
                    <span className="rounded bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {req.credentialTypeLabel || req.credentialType}
                    </span>
                    <span className="rounded bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {req.clientName ? `للعميل: ${req.clientName}` : "للوكالة كلها"}
                    </span>
                  </div>
                  {req.reason && (
                    <p className="text-[11px] text-muted-foreground">{req.reason}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleFulfillRequest(req)}
                    className="h-8 text-[11px] font-bold"
                  >
                    إدخال الاعتماد بأمان
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleCancelRequest(req)}
                    className="h-8 text-[11px] text-muted-foreground"
                  >
                    تجاهل
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* نموذج إدخال اعتماد مشفّر */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mb-4 space-y-3 rounded-lg border border-primary/30 bg-background p-3.5"
        >
          <div className="flex items-center gap-2 text-[12px] font-bold text-primary">
            <Lock className="size-3.5" aria-hidden="true" />
            <span>
              {activeRequestId
                ? "استجابة آمنة لطلب الوكيل — القيمة تُشفّر فور الحفظ ولا تُكشف في الشات"
                : "إضافة اعتماد مشفّر جديد"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="vault-label" className="text-[12px] font-bold">
                الاسم المرجعي
              </Label>
              <Input
                id="vault-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="مثال: توكن BM الخاص بالوكالة"
                className="h-9 bg-card text-[12px]"
                maxLength={120}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="vault-type" className="text-[12px] font-bold">
                نوع الاعتماد
              </Label>
              <Select value={credentialType} onValueChange={setCredentialType}>
                <SelectTrigger id="vault-type" className="h-9 bg-card text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CREDENTIAL_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="vault-scope" className="text-[12px] font-bold">
                نطاق الاستخدام
              </Label>
              <Select value={scopeClientId} onValueChange={setScopeClientId}>
                <SelectTrigger id="vault-scope" className="h-9 bg-card text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__AGENCY__">للوكالة كلها (عام)</SelectItem>
                  {clients.map((cl) => (
                    <SelectItem key={cl.id} value={cl.id}>
                      عميل: {cl.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="vault-expires" className="text-[12px] font-bold">
                تاريخ انتهاء الصلاحية (اختياري)
              </Label>
              <Input
                id="vault-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="h-9 bg-card text-[12px]"
              />
            </div>

            {(credentialType === "ACCOUNT_LOGIN" || credentialType === "PASSWORD") && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="vault-username" className="text-[12px] font-bold">
                    اسم المستخدم أو البريد (اختياري)
                  </Label>
                  <Input
                    id="vault-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="user@domain.com"
                    className="h-9 bg-card text-[12px]"
                    dir="ltr"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="vault-url" className="text-[12px] font-bold">
                    رابط الموقع أو اللوحة (اختياري)
                  </Label>
                  <Input
                    id="vault-url"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    placeholder="https://business.facebook.com"
                    className="h-9 bg-card text-[12px]"
                    dir="ltr"
                  />
                </div>
              </>
            )}

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="vault-secret" className="text-[12px] font-bold">
                قيمة التوكن أو كلمة المرور (مشفّر بالكامل)
              </Label>
              <Input
                id="vault-secret"
                type="password"
                autoComplete="new-password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="الصق الـ Access Token أو كلمة المرور هنا بأمان..."
                className="h-9 bg-card font-mono text-[12px]"
                dir="ltr"
                required
              />
              <p className="text-[11px] text-muted-foreground">
                لا يمكن عرض القيمة الكاملة بعد الحفظ — ستظهر مقنّعة فقط وتُستخدم تلقائيًا في أدوات الوكالة والربط الإعلاني.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={resetForm} className="h-8 text-[12px]">
              إلغاء
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="h-8 gap-1.5 text-[12px] font-bold">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {submitting ? "جارٍ التشفير والحفظ…" : "تشفير وحفظ في الخزنة"}
            </Button>
          </div>
        </form>
      )}

      {/* قائمة الاعتمادات المحفوظة (مقنّعة فقط) */}
      {loading && credentials.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">جارٍ تحميل خزنة الاعتمادات…</p>
      ) : credentials.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/80 bg-background/60 p-4 text-center text-[12px] text-muted-foreground">
          لا توجد اعتمادات محفوظة في الخزنة بعد. أضف Meta Access Token أو بيانات دخول مشفّرة ليستخدمها الوكيل تلقائيًا.
        </div>
      ) : (
        <div className="space-y-2">
          {credentials.map((entry) => {
            const st = STATUS_META[entry.status] || STATUS_META.REVOKED;
            const isActive = entry.status === "ACTIVE";
            return (
              <div
                key={entry.id}
                className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-bold text-foreground">{entry.label}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.className}`}>
                      {st.label}
                    </span>
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {entry.credentialTypeLabel || entry.credentialType}
                    </span>
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {entry.clientName ? `عميل: ${entry.clientName}` : "للوكالة كلها"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="font-mono text-foreground" dir="ltr">
                      {entry.secretMasked}
                    </span>
                    {entry.username && (
                      <span dir="ltr" className="truncate">
                        {entry.username}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="size-3 text-emerald-500" aria-hidden="true" />
                      استخدامات: {entry.usageCount}
                    </span>
                    {entry.lastUsedAt && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" aria-hidden="true" />
                        آخر استخدام: {formatDateAr(entry.lastUsedAt)}
                      </span>
                    )}
                    {entry.expiresAt && (
                      <span>ينتهي: {formatDateAr(entry.expiresAt)}</span>
                    )}
                  </div>

                  {entry.lastError && (
                    <div className="flex items-start gap-1.5 rounded bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span className="break-words">{entry.lastError}</span>
                    </div>
                  )}
                </div>

                {entry.status !== "REVOKED" && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isActive ? "outline" : "destructive"}
                    disabled={revokingId === entry.id}
                    onClick={() => void handleRevoke(entry)}
                    className="h-8 shrink-0 gap-1 text-[11px] font-bold"
                  >
                    <Ban className="size-3.5" aria-hidden="true" />
                    {revokingId === entry.id ? "جارٍ الإبطال…" : "إبطال فوري"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
