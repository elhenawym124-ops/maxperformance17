import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowRightLeft,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Store,
  Trash2,
} from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { useAuth } from "../../hooks/useAuthSimple";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface DevSandboxStore {
  id: string;
  ownerUserId: string;
  companyId: string;
  storeName: string;
  slug: string;
  purpose: string;
  preset: string;
  seededProducts: number;
  seededOrders: number;
  status: string;
  storefrontUrl: string;
  createdAt: string;
}

interface SandboxStoresPanelProps {
  /** Base path without /api/v1 prefix (apiClient adds /api/v1 automatically). */
  apiBase?: "/theme-developer" | "/developer";
  lang?: string;
}

const PRESETS = [
  { value: "starter-retail", labelAr: "متجر تجزئة متكامل (3 منتجات + طلب)", labelEn: "Starter Retail (3 products + 1 order)" },
  { value: "fashion-boutique", labelAr: "بوتيك أزياء (3 منتجات أزياء + طلب)", labelEn: "Fashion Boutique (3 items + 1 order)" },
  { value: "empty", labelAr: "متجر فارغ", labelEn: "Empty Store" },
];

export const SandboxStoresPanel: React.FC<SandboxStoresPanelProps> = ({
  apiBase = "/developer",
  lang = "ar",
}) => {
  const navigate = useNavigate();
  const { user, switchCompany } = useAuth();
  const isEn = lang === "en";

  const [stores, setStores] = useState<DevSandboxStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("");
  const [preset, setPreset] = useState("starter-retail");

  const loadStores = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ stores?: DevSandboxStore[] }>(`${apiBase}/sandbox-stores`);
      setStores(Array.isArray(res.data?.stores) ? res.data.stores : []);
    } catch {
      setStores([]);
    } finally {
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    void loadStores();
  }, [loadStores]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) {
      toast.error(isEn ? "Enter a sandbox store name" : "أدخل اسم متجر التطوير");
      return;
    }
    setCreating(true);
    try {
      const res = await apiClient.post<{ message?: string; store?: DevSandboxStore }>(
        `${apiBase}/sandbox-stores`,
        {
          storeName: storeName.trim(),
          preset,
        },
      );
      toast.success(
        res.data?.message || (isEn ? "Sandbox store created" : "تم إنشاء متجر التطوير بنجاح"),
      );
      setStoreName("");
      await loadStores();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      toast.error(msg || (isEn ? "Failed to create sandbox store" : "تعذر إنشاء متجر التطوير"));
    } finally {
      setCreating(false);
    }
  };

  const handleSeed = async (store: DevSandboxStore) => {
    setBusyId(store.id);
    try {
      const res = await apiClient.post<{ message?: string }>(
        `${apiBase}/sandbox-stores/${store.id}/seed`,
      );
      toast.success(res.data?.message || (isEn ? "Sample data seeded" : "تم تحديث البيانات التجريبية"));
      await loadStores();
    } catch {
      toast.error(isEn ? "Seed failed" : "تعذر إضافة البيانات التجريبية");
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (store: DevSandboxStore) => {
    if (
      !window.confirm(
        isEn
          ? `Archive sandbox store "${store.storeName}"?`
          : `هل تريد أرشفة متجر التطوير "${store.storeName}"؟`,
      )
    ) {
      return;
    }
    setBusyId(store.id);
    try {
      await apiClient.delete(`${apiBase}/sandbox-stores/${store.id}`);
      toast.success(isEn ? "Sandbox archived" : "تم أرشفة متجر التطوير");
      await loadStores();
    } catch {
      toast.error(isEn ? "Archive failed" : "تعذر أرشفة المتجر");
    } finally {
      setBusyId(null);
    }
  };

  const handleSwitchToSandbox = async (store: DevSandboxStore) => {
    if (typeof switchCompany !== "function") {
      toast.error(isEn ? "Store switching unavailable" : "تبديل المتجر غير متاح حالياً");
      return;
    }
    setBusyId(store.id);
    try {
      const ok = await switchCompany(store.companyId);
      if (ok) {
        toast.success(
          isEn ? `Switched to sandbox ${store.storeName}` : `تم التبديل إلى متجر التطوير: ${store.storeName}`,
        );
        navigate("/settings/developer");
      } else {
        toast.error(isEn ? "Could not switch into sandbox" : "تعذر الدخول إلى لوحة متجر التطوير");
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border/70 bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Store className="size-4 text-emerald-600" />
              <h2 className="text-sm font-semibold text-foreground">
                {isEn
                  ? "Developer Sandbox Stores (Dev Stores)"
                  : "متاجر التطوير التجريبية (Dev Sandbox Stores)"}
              </h2>
              <Badge variant="secondary" className="text-[10px]">
                {stores.length} / 3
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {isEn
                ? "Spin up isolated stores pre-seeded with products and orders to test themes, OAuth apps (zero billing fee), and webhooks safely."
                : "أنشئ متجر تطوير معزول بمنتجات وطلبات تجريبية لاختبار القوالب وتطبيقات OAuth والويب هوك بدون التأثير على المتاجر الحية — وتثبيت التطبيقات المدفوعة عليه مجاني للمطور."}
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <Input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder={isEn ? "My Test Boutique" : "اسم متجر التطوير (مثلاً: متجر تجارب سوفي)"}
              className="h-9 text-xs"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {isEn ? p.labelEn : p.labelAr}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <Button
              type="submit"
              size="sm"
              disabled={creating || !storeName.trim() || stores.length >= 3}
              className="h-9 w-full gap-1.5"
            >
              {creating ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              <span>{isEn ? "Create Dev Store" : "إنشاء متجر Sandbox"}</span>
            </Button>
          </div>
        </form>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : stores.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 px-4 text-center text-xs text-muted-foreground">
            {isEn
              ? "No sandbox stores yet. Create your first Dev Store above."
              : "لا توجد متاجر تطوير حالياً. أنشئ أول متجر Sandbox بالأعلى لتبدأ التجربة."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {stores.map((store) => {
              const isCurrent = user?.companyId === store.companyId;
              return (
                <div
                  key={store.id}
                  className="rounded-lg border border-border/70 bg-background p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{store.storeName}</span>
                        <Badge variant="outline" className="text-[10px]">
                          Sandbox
                        </Badge>
                        {isCurrent && (
                          <Badge variant="default" className="text-[10px]">
                            {isEn ? "Active Session" : "النشط حالياً"}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground" dir="ltr">
                        {store.slug}
                      </div>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {store.seededProducts} {isEn ? "products" : "منتج"} · {store.seededOrders}{" "}
                      {isEn ? "orders" : "طلب"}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isCurrent && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === store.id}
                        onClick={() => void handleSwitchToSandbox(store)}
                        className="h-7 gap-1 px-2.5 text-[11px]"
                      >
                        <ArrowRightLeft className="size-3" />
                        <span>{isEn ? "Enter Store Admin" : "دخول لوحة المتجر"}</span>
                      </Button>
                    )}
                    <a
                      href={store.storefrontUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2.5 text-[11px] font-medium hover:bg-muted"
                    >
                      <ExternalLink className="size-3" />
                      <span>{isEn ? "Storefront" : "واجهة المتجر"}</span>
                    </a>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === store.id}
                      onClick={() => void handleSeed(store)}
                      className="h-7 gap-1 px-2.5 text-[11px]"
                    >
                      <RefreshCw className="size-3" />
                      <span>{isEn ? "Seed Data" : "بذر بيانات"}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === store.id}
                      onClick={() => void handleArchive(store)}
                      className="h-7 gap-1 px-2 text-[11px] text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="size-3" />
                      <span>{isEn ? "Archive" : "أرشفة"}</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default SandboxStoresPanel;
