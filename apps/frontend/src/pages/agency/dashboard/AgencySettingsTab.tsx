import React, { useEffect, useMemo, useState } from "react";
import { Building2, Gauge, Landmark, Receipt, Save, Settings2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Textarea } from "../../../components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import {
  AGENCY_APPROVAL_ACTION_CATALOG,
  AgencyApprovalMode,
  AgencyApprovalModeRule,
  AgencyClient,
  AgencyFinancePolicyResponse,
  AgencySettings,
  DEFAULT_AGENCY_APPROVAL_MODES,
  DEFAULT_AGENCY_SETTINGS,
} from "./types";
import { AgencyVaultSection } from "./AgencyVaultSection";

const CURRENCY_OPTIONS = [
  { value: "ج.م", label: "جنيه مصري (ج.م)" },
  { value: "ر.س", label: "ريال سعودي (ر.س)" },
  { value: "د.إ", label: "درهم إماراتي (د.إ)" },
  { value: "د.ك", label: "دينار كويتي (د.ك)" },
  { value: "ر.ق", label: "ريال قطري (ر.ق)" },
  { value: "ر.ع", label: "ريال عماني (ر.ع)" },
  { value: "د.ب", label: "دينار بحريني (د.ب)" },
  { value: "د.أ", label: "دينار أردني (د.أ)" },
  { value: "د.م", label: "درهم مغربي (د.م)" },
  { value: "د.ت", label: "دينار تونسي (د.ت)" },
  { value: "د.ج", label: "دينار جزائري (د.ج)" },
  { value: "د.ع", label: "دينار عراقي (د.ع)" },
  { value: "د.ل", label: "دينار ليبي (د.ل)" },
  { value: "USD", label: "دولار أمريكي (USD)" },
  { value: "EUR", label: "يورو (EUR)" },
];

const FINANCE_MODE_LABELS: Record<string, string> = {
  OFF: "مقفول",
  SUGGEST: "اقتراح",
  AUTO_CONFIRM: "تلقائي",
};

const Section: React.FC<{
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}> = ({ icon: Icon, title, children }) => (
  <section className="p-4 sm:p-5">
    <div className="mb-3 flex items-center gap-2">
      <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <h2 className="text-[13px] font-bold text-foreground">{title}</h2>
    </div>
    {children}
  </section>
);

const Field: React.FC<{
  id: string;
  label: string;
  children: React.ReactNode;
  hint?: string;
}> = ({ id, label, children, hint }) => (
  <div className="min-w-0 space-y-1.5">
    <Label htmlFor={id} className="text-[12px] font-bold text-foreground">
      {label}
    </Label>
    {children}
    {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
  </div>
);

interface AgencySettingsTabProps {
  settings: AgencySettings;
  saving: boolean;
  onSave: (next: AgencySettings) => void;
  financePolicyState: AgencyFinancePolicyResponse | null;
  onOpenFinancePolicy: () => void;
  clients?: AgencyClient[];
}

export const AgencySettingsTab: React.FC<AgencySettingsTabProps> = ({
  settings,
  saving,
  onSave,
  financePolicyState,
  onOpenFinancePolicy,
  clients = [],
}) => {
  const [draft, setDraft] = useState<AgencySettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const dirty = useMemo(
    () =>
      JSON.stringify({
        profile: draft.profile,
        billing: draft.billing,
        operations: draft.operations,
        approvalModes: draft.approvalModes || DEFAULT_AGENCY_APPROVAL_MODES,
      }) !==
      JSON.stringify({
        profile: settings.profile,
        billing: settings.billing,
        operations: settings.operations,
        approvalModes: settings.approvalModes || DEFAULT_AGENCY_APPROVAL_MODES,
      }),
    [draft, settings],
  );

  const updateProfile = (key: keyof AgencySettings["profile"], value: string) => {
    setDraft((current) => ({ ...current, profile: { ...current.profile, [key]: value } }));
  };

  const updateBilling = <K extends keyof AgencySettings["billing"],>(
    key: K,
    value: AgencySettings["billing"][K],
  ) => {
    setDraft((current) => ({ ...current, billing: { ...current.billing, [key]: value } }));
  };

  const updateOperations = <K extends keyof AgencySettings["operations"],>(
    key: K,
    value: AgencySettings["operations"][K],
  ) => {
    setDraft((current) => ({ ...current, operations: { ...current.operations, [key]: value } }));
  };

  const updateApprovalMode = (actionType: string, patch: Partial<AgencyApprovalModeRule>) => {
    setDraft((current) => {
      const existing = {
        ...DEFAULT_AGENCY_APPROVAL_MODES,
        ...(current.approvalModes || {}),
      };
      const prevRule = existing[actionType] || { mode: "HUMAN" as AgencyApprovalMode, maxAmount: null, maxDailyCount: null };
      const nextRule: AgencyApprovalModeRule = { ...prevRule, ...patch };
      if (nextRule.mode !== "AUTO_WITH_LIMITS") {
        nextRule.maxAmount = null;
        nextRule.maxDailyCount = null;
      } else if (!nextRule.maxAmount && !nextRule.maxDailyCount) {
        nextRule.maxDailyCount = 5;
      }
      return {
        ...current,
        approvalModes: {
          ...existing,
          [actionType]: nextRule,
        },
      };
    });
  };

  const handleSave = () => {
    onSave({
      profile: draft.profile,
      billing: {
        ...draft.billing,
        invoicePrefix: draft.billing.invoicePrefix.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 8),
      },
      operations: draft.operations,
      approvalModes: draft.approvalModes || DEFAULT_AGENCY_APPROVAL_MODES,
    });
  };

  const financeMode =
    financePolicyState?.modeEffective || financePolicyState?.policy?.mode || "OFF";
  const financeAccountId = financePolicyState?.policy?.defaultTreasuryAccountId || null;
  const financeAccount = financePolicyState?.treasuryAccounts?.find((account) => account.id === financeAccountId);

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card" dir="rtl">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Settings2 className="size-4 text-primary" aria-hidden="true" />
          <h1 className="text-[15px] font-bold text-foreground">إعدادات الوكالة</h1>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="h-9 shrink-0 gap-1.5 text-[12px] font-bold active:scale-[0.97]"
        >
          <Save className="size-3.5" aria-hidden="true" />
          {saving ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
        </Button>
      </div>

      <div className="divide-y divide-border/60">
        <Section icon={Building2} title="ملف الوكالة">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="agency-name" label="اسم الوكالة على الفواتير">
              <Input
                id="agency-name"
                value={draft.profile.agencyName}
                onChange={(event) => updateProfile("agencyName", event.target.value)}
                placeholder={settings.profile.agencyName || "نفس اسم الشركة"}
                className="h-10 bg-background text-[13px] sm:h-9"
                maxLength={160}
              />
            </Field>
            <Field id="agency-legal-name" label="الاسم القانوني">
              <Input
                id="agency-legal-name"
                value={draft.profile.legalName}
                onChange={(event) => updateProfile("legalName", event.target.value)}
                className="h-10 bg-background text-[13px] sm:h-9"
                maxLength={160}
              />
            </Field>
            <Field id="agency-phone" label="هاتف الوكالة">
              <Input
                id="agency-phone"
                value={draft.profile.phone}
                onChange={(event) => updateProfile("phone", event.target.value)}
                inputMode="tel"
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] tabular-nums sm:h-9"
                maxLength={40}
              />
            </Field>
            <Field id="agency-email" label="البريد الإلكتروني">
              <Input
                id="agency-email"
                type="email"
                value={draft.profile.email}
                onChange={(event) => updateProfile("email", event.target.value)}
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] sm:h-9"
                maxLength={160}
              />
            </Field>
            <Field id="agency-website" label="الموقع الإلكتروني">
              <Input
                id="agency-website"
                value={draft.profile.website}
                onChange={(event) => updateProfile("website", event.target.value)}
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] sm:h-9"
                maxLength={200}
              />
            </Field>
            <Field id="agency-address" label="العنوان">
              <Input
                id="agency-address"
                value={draft.profile.address}
                onChange={(event) => updateProfile("address", event.target.value)}
                className="h-10 bg-background text-[13px] sm:h-9"
                maxLength={300}
              />
            </Field>
            <Field id="agency-tax-id" label="الرقم الضريبي">
              <Input
                id="agency-tax-id"
                value={draft.profile.taxId}
                onChange={(event) => updateProfile("taxId", event.target.value)}
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] tabular-nums sm:h-9"
                maxLength={80}
              />
            </Field>
            <Field id="agency-commercial-register" label="السجل التجاري">
              <Input
                id="agency-commercial-register"
                value={draft.profile.commercialRegister}
                onChange={(event) => updateProfile("commercialRegister", event.target.value)}
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] tabular-nums sm:h-9"
                maxLength={80}
              />
            </Field>
          </div>
        </Section>

        <Section icon={Receipt} title="الفوترة والتحصيل">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field id="agency-currency" label="عملة الفواتير">
              <Select
                value={draft.billing.currency}
                onValueChange={(value) => updateBilling("currency", value || DEFAULT_AGENCY_SETTINGS.billing.currency)}
              >
                <SelectTrigger id="agency-currency" className="h-10 w-full bg-background text-[13px] sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!CURRENCY_OPTIONS.some((option) => option.value === draft.billing.currency) && (
                    <SelectItem value={draft.billing.currency}>{draft.billing.currency}</SelectItem>
                  )}
                  {CURRENCY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="agency-invoice-prefix" label="بادئة رقم الفاتورة">
              <Input
                id="agency-invoice-prefix"
                value={draft.billing.invoicePrefix}
                onChange={(event) => updateBilling("invoicePrefix", event.target.value.toUpperCase())}
                dir="ltr"
                className="h-10 bg-background text-left font-mono text-[13px] uppercase sm:h-9"
                maxLength={8}
              />
            </Field>
            <Field id="agency-payment-terms" label="مدة السداد (أيام)">
              <Input
                id="agency-payment-terms"
                type="number"
                min={0}
                max={365}
                value={draft.billing.paymentTermsDays}
                onChange={(event) => updateBilling("paymentTermsDays", Number(event.target.value) || 0)}
                className="h-10 bg-background font-mono text-[13px] tabular-nums sm:h-9"
              />
            </Field>
          </div>
          <div className="mt-3">
            <Field id="agency-invoice-footer" label="ملاحظة أسفل الفاتورة">
              <Textarea
                id="agency-invoice-footer"
                value={draft.billing.invoiceFooter}
                onChange={(event) => updateBilling("invoiceFooter", event.target.value)}
                rows={2}
                className="min-h-[64px] resize-y bg-background text-[13px]"
                maxLength={500}
              />
            </Field>
          </div>
        </Section>

        <Section icon={Gauge} title="التشغيل والموافقات">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field
              id="agency-approval-expiry"
              label="صلاحية رابط الاعتماد (أيام)"
              hint="0 = بدون انتهاء"
            >
              <Input
                id="agency-approval-expiry"
                type="number"
                min={0}
                max={365}
                value={draft.operations.approvalLinkExpiryDays}
                onChange={(event) =>
                  updateOperations("approvalLinkExpiryDays", Number(event.target.value) || 0)
                }
                className="h-10 bg-background font-mono text-[13px] tabular-nums sm:h-9"
              />
            </Field>
            <Field id="agency-budget-warning" label="تنبيه الميزانية (%)">
              <Input
                id="agency-budget-warning"
                type="number"
                min={1}
                max={100}
                value={draft.operations.budgetWarningPercent}
                onChange={(event) =>
                  updateOperations("budgetWarningPercent", Number(event.target.value) || 1)
                }
                className="h-10 bg-background font-mono text-[13px] tabular-nums sm:h-9"
              />
            </Field>
            <Field id="agency-budget-critical" label="حد الخطر (%)">
              <Input
                id="agency-budget-critical"
                type="number"
                min={1}
                max={300}
                value={draft.operations.budgetCriticalPercent}
                onChange={(event) =>
                  updateOperations("budgetCriticalPercent", Number(event.target.value) || 1)
                }
                className="h-10 bg-background font-mono text-[13px] tabular-nums sm:h-9"
              />
            </Field>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-border/60 pt-4">
            <div className="space-y-0.5">
              <h3 className="text-[13px] font-bold text-foreground">وضع الموافقات لكل إجراء</h3>
              <p className="text-[11px] text-muted-foreground">
                حدّد لكل إجراء في الوكالة هل يتنفذ تلقائياً عند طلبه في المحادثة، أو بشرياً ببطاقة اعتماد، أو تلقائياً بحدود يومية/مالية.
              </p>
            </div>
            <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-background">
              {AGENCY_APPROVAL_ACTION_CATALOG.map((item) => {
                const rule =
                  draft.approvalModes?.[item.actionType] ||
                  DEFAULT_AGENCY_APPROVAL_MODES[item.actionType] || { mode: "HUMAN" as AgencyApprovalMode };
                const isLimited = rule.mode === "AUTO_WITH_LIMITS";
                return (
                  <div
                    key={item.actionType}
                    className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] font-semibold text-foreground">{item.labelAr}</span>
                        {item.financialSensitive && (
                          <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                            مالي حساس · بشري افتراضياً
                          </span>
                        )}
                      </div>
                      {item.financialSensitive && rule.mode !== "HUMAN" && (
                        <p className="text-[10.5px] text-warning">
                          تنبيه: هذا الإجراء مالي حساس وتفعيله تلقائياً يتم على مسؤولية المالك.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      <Select
                        value={rule.mode}
                        onValueChange={(value) =>
                          updateApprovalMode(item.actionType, { mode: value as AgencyApprovalMode })
                        }
                      >
                        <SelectTrigger
                          aria-label={`وضع الموافقة لـ ${item.labelAr}`}
                          className="h-9 w-48 bg-card text-[12px]"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="HUMAN">بشري (اعتماد من الشاشة)</SelectItem>
                          <SelectItem value="AUTO">تلقائي (تنفيذ فوري)</SelectItem>
                          <SelectItem value="AUTO_WITH_LIMITS">تلقائي مع حدود</SelectItem>
                        </SelectContent>
                      </Select>
                      {isLimited && (
                        <>
                          {item.supportsAmountLimit && (
                            <Input
                              type="number"
                              min={0}
                              aria-label={`سقف المبلغ لـ ${item.labelAr}`}
                              placeholder="سقف المبلغ"
                              value={rule.maxAmount ?? ""}
                              onChange={(event) => {
                                const val = Number(event.target.value);
                                updateApprovalMode(item.actionType, {
                                  maxAmount: Number.isFinite(val) && val > 0 ? val : null,
                                });
                              }}
                              className="h-9 w-28 bg-card font-mono text-[12px] tabular-nums"
                            />
                          )}
                          <Input
                            type="number"
                            min={1}
                            max={500}
                            aria-label={`الحد اليومي لـ ${item.labelAr}`}
                            placeholder="عمليات/يوم"
                            value={rule.maxDailyCount ?? ""}
                            onChange={(event) => {
                              const val = Number.parseInt(event.target.value, 10);
                              updateApprovalMode(item.actionType, {
                                maxDailyCount: Number.isFinite(val) && val > 0 ? val : null,
                              });
                            }}
                            className="h-9 w-24 bg-card font-mono text-[12px] tabular-nums"
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Section>

        <Section icon={Landmark} title="الربط المالي مع الخزينة">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2">
                <span className="text-muted-foreground">وضع الترحيل</span>
                <span className="font-bold text-foreground">
                  {FINANCE_MODE_LABELS[financeMode] || FINANCE_MODE_LABELS["OFF"]}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 py-2">
                <span className="text-muted-foreground">الخزينة الافتراضية</span>
                <span className="max-w-[55%] truncate font-bold text-foreground">
                  {financeAccount?.name || "تلقائي"}
                </span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenFinancePolicy}
              className="h-9 shrink-0 gap-1.5 text-[12px] font-bold"
            >
              <Landmark className="size-3.5 text-primary" aria-hidden="true" />
              إعدادات الخزينة
            </Button>
          </div>
          {financePolicyState && !financePolicyState.treasuryAppActive && (
            <p className="mt-2 text-[12px] font-semibold text-warning">
              أداة الخزينة غير مفعّلة — الترحيل المالي هيفضل مقفول.
            </p>
          )}
        </Section>

        <AgencyVaultSection clients={clients} />
      </div>
    </div>
  );
};
