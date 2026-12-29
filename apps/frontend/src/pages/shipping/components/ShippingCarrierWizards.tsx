import React from "react";
import { CheckCircleIcon, ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { apiClient } from "../../../services/apiClient";
import { envConfig } from "../../../config/environment";
import { toast } from "sonner";
import type { ShippingCompany, ShippingCompanyFormData, TestedProfile } from "../types";
import { getCarrierWebhookPath } from "../utils/carrierWebhookPaths";

export interface CarrierWizardsProps {
  formData: ShippingCompanyFormData;
  setFormData: React.Dispatch<React.SetStateAction<ShippingCompanyFormData>>;
  editingCompany: ShippingCompany | null;
  testedProfile: TestedProfile | null;
}

export const QpExpressWizard: React.FC<CarrierWizardsProps> = ({
  formData,
  setFormData,
  editingCompany,
  testedProfile,
}) => (
  <div className="space-y-3.5">
    <div className="p-3.5 bg-gradient-to-r from-primary/10 to-primary/10 dark:from-primary/15 dark:to-primary/20 rounded-xl border border-primary dark:border-primary/60 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm text-primary dark:text-primary">
            كيو بي إكسبريس (QP Express)
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success dark:bg-success/15 dark:text-success font-bold">
            ربط مباشر حقيقي (LIVE)
          </span>
        </div>
        {(testedProfile?.customerId || formData.customerId) && (
          <span className="text-xs font-mono font-bold text-primary dark:text-primary bg-primary/10 dark:bg-primary/15 px-2.5 py-0.5 rounded-md">
            كود العميل: #{testedProfile?.customerId || formData.customerId}
          </span>
        )}
      </div>

      <p className="text-xs text-primary dark:text-primary leading-relaxed">
        <strong>متطلبات الربط:</strong> أدخل <strong>اسم المستخدم وكلمة المرور</strong> لحسابك في كيو بي إكسبريس. سيقوم النظام تلقائياً بالتحقق واستخراج كود العميل وبيانات متجرك وربطها بدون خطوات يدوية معقدة.
      </p>

      {(testedProfile?.customerName || (formData.customerId && editingCompany)) && (
        <div className="flex items-center gap-2 text-xs text-success dark:text-success bg-success/10 dark:bg-success/15 p-2.5 rounded-lg border border-success dark:border-success/50">
          <CheckCircleIcon className="h-4 w-4 shrink-0 text-success" />
          <span>
            تم التعرف على الحساب بنجاح: <strong>{testedProfile?.customerName || "حساب معتمد"}</strong> (كود العميل #{testedProfile?.customerId || formData.customerId})
          </span>
        </div>
      )}
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          اسم المستخدم أو البريد الإلكتروني *
        </label>
        <input
          type="text"
          required
          value={formData.username}
          onChange={(e) => setFormData((prev) => ({ ...prev, username: e.target.value }))}
          placeholder="مثال: your-account@qpxpress.com"
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground font-mono focus:ring-2 focus:ring-primary"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">اسم الدخول لحسابك في موقع QP Express</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          كلمة المرور *
        </label>
        <input
          type="password"
          required={!editingCompany || !formData.username}
          value={formData.password}
          onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
          placeholder={editingCompany ? "•••••••• (اتركها للإبقاء على الحالية)" : "كلمة مرور حسابك في كيو بي"}
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground focus:ring-2 focus:ring-primary"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">كلمة مرور حسابك في موقع QP Express</p>
      </div>
    </div>

    <div>
      <label className="block text-xs font-medium text-foreground mb-1">
        ملاحظات المعاينة والتسليم الافتراضية للبوليصة (اختياري)
      </label>
      <input
        type="text"
        value={formData.defaultNotes}
        onChange={(e) => setFormData((prev) => ({ ...prev, defaultNotes: e.target.value }))}
        placeholder="مثال: المعاينة في وجود المندوب ولا يوجد استرجاع إلا في حالة عيوب الصناعة"
        className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground"
      />
      <p className="text-[11px] text-muted-foreground mt-0.5">تطبع هذه الملاحظات تلقائياً على كل بوليصة شحن تصدرها لعملائك</p>
    </div>
  </div>
);

export const BostaWizard: React.FC<
  Pick<CarrierWizardsProps, "formData" | "setFormData" | "editingCompany"> & {
    isAddAccountMode?: boolean;
  }
> = ({
  formData,
  setFormData,
  editingCompany,
  isAddAccountMode = false,
}) => {
  const showAccountName = isAddAccountMode || Boolean(editingCompany?.accountRole);

  return (
    <div className="space-y-3.5">
      {!isAddAccountMode && (
        <div className="p-3.5 bg-gradient-to-r from-warning/10 to-warning/10 dark:from-warning/15 dark:to-warning/20 rounded-xl border border-warning dark:border-warning/60 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-warning dark:text-warning">
              بوستا (Bosta Courier)
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success dark:bg-success/15 dark:text-success font-bold">
              ربط مباشر حقيقي (LIVE)
            </span>
          </div>

          <p className="text-xs text-warning dark:text-warning leading-relaxed">
            <strong>متطلبات الربط:</strong> مفتاح الـ API الخاص بحسابك في بوستا. يمكنك نسخه من لوحة تحكم بوستا (الإعدادات ⇦ مفاتيح الـ API).
          </p>
        </div>
      )}

      {showAccountName && (
        <div>
          <label htmlFor="bosta-account-name" className="block text-xs font-semibold text-foreground mb-1">
            اسم الحساب *
          </label>
          <input
            id="bosta-account-name"
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="مثال: بوستا - فرع القاهرة"
            className="w-full min-h-9 px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-warning"
          />
        </div>
      )}

      <div>
        <label htmlFor="bosta-api-key" className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          مفتاح الـ API (Bosta API Key) *
        </label>
        <input
          id="bosta-api-key"
          type="text"
          required={Boolean(isAddAccountMode || !editingCompany?.hasApiCredentials)}
          value={formData.apiKey}
          onChange={(e) => setFormData((prev) => ({ ...prev, apiKey: e.target.value }))}
          placeholder={editingCompany?.hasApiCredentials ? "•••••••• (اتركها للإبقاء على الحالية)" : "ألصق الـ API Key من لوحة تحكم حسابك في بوستا..."}
          className="w-full min-h-9 px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-card text-foreground font-mono focus:ring-2 focus:ring-warning"
        />
        {!isAddAccountMode && (
          <p className="text-[11px] text-muted-foreground mt-0.5">يمكنك نسخه من حسابك في بوستا: الإعدادات ⇦ مفاتيح API</p>
        )}
      </div>

      <div>
        <label htmlFor="bosta-pickup-address" className="block text-xs font-medium text-foreground mb-1">
          عنوان أو كود نقطة الاستلام (Pickup Hub) - اختياري
        </label>
        <input
          id="bosta-pickup-address"
          type="text"
          value={formData.pickupAddress}
          onChange={(e) => setFormData((prev) => ({ ...prev, pickupAddress: e.target.value }))}
          placeholder="اتركه فارغاً ليتم الاستلام من العنوان الافتراضي لحسابك"
          className="w-full min-h-9 px-3 py-2 text-xs border border-border rounded-lg bg-card text-foreground"
        />
      </div>
    </div>
  );
};

export const TurboWizard: React.FC<
  Pick<CarrierWizardsProps, "formData" | "setFormData" | "editingCompany"> & {
    isAddAccountMode?: boolean;
    requireClientCode?: boolean;
  }
> = ({
  formData,
  setFormData,
  editingCompany,
  isAddAccountMode = false,
  requireClientCode = false,
}) => {
  const showAccountName = isAddAccountMode || Boolean(editingCompany?.accountRole);

  return (
    <div className="space-y-3.5">
      {!isAddAccountMode && (
        <div className="p-3.5 bg-gradient-to-r from-primary/10 to-primary/10 dark:from-primary/15 dark:to-primary/20 rounded-xl border border-primary dark:border-primary/60 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-primary dark:text-primary">
              تربو (Turbo Courier)
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success dark:bg-success/15 dark:text-success font-bold">
              ربط مباشر حقيقي (LIVE)
            </span>
          </div>
          <p className="text-xs text-primary dark:text-primary leading-relaxed">
            أدخل مفتاح الـ API الخاص بحسابك لدى شركة تربو.
          </p>
        </div>
      )}

      {showAccountName && (
        <div>
          <label htmlFor="turbo-account-name" className="block text-xs font-semibold text-foreground mb-1">
            اسم الحساب *
          </label>
          <input
            id="turbo-account-name"
            type="text"
            required
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="مثال: تربو - فرع القاهرة"
            className="w-full min-h-9 px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
          />
        </div>
      )}

      <div>
        <label htmlFor="turboApiKey" className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          مفتاح الـ API (Turbo API Key) *
        </label>
        <input
          id="turboApiKey"
          type="password"
          autoComplete="new-password"
          required={Boolean(isAddAccountMode || !editingCompany?.hasApiCredentials)}
          value={formData.apiKey}
          onChange={(e) => setFormData((prev) => ({ ...prev, apiKey: e.target.value }))}
          placeholder={editingCompany?.hasApiCredentials ? "•••••••• (اتركها للإبقاء على الحالية)" : "مفتاح الـ API الخاص بحساب تربو..."}
          className="w-full min-h-9 px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-card text-foreground font-mono focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="turboClientCode" className="block text-xs font-medium text-foreground mb-1">
            {requireClientCode ? "كود العميل الرئيسي *" : "كود العميل الرئيسي (اختياري)"}
          </label>
          <input
            id="turboClientCode"
            type="text"
            required={Boolean(requireClientCode)}
            value={formData.mainClientCode}
            onChange={(e) => setFormData((prev) => ({ ...prev, mainClientCode: e.target.value }))}
            placeholder="كود العميل في تربو..."
            className="w-full min-h-9 px-3 py-2 text-xs border border-border rounded-lg bg-card text-foreground font-mono tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="turboSenderNumber" className="block text-xs font-medium text-foreground mb-1">
            هاتف الراسل (اختياري)
          </label>
          <input
            id="turboSenderNumber"
            type="text"
            value={formData.senderNumber}
            onChange={(e) => setFormData((prev) => ({ ...prev, senderNumber: e.target.value }))}
            placeholder="رقم الهاتف المسجل..."
            className="w-full min-h-9 px-3 py-2 text-xs border border-border rounded-lg bg-card text-foreground"
          />
        </div>
      </div>
    </div>
  );
};

export const HashtagWizard: React.FC<Pick<CarrierWizardsProps, "formData" | "setFormData" | "editingCompany">> = ({
  formData,
  setFormData,
  editingCompany,
}) => (
  <div className="space-y-3.5">
    <div className="p-3.5 bg-gradient-to-r from-success/10 to-success/10 dark:from-success/15 dark:to-success/20 rounded-xl border border-success dark:border-success/60 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm text-success dark:text-success">
            هاشتاج إكسبريس (Hashtag Express)
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success dark:bg-success/15 dark:text-success font-bold">
            ربط مباشر حقيقي (LIVE)
          </span>
        </div>
        {(formData.apiName || formData.username) ? (
          <span className="text-xs font-mono font-bold text-success dark:text-success bg-success/10 dark:bg-success/15 px-2.5 py-0.5 rounded-md">
            الحساب: #{formData.apiName || formData.username}
          </span>
        ) : editingCompany?.hasApiCredentials ? (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success font-bold">
            بيانات الاعتماد محفوظة مشفرة
          </span>
        ) : null}
      </div>

      <p className="text-xs text-success dark:text-success leading-relaxed">
        <strong>متطلبات الربط:</strong> أدخل <strong>API NAME</strong> و <strong>API PASSWORD</strong> المستلمين من إدارة شركة هاشتاج إكسبريس، لتوليد البوالص وإرسال الشحنات والتتبع اللحظي آلياً.
      </p>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          اسم الـ API أو كود الحساب (API NAME) *
        </label>
        <input
          type="text"
          required={!editingCompany?.hasApiCredentials}
          value={formData.apiName || formData.username}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, apiName: val, username: val, apiKey: val }));
          }}
          placeholder={
            editingCompany?.hasApiCredentials
              ? "•••••••• (محفوظ مشفر - اتركه فارغاً للإبقاء على الحالي)"
              : "مثال: 429010599"
          }
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground font-mono focus:ring-2 focus:ring-success"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">كود أو اسم الـ API المعطى لك من هاشتاج</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          كلمة سر الـ API (API PASSWORD) *
        </label>
        <input
          type="password"
          required={!editingCompany || !editingCompany.hasApiCredentials}
          value={formData.apiPassword || formData.password}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, apiPassword: val, password: val }));
          }}
          placeholder={editingCompany ? "•••••••• (اتركها للإبقاء على الحالية)" : "كلمة سر الـ API من هاشتاج"}
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground focus:ring-2 focus:ring-success"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">كلمة السر السرية الخاصة بالربط البرمجي</p>
      </div>
    </div>

    <div>
      <label className="block text-xs font-medium text-foreground mb-1">
        ملاحظات التسليم والمعاينة الافتراضية للبوليصة (اختياري)
      </label>
      <input
        type="text"
        value={formData.defaultNotes}
        onChange={(e) => setFormData((prev) => ({ ...prev, defaultNotes: e.target.value }))}
        placeholder="مثال: يسمح بالمعاينة مع المندوب قبل الاستلام"
        className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground"
      />
      <p className="text-[11px] text-muted-foreground mt-0.5">تطبع هذه الملاحظات تلقائياً على كل بوليصة شحن تصدرها لعملائك</p>
    </div>
  </div>
);

export const MegaWizard: React.FC<Pick<CarrierWizardsProps, "formData" | "setFormData" | "editingCompany">> = ({
  formData,
  setFormData,
  editingCompany,
}) => {
  const apiNameValue = formData.apiName || formData.username || "";
  const apiPasswordValue = formData.apiPassword || formData.password || "";
  const inputClass =
    "w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground focus:ring-2 focus:ring-success";
  // Saved carrier: the server hands out the URL with the tenant's secret token and whether
  // Mega has already called it (after which unauthenticated calls are refused).
  const [webhookConfig, setWebhookConfig] = React.useState<{ path: string; locked: boolean } | null>(null);
  React.useEffect(() => {
    if (!editingCompany?.id) return undefined;
    let cancelled = false;
    apiClient
      .get("/mega/webhook-config", { _skipErrorToast: true } as any)
      .then((res: any) => {
        if (!cancelled && res.data?.success) setWebhookConfig(res.data.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [editingCompany?.id]);
  const webhookPath =
    webhookConfig?.path || getCarrierWebhookPath("MEGA", formData.companyId || editingCompany?.companyId);
  const webhookUrl = webhookPath ? `${envConfig.backendUrl}${webhookPath}` : "";

  return (
    <div className="space-y-3.5">
      <div className="p-3.5 bg-success/10 rounded-xl border border-success/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-foreground">ميجا (Mega)</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/15 text-success font-bold">
              ربط مباشر حقيقي (LIVE)
            </span>
          </div>
          {apiNameValue ? (
            <span className="text-xs font-bold text-success bg-success/15 px-2.5 py-0.5 rounded-md">
              الحساب: <span className="font-mono tabular-nums">#{apiNameValue}</span>
            </span>
          ) : editingCompany?.hasApiCredentials ? (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/15 text-success font-bold">
              بيانات الاعتماد محفوظة مشفرة
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
            اسم الـ API (API NAME) *
          </label>
          <input
            type="text"
            required={!editingCompany?.hasApiCredentials}
            value={apiNameValue}
            onChange={(e) => {
              const val = e.target.value;
              setFormData((prev) => ({ ...prev, apiName: val, username: val }));
            }}
            placeholder={
              editingCompany?.hasApiCredentials
                ? "•••••••• (محفوظ مشفر)"
                : "API NAME من ميجا"
            }
            className={`${inputClass} font-mono`}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
            كلمة مرور الـ API (API PASSWORD) *
          </label>
          <input
            type="password"
            required={!editingCompany || !editingCompany.hasApiCredentials}
            value={apiPasswordValue}
            onChange={(e) => {
              const val = e.target.value;
              setFormData((prev) => ({ ...prev, apiPassword: val, password: val }));
            }}
            placeholder={
              editingCompany
                ? "•••••••• (اتركها للإبقاء على الحالية)"
                : "API PASSWORD من ميجا"
            }
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
            اسم هيدر مفتاح الويب هوك (Webhook API Key Name)
          </label>
          <input
            type="text"
            value={formData.webhookApiKeyName || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, webhookApiKeyName: e.target.value }))
            }
            placeholder="مثال: X-Mega-Key"
            className={`${inputClass} font-mono`}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
            قيمة مفتاح الويب هوك (Webhook API Key Value)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={formData.webhookApiKeyValue || ""}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, webhookApiKeyValue: e.target.value }))
              }
              placeholder={
                editingCompany?.hasWebhookKey
                  ? "•••••••• (محفوظ مشفر - اتركه للإبقاء على الحالي)"
                  : "قيمة المفتاح المتفق عليها مع ميجا"
              }
              className={`${inputClass} font-mono`}
            />
            <button
              type="button"
              onClick={() => {
                const bytes = new Uint8Array(24);
                crypto.getRandomValues(bytes);
                const value = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
                const name = formData.webhookApiKeyName?.trim() || "X-MaxP-Key";
                setFormData((prev) => ({ ...prev, webhookApiKeyName: name, webhookApiKeyValue: value }));
                void navigator.clipboard.writeText(`${name}: ${value}`);
                toast.success("تم توليد المفتاح ونسخه — الصقه في لوحة ميجا ثم احفظ");
              }}
              className="shrink-0 px-2.5 py-2 rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-muted active:scale-[0.97]"
            >
              توليد
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            اسم الراسل (Sender Name)
          </label>
          <input
            type="text"
            value={formData.megaSenderName || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaSenderName: e.target.value }))
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            هاتف الراسل (Sender Phone)
          </label>
          <input
            type="text"
            value={formData.megaSenderPhone || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaSenderPhone: e.target.value }))
            }
            className={`${inputClass} font-mono`}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            عنوان الراسل (Sender Address)
          </label>
          <input
            type="text"
            value={formData.megaSenderAddress || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaSenderAddress: e.target.value }))
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            رقم قطاع الراسل (Sender Sector ID)
          </label>
          <input
            type="text"
            inputMode="numeric"
            dir="ltr"
            placeholder="36078"
            value={formData.megaSenderSector || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaSenderSector: e.target.value }))
            }
            className={inputClass}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            القطاع الافتراضي عند تعذر مطابقة العنوان
          </label>
          <input
            type="text"
            value={formData.megaSectorKeyword || ""}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaSectorKeyword: e.target.value }))
            }
            placeholder="مثال: مدينة نصر"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-foreground mb-1">
            نوع الخدمة (Service Type)
          </label>
          <select
            value={formData.megaServiceType || "1"}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, megaServiceType: e.target.value }))
            }
            className={inputClass}
          >
            <option value="1">1 - تحصيل وتسليم</option>
            <option value="2">2 - استبدال شحنة</option>
            <option value="3">3 - طرد استرجاع</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {(
          [
            ["megaAllowOpen", "سماح بالفتح"],
            ["megaAllowPartial", "سماح بالتسليم الجزئي"],
            ["megaPod", "إثبات التسليم (POD)"],
            ["megaPaidOnline", "مدفوع أونلاين"],
          ] as const
        ).map(([field, label]) => (
          <label key={field} className="flex items-center gap-1.5 p-2 rounded-lg border border-border bg-muted/30 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(formData[field])}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  [field]: e.target.checked,
                } as ShippingCompanyFormData))
              }
              className="h-3.5 w-3.5 rounded border-border text-primary"
            />
            <span className="font-medium text-foreground">{label}</span>
          </label>
        ))}
      </div>

      <div>
        <label className="block text-xs font-medium text-foreground mb-1">
          ملاحظات التسليم والمعاينة الافتراضية للبوليصة (اختياري)
        </label>
        <input
          type="text"
          value={formData.defaultNotes}
          onChange={(e) => setFormData((prev) => ({ ...prev, defaultNotes: e.target.value }))}
          placeholder="مثال: يسمح بالمعاينة مع المندوب قبل الاستلام"
          className={inputClass}
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-foreground mb-1">رقم دعم ميجا</label>
        <input
          type="tel"
          inputMode="tel"
          dir="ltr"
          value={formData.phone || ""}
          onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
          placeholder="01xxxxxxxxx"
          className={`${inputClass} font-mono tabular-nums`}
        />
      </div>

      {webhookUrl && (
        <div className="p-2.5 rounded-lg border border-border bg-muted/40 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-foreground">
              رابط الـ Webhook الخاص بميجا (ضعه في لوحة ميجا)
            </label>
            {webhookConfig && (
              <span
                data-testid="mega-webhook-status"
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  webhookConfig.locked ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
                }`}
              >
                {webhookConfig.locked ? "محمي" : "غير محمي — حدّث الرابط في لوحة ميجا"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              dir="ltr"
              className="min-w-0 flex-1 px-2 py-1.5 text-[11px] bg-card border border-border rounded font-mono text-muted-foreground"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(webhookUrl);
                toast.success("تم نسخ رابط الـ Webhook");
              }}
              className="p-2 rounded-lg bg-card border border-border text-foreground hover:bg-muted active:scale-95"
              title="نسخ رابط الويب هوك"
            >
              <ClipboardDocumentIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const LgWizard: React.FC<Pick<CarrierWizardsProps, "formData" | "setFormData" | "editingCompany">> = ({
  formData,
  setFormData,
  editingCompany,
}) => (
  <div className="space-y-3.5">
    <div className="p-3.5 bg-gradient-to-r from-blue-500/10 to-indigo-500/10 dark:from-blue-500/20 dark:to-indigo-500/20 rounded-xl border border-blue-200 dark:border-blue-800/60 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-sm text-info dark:text-blue-300">
            LG Express (Accurate Logistics)
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200 font-bold">
            ربط GraphQL مباشر (LIVE)
          </span>
        </div>
        {(formData.username || formData.apiKey) && (
          <span className="text-xs font-mono font-bold text-info dark:text-blue-300 bg-blue-100 dark:bg-blue-900/60 px-2.5 py-0.5 rounded-md">
            الحساب: {formData.username || formData.apiKey}
          </span>
        )}
      </div>

      <p className="text-xs text-blue-800 dark:text-blue-200 leading-relaxed">
        <strong>متطلبات الربط:</strong> أدخل <strong>اسم المستخدم (Username)</strong> و <strong>كلمة المرور (Password)</strong> المعطاة لك من Accurate Logistics للربط عبر GraphQL API وإصدار البوالص تلقائياً.
      </p>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          اسم المستخدم (Username) *
        </label>
        <input
          type="text"
          required
          value={formData.username || formData.apiName || formData.apiKey}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, username: val, apiName: val, apiKey: val }));
          }}
          placeholder="مثال: client_user"
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground font-mono focus:ring-2 focus:ring-blue-500"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">اسم المستخدم الخاص بحسابك في LG Express</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          كلمة المرور (Password) *
        </label>
        <input
          type="password"
          required={!editingCompany?.hasApiCredentials}
          value={formData.password || formData.apiPassword}
          onChange={(e) => {
            const val = e.target.value;
            setFormData((prev) => ({ ...prev, password: val, apiPassword: val }));
          }}
          placeholder={editingCompany ? "•••••••• (اتركها للإبقاء على الحالية)" : "كلمة المرور من LG Express"}
          className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground focus:ring-2 focus:ring-blue-500"
        />
        <p className="text-[11px] text-muted-foreground mt-0.5">كلمة المرور الخاصة بحسابك</p>
      </div>
    </div>

    <div>
      <label className="block text-xs font-medium text-foreground mb-1">
        عنوان الـ API (GraphQL Endpoint)
      </label>
      <input
        type="text"
        value={formData.apiUrl || "https://a2x.lg.accuratess.com:8443/graphql"}
        onChange={(e) => setFormData((prev) => ({ ...prev, apiUrl: e.target.value }))}
        placeholder="https://a2x.lg.accuratess.com:8443/graphql"
        className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground font-mono"
      />
      <p className="text-[11px] text-muted-foreground mt-0.5">الرابط الافتراضي للـ GraphQL API الخاص بـ LG Express</p>
    </div>
  </div>
);

export const ManualFleetWizard: React.FC<Pick<CarrierWizardsProps, "formData" | "setFormData">> = ({
  formData,
  setFormData,
}) => (
  <div className="space-y-3">
    <div>
      <label className="block text-xs font-semibold text-foreground mb-1">
        اسم شركة الشحن أو المندوب *
      </label>
      <input
        type="text"
        required
        value={formData.name}
        onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
        placeholder="مثال: أسطول التوصيل الداخلي، مندوب الجيزة..."
        className="w-full px-3 py-2 text-xs sm:text-sm border border-border rounded-lg bg-white dark:bg-muted text-foreground focus:ring-2 focus:ring-primary"
      />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-medium text-foreground mb-1">
          رقم هاتف المندوب
        </label>
        <input
          type="text"
          value={formData.phone}
          onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
          placeholder="01xxxxxxxxx"
          className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-foreground mb-1">
          البريد الإلكتروني (اختياري)
        </label>
        <input
          type="email"
          value={formData.email}
          onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
          placeholder="driver@company.com"
          className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground"
        />
      </div>
    </div>

    <div>
      <label className="block text-xs font-semibold text-foreground mb-1">
        شعار الشركة المخصصة (اللوجو)
      </label>
      <div className="flex items-center gap-3">
        {formData.logoUrl ? (
          <img
            src={formData.logoUrl}
            alt="شعار الشركة"
            className="w-10 h-10 object-contain rounded-lg border border-border bg-card"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg border border-dashed border-border flex items-center justify-center text-muted-foreground text-xs">
            لا يوجد
          </div>
        )}
        <div className="flex-1 space-y-1">
          <input
            type="file"
            accept="image/*"
            id="manualCompanyLogoUpload"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const uploadData = new FormData();
              uploadData.append('image', file);
              try {
                const res = await (apiClient as any).post('/upload/single', uploadData, {
                  headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (res.data?.url) {
                  setFormData((prev: any) => ({ ...prev, logoUrl: res.data.url }));
                  toast.success('تم رفع الشعار بنجاح');
                }
              } catch (err) {
                toast.error('تعذر رفع الشعار');
              }
            }}
            className="hidden"
          />
          <div className="flex items-center gap-2">
            <label
              htmlFor="manualCompanyLogoUpload"
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium bg-card hover:bg-muted/50 cursor-pointer"
            >
              اختر ملف الشعار
            </label>
            {formData.logoUrl && (
              <button
                type="button"
                onClick={() => setFormData((prev: any) => ({ ...prev, logoUrl: '' }))}
                className="text-xs text-destructive hover:underline"
              >
                إزالة
              </button>
            )}
          </div>
          <input
            type="text"
            value={formData.logoUrl || ''}
            onChange={(e) => setFormData((prev: any) => ({ ...prev, logoUrl: e.target.value }))}
            placeholder="أو أدخل رابط الشعار مباشرة (URL)"
            className="w-full px-3 py-1 text-[11px] font-mono border border-border dark:border-border rounded-md bg-white dark:bg-muted text-foreground"
          />
        </div>
      </div>
    </div>
  </div>
);

export interface NetworkShippingCompany {
  companyId: string;
  name: string;
  logo: string | null;
  phone: string | null;
  email: string | null;
  operatingModel?: string;
  isLinked: boolean;
  merchantId: string | null;
}

export const MaxpNetworkWizard: React.FC<CarrierWizardsProps> = ({
  formData,
  setFormData,
}) => {
  const [networkCarriers, setNetworkCarriers] = React.useState<NetworkShippingCompany[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let mounted = true;
    const fetchNetwork = async () => {
      try {
        const res: any = await apiClient.get('/shipping-companies/network');
        if (mounted && res.data?.success && Array.isArray(res.data.data)) {
          setNetworkCarriers(res.data.data);
        }
      } catch (err) {
        console.error('Failed to load network carriers:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    fetchNetwork();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectCarrier = (carrier: NetworkShippingCompany) => {
    setFormData((prev) => ({
      ...prev,
      name: prev.name || carrier.name,
      phone: prev.phone || carrier.phone || '',
      email: prev.email || carrier.email || '',
      providerKey: 'MAXP_NETWORK',
      integrationMode: 'INTERNAL',
      linkedCompanyId: carrier.companyId,
      logoUrl: prev.logoUrl || carrier.logo || '',
    }));
  };

  const selectedCarrier = networkCarriers.find(
    (c) => c.companyId === formData.linkedCompanyId
  );

  return (
    <div className="space-y-3.5">
      <div className="p-3.5 bg-gradient-to-r from-primary/10 to-primary/10 dark:from-primary/15 dark:to-primary/20 rounded-xl border border-primary dark:border-primary/60 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-primary dark:text-primary">
              شبكة شحن MaxP (MAXP Network)
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary font-bold">
              ربط داخلي مباشر (INTERNAL)
            </span>
          </div>
          {selectedCarrier && selectedCarrier.isLinked && (
            <span className="text-xs font-mono font-bold text-success dark:text-success bg-success/10 dark:bg-success/15 px-2.5 py-0.5 rounded-md">
              مرتبط معتمد #{selectedCarrier.merchantId?.slice(-6)}
            </span>
          )}
        </div>

        <p className="text-xs text-primary dark:text-primary leading-relaxed">
          <strong>الربط الداخلي:</strong> يمكنك اختيار شركة شحن تعمل على منصة MaxP لتحويل الطلبات إلى طرود في نظامها فوراً بدون الحاجة إلى مفاتيح API خارجية.
        </p>

        {selectedCarrier && !selectedCarrier.isLinked && (
          <div className="p-2.5 rounded-lg bg-warning/10 dark:bg-warning/15 border border-warning dark:border-warning/50 text-xs text-warning dark:text-warning">
            ⚠️ <strong>غير مربوط بهذه الشركة بعد:</strong> يجب أن يقوم مدير شركة الشحن بإضافة متجرك كعميل لديه في لوحة التحكم وتفعيل الربط أولاً.
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground">
          اختر شركة الشحن من شبكة MaxP *
        </label>

        {loading ? (
          <div className="p-4 text-center text-xs text-muted-foreground animate-pulse">
            جاري تحميل شركات الشحن المتاحة على الشبكة...
          </div>
        ) : networkCarriers.length === 0 ? (
          <div className="p-4 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
            لا توجد شركات شحن مفعلة حالياً على شبكة MaxP تقبل الربط المباشر.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto">
            {networkCarriers.map((carrier) => {
              const isSelected = formData.linkedCompanyId === carrier.companyId;
              return (
                <div
                  key={carrier.companyId}
                  onClick={() => handleSelectCarrier(carrier)}
                  className={`p-3 rounded-lg border cursor-pointer transition flex items-center justify-between text-xs ${
                    isSelected
                      ? "border-primary bg-primary/5 dark:bg-primary/10 shadow-xs"
                      : "border-border/80 hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {carrier.logo ? (
                      <img
                        src={carrier.logo}
                        alt={carrier.name}
                        className="w-7 h-7 rounded-md object-contain border border-border/60 bg-white"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-md border border-border/80 bg-muted/60 flex items-center justify-center font-bold text-[11px]">
                        {carrier.name.slice(0, 2)}
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-foreground">{carrier.name}</p>
                      {carrier.phone && (
                        <p className="text-[11px] text-muted-foreground font-mono" dir="ltr">
                          {carrier.phone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    {carrier.isLinked ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-success/10 text-success dark:bg-success/15 dark:text-success font-semibold">
                        مربوط وجاهز
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning font-semibold">
                        بانتظار اعتماد الشركة
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <label className="block text-xs font-semibold text-foreground dark:text-muted-foreground mb-1">
          اسم شركة الشحن في متجرك *
        </label>
        <input
          type="text"
          required
          value={formData.name}
          onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
          placeholder="مثال: شركة النور للشحن (MaxP Network)"
          className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-white dark:bg-muted text-foreground"
        />
      </div>
    </div>
  );
};
