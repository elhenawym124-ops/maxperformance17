import React, { useState, useEffect } from "react";
import { toast } from "sonner";
import { apiClient } from "../../../services/api";
import { Copy, X, Webhook, RefreshCw, CheckCircle2, ShieldCheck, Link2 } from "lucide-react";

export interface WebhookConfig {
  id: string;
  name: string | null;
  url: string;
  secret?: string;
  secretOnce?: string;
  secretPrefix?: string | null;
  secretLast4?: string | null;
  maskedSecret?: string;
  hasSecret?: boolean;
  isActive: boolean;
  events: string;
  includeFields?: string | null;
  filters?: { statuses?: string[]; minTotal?: number } | null;
  consecutiveFailures?: number;
  autoDisabledReason?: string | null;
  lastTriggeredAt: string | null;
  lastStatusCode: number | null;
  lastError: string | null;
  successCount: number;
  failureCount: number;
  createdAt: string;
}

const WEBHOOK_TOPIC_OPTIONS = [
  { key: "order.created", label: "طلب جديد" },
  { key: "order.status_updated", label: "تحديث حالة الطلب" },
  { key: "orders/paid", label: "دفع الطلب" },
  { key: "orders/cancelled", label: "إلغاء الطلب" },
  { key: "fulfillments/create", label: "شحن / تنفيذ" },
  { key: "refunds/create", label: "مرتجع / استرداد" },
  { key: "products/create", label: "إضافة منتج" },
  { key: "products/update", label: "تعديل منتج" },
  { key: "products/delete", label: "حذف منتج" },
  { key: "inventory_levels/update", label: "تحديث المخزون" },
  { key: "customers/create", label: "إضافة عميل" },
  { key: "customers/update", label: "تحديث عميل" },
];

interface OrderWebhookFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingWebhook: WebhookConfig | null;
  onSuccess: (createdOrUpdated?: WebhookConfig) => void;
}

export const OrderWebhookFormModal: React.FC<OrderWebhookFormModalProps> = ({
  isOpen,
  onClose,
  editingWebhook,
  onSuccess,
}) => {
  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formSecret, setFormSecret] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  const [selectedEventsList, setSelectedEventsList] = useState<string[]>(["order.created", "order.status_updated"]);
  const [formIncludeFields, setFormIncludeFields] = useState("");
  const [formStatusFilter, setFormStatusFilter] = useState("");
  const [formMinTotal, setFormMinTotal] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (editingWebhook) {
      setFormName(editingWebhook.name || "");
      setFormUrl(editingWebhook.url);
      setFormSecret(editingWebhook.maskedSecret || "");
      setFormIsActive(editingWebhook.isActive);
      const rawEvents = (editingWebhook.events || "")
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean);
      const expand = rawEvents.includes("*") || rawEvents.includes("all")
        ? WEBHOOK_TOPIC_OPTIONS.map((t) => t.key)
        : rawEvents;
      setSelectedEventsList(expand.length > 0 ? expand : ["order.created"]);
      setFormIncludeFields(editingWebhook.includeFields || "");
      setFormStatusFilter((editingWebhook.filters?.statuses || []).join(","));
      setFormMinTotal(
        editingWebhook.filters?.minTotal !== undefined ? String(editingWebhook.filters.minTotal) : "",
      );
    } else {
      setFormName("");
      setFormUrl("");
      setFormIsActive(true);
      setSelectedEventsList(["order.created", "order.status_updated"]);
      setFormIncludeFields("");
      setFormStatusFilter("");
      setFormMinTotal("");
      apiClient
        .post("/order-webhooks/generate-secret")
        .then((res: { data?: { data?: { secret?: string } } }) => {
          setFormSecret(res.data?.data?.secret || "");
        })
        .catch(() => {
          setFormSecret("");
        });
    }
  }, [isOpen, editingWebhook]);

  if (!isOpen) return null;

  const toggleTopic = (key: string) => {
    setSelectedEventsList((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleGenerateNewSecret = async () => {
    try {
      const res = await apiClient.post("/order-webhooks/generate-secret");
      setFormSecret((res.data as { data?: { secret?: string } })?.data?.secret || "");
      toast.success("تم توليد سيكريت أمان جديد بنجاح");
    } catch {
      toast.error("فشل توليد السيكريت");
    }
  };

  const handleCopySecret = () => {
    navigator.clipboard.writeText(formSecret);
    toast.success("تم نسخ السيكريت إلى الحافظة");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formUrl.trim().startsWith("http://") && !formUrl.trim().startsWith("https://")) {
      toast.error("الرابط يجب أن يبدأ بـ http:// أو https://");
      return;
    }

    if (selectedEventsList.length === 0) {
      toast.error("يرجى اختيار حدث واحد على الأقل للاشتراك به");
      return;
    }

    const statuses = formStatusFilter
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const minTotalNum = formMinTotal.trim() ? Number(formMinTotal.trim()) : undefined;
    const filtersPayload =
      statuses.length > 0 || (minTotalNum !== undefined && Number.isFinite(minTotalNum))
        ? {
            ...(statuses.length > 0 ? { statuses } : {}),
            ...(minTotalNum !== undefined && Number.isFinite(minTotalNum) ? { minTotal: minTotalNum } : {}),
          }
        : null;

    try {
      setSaving(true);
      const payload: Record<string, unknown> = {
        name: formName.trim() || "Webhook Endpoint",
        url: formUrl.trim(),
        isActive: formIsActive,
        events: selectedEventsList.join(","),
        includeFields: formIncludeFields.trim() || null,
        filters: filtersPayload,
      };
      if (!editingWebhook && formSecret.trim()) {
        payload["secret"] = formSecret.trim();
      }

      if (editingWebhook) {
        const res = await apiClient.put<{ data?: WebhookConfig }>(`/order-webhooks/${editingWebhook.id}`, payload);
        toast.success("تم تحديث الويب هوك بنجاح");
        onSuccess(res.data?.data);
      } else {
        const res = await apiClient.post<{ data?: WebhookConfig }>("/order-webhooks", payload);
        toast.success("تم إنشاء الويب هوك بنجاح");
        onSuccess(res.data?.data);
      }

      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.response?.data?.message || "حدث خطأ أثناء حفظ الويب هوك");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-sm animate-in fade-in">
      <div className="bg-card border border-border/80 rounded-xl w-full max-w-lg p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 text-xs font-sans">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <Webhook className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                {editingWebhook ? "تعديل الويب هوك" : "إضافة نقطة ويب هوك جديدة"}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                تكوين معرّف ورابط الاستقبال ومفتاح التحقق المشفر
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted/60 rounded-lg transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">
              الاسم التعريفي (اختياري)
            </label>
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="مثال: الربط مع شيت جوجل أو برنامج المحاسبة"
              className="w-full px-3 py-2 rounded-xl border border-border/70 bg-card text-foreground focus:ring-1 focus:ring-primary/40 focus:border-primary/50 focus:outline-none shadow-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-foreground flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5 text-primary" />
              <span>رابط الويب هوك (Endpoint URL) *</span>
            </label>
            <input
              type="url"
              required
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="https://api.example.com/webhooks/orders"
              dir="ltr"
              className="w-full px-3 py-2 rounded-xl border border-border/70 bg-card text-foreground focus:ring-1 focus:ring-primary/40 focus:border-primary/50 focus:outline-none font-mono text-xs shadow-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-foreground flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                <span>مفتاح التوقيع المشفر (Secret Key)</span>
              </label>
              {!editingWebhook && (
                <button
                  type="button"
                  onClick={handleGenerateNewSecret}
                  className="text-primary hover:underline text-[11px] inline-flex items-center gap-1 font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>توليد مفتاح جديد</span>
                </button>
              )}
            </div>
            {editingWebhook ? (
              <div className="px-3 py-2 rounded-xl border border-border/70 bg-muted/30 text-muted-foreground font-mono text-[11px]" dir="ltr">
                {editingWebhook.maskedSecret || (editingWebhook.secretLast4 ? `whsec_••••••••${editingWebhook.secretLast4}` : "••••••••")}
              </div>
            ) : (
              <div className="relative">
                <input
                  type="text"
                  value={formSecret}
                  onChange={(e) => setFormSecret(e.target.value)}
                  placeholder="سيتم توليده تلقائياً وإظهاره مرة واحدة بعد الحفظ"
                  dir="ltr"
                  className="w-full ps-8 pe-3 py-2 rounded-xl border border-border/70 bg-card text-foreground focus:ring-1 focus:ring-primary/40 focus:border-primary/50 focus:outline-none font-mono text-[11px] shadow-xs"
                />
                {formSecret && (
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    className="absolute left-2.5 top-2 text-muted-foreground hover:text-foreground p-0.5 rounded transition-colors"
                    title="نسخ"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              {editingWebhook
                ? "السر محفوظ ومخفي بعد الإنشاء لأسباب أمنية؛ يمكنك تدويره من بطاقة الويب هوك."
                : "يُستخدم للتحقق من صحة التوقيع عبر X-Webhook-Signature، وسيُعرض لك مرة واحدة فقط عند الحفظ."}
            </p>
          </div>

          {/* Event Subscription Checkboxes */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <label className="font-semibold text-foreground block">
              الأحداث المشترك بها ({selectedEventsList.length}):
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pe-1">
              {WEBHOOK_TOPIC_OPTIONS.map((topic) => {
                const checked = selectedEventsList.includes(topic.key);
                return (
                  <label
                    key={topic.key}
                    className={`flex items-center gap-1.5 p-2 rounded-lg border cursor-pointer transition select-none ${
                      checked
                        ? "bg-primary/10 border-primary/40 text-primary"
                        : "border-border/70 bg-card text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTopic(topic.key)}
                      className="rounded border-border text-primary focus:ring-primary/40 accent-primary"
                    />
                    <div className="min-w-0">
                      <span className="font-medium text-foreground block text-[11px] truncate">
                        {topic.label}
                      </span>
                      <span className="text-[9px] text-muted-foreground font-mono block truncate" dir="ltr">
                        {topic.key}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Payload Projection & Topic Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-border/60">
            <div className="space-y-1">
              <label className="font-semibold text-foreground block text-[11px]">
                تحديد حقول الإرسال (includeFields — اختياري)
              </label>
              <input
                type="text"
                value={formIncludeFields}
                onChange={(e) => setFormIncludeFields(e.target.value)}
                placeholder="orderNumber,status,customer.phone"
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg border border-border/70 bg-card text-foreground font-mono text-[11px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-foreground block text-[11px]">
                  فلتر الحالات
                </label>
                <input
                  type="text"
                  value={formStatusFilter}
                  onChange={(e) => setFormStatusFilter(e.target.value)}
                  placeholder="CONFIRMED,DELIVERED"
                  dir="ltr"
                  className="w-full px-2 py-1.5 rounded-lg border border-border/70 bg-card text-foreground font-mono text-[11px]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-foreground block text-[11px]">
                  حد أدنى للإجمالي
                </label>
                <input
                  type="number"
                  min={0}
                  value={formMinTotal}
                  onChange={(e) => setFormMinTotal(e.target.value)}
                  placeholder="0"
                  dir="ltr"
                  className="w-full px-2 py-1.5 rounded-lg border border-border/70 bg-card text-foreground font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          {/* Active status checkbox */}
          <div className="flex items-center gap-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                id="modal_active_toggle"
                checked={formIsActive}
                onChange={(e) => setFormIsActive(e.target.checked)}
                className="rounded border-border text-primary focus:ring-primary/40 accent-primary"
              />
              <span className="font-medium text-foreground">
                تفعيل استقبال وبث الأحداث فوراً
              </span>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-border/70 bg-card hover:bg-muted/60 text-foreground font-medium transition shadow-xs"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold transition disabled:opacity-50 shadow-sm"
            >
              {saving ? "جاري الحفظ..." : "حفظ الويب هوك"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
