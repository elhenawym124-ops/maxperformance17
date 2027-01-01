import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  KeyRound,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { apiClient } from "../../../services/apiClient";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { AgencyVaultForm, type VaultRequest } from "./AgencyVaultForm";
import { VaultPasswordReveal } from "./VaultPasswordReveal";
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

const STATUS_META: Record<string, { label: string; className: string }> = {
  ACTIVE: {
    label: "نشط",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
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
  const [failed, setFailed] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [canReveal, setCanReveal] = useState(false);
  const [deleting, setDeleting] = useState<VaultEntry | null>(null);

  const [activeRequest, setActiveRequest] = useState<VaultRequest | null>(null);

  const requestedIdFromUrl = useMemo(() => getInitialVaultRequestParam(), []);

  const loadVault = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      const res = await apiClient.get("/agency/vault", {
        _skipErrorToast: true,
      } as any);
      if (res?.data?.success && res.data.data) {
        const nextCreds = Array.isArray(res.data.data.credentials) ? res.data.data.credentials : [];
        const nextReqs = Array.isArray(res.data.data.requests) ? res.data.data.requests : [];
        // A deleted password has nothing left to show; a revoked token stays as a record.
        setCredentials(nextCreds.filter((c: VaultEntry) => !(c.credentialType === "PASSWORD" && c.status === "REVOKED")));
        setRequests(nextReqs);
        setCanReveal(res.data.data.canReveal === true);
        if (requestedIdFromUrl) {
          const hit = nextReqs.find((r: VaultRequest) => r.id === requestedIdFromUrl);
          if (hit) {
            setActiveRequest(hit);
            setFormOpen(true);
          }
        }
      }
    } catch {
      // An empty vault and one that could not be read must not look the same.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [requestedIdFromUrl]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const closeForm = () => {
    setActiveRequest(null);
    setFormOpen(false);
  };

  const openRequest = (req: VaultRequest) => {
    setActiveRequest(req);
    setFormOpen(true);
  };

  const handleRevoke = async (entry: VaultEntry) => {
    try {
      setRevokingId(entry.id);
      const res = await apiClient.post(`/agency/vault/${encodeURIComponent(entry.id)}/revoke`, {
        reason: "إبطال يدوي من شاشة خزنة الاعتمادات",
      });
      if (res?.data?.success) {
        toast.success(entry.credentialType === "PASSWORD" ? `اتحذفت "${entry.label}"` : `اتبطل "${entry.label}"`);
        await loadVault();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر التنفيذ");
    } finally {
      setRevokingId(null);
    }
  };

  const handleCancelRequest = async (req: VaultRequest) => {
    try {
      const res = await apiClient.delete(`/agency/vault/requests/${encodeURIComponent(req.id)}`);
      if (res?.data?.success) {
        toast.success("تم إلغاء طلب الاعتماد");
        if (activeRequest?.id === req.id) closeForm();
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
            <h2 className="text-[13px] font-bold text-foreground">خزنة التوكنات وكلمات السر</h2>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant={formOpen ? "outline" : "default"}
          onClick={() => (formOpen ? closeForm() : setFormOpen(true))}
          className="h-8 gap-1.5 text-[12px] font-bold"
        >
          {formOpen ? <X className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
          {formOpen ? "إغلاق النموذج" : "إضافة"}
        </Button>
      </div>

      {/* طلبات الاعتماد المعلّقة من الوكلاء */}
      {requests.length > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-[12px] font-bold text-foreground">
            طلبات من الوكلاء ({requests.length})
          </p>
          {requests.map((req) => {
            const isHighlighted = req.id === requestedIdFromUrl || req.id === activeRequest?.id;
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
                    onClick={() => openRequest(req)}
                    className="h-8 text-[11px] font-bold"
                  >
                    إدخال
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
        <AgencyVaultForm
          key={activeRequest?.id || "new"}
          clients={clients}
          request={activeRequest}
          onClose={closeForm}
          onSaved={() => {
            closeForm();
            void loadVault();
          }}
        />
      )}

      {/* قائمة الاعتمادات المحفوظة (مقنّعة فقط) */}
      {loading && credentials.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">جارٍ التحميل…</p>
      ) : credentials.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/80 bg-background/60 p-4 text-center text-[12px] text-muted-foreground">
          {failed ? "تعذر تحميل الخزنة. حدّث الصفحة." : "مفيش حاجة محفوظة."}
        </div>
      ) : (
        <div className="space-y-2">
          {credentials.map((entry) => {
            const st = STATUS_META[entry.status] || STATUS_META.REVOKED;
            const isActive = entry.status === "ACTIVE";
            const entryIsPassword = entry.credentialType === "PASSWORD";
            const link = /^https?:\/\//i.test(entry.targetUrl || "") ? entry.targetUrl : null;
            return (
              <div
                key={entry.id}
                className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-bold text-foreground">{entry.label}</span>
                    {!entryIsPassword && (
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.className}`}>
                        {st.label}
                      </span>
                    )}
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {entry.credentialTypeLabel || entry.credentialType}
                    </span>
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {entry.clientName ? `عميل: ${entry.clientName}` : "للوكالة كلها"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {entryIsPassword && canReveal ? (
                      <VaultPasswordReveal id={entry.id} label={entry.label} />
                    ) : (
                      <span className="font-mono text-foreground" dir="ltr">
                        {entry.secretMasked}
                      </span>
                    )}
                    {entry.username && (
                      <span dir="ltr" className="truncate">
                        {entry.username}
                      </span>
                    )}
                    {link && (
                      <a href={link} target="_blank" rel="noopener noreferrer" dir="ltr" className="max-w-full truncate text-primary hover:underline">
                        {link}
                      </a>
                    )}
                    {!entryIsPassword && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="size-3 text-emerald-500" aria-hidden="true" />
                        استخدامات: {entry.usageCount}
                      </span>
                    )}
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
                    onClick={() => (entryIsPassword ? setDeleting(entry) : void handleRevoke(entry))}
                    className="h-8 shrink-0 gap-1 text-[11px] font-bold"
                  >
                    <Ban className="size-3.5" aria-hidden="true" />
                    {entryIsPassword ? "حذف" : revokingId === entry.id ? "جارٍ الإبطال…" : "إبطال فوري"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`حذف كلمة السر "${deleting?.label || ""}"`}
        content="هتتمسح من الخزنة ومش هترجع."
        confirmLabel="حذف"
        confirmColor="error"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void handleRevoke(deleting);
          setDeleting(null);
        }}
      />
    </section>
  );
};
