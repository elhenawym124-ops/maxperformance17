import React from "react";
import {
  KeyIcon,
  XMarkIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import {
  MULTI_ACCOUNT_PROVIDERS,
  type ShippingCompany,
  type ShippingCompanyFormData,
  type TestedProfile,
} from "../types";
import {
  QpExpressWizard,
  BostaWizard,
  TurboWizard,
  HashtagWizard,
  MegaWizard,
  LgWizard,
  ManualFleetWizard,
  MaxpNetworkWizard,
} from "./ShippingCarrierWizards";
import { ShippingAdvancedSettings } from "./ShippingAdvancedSettings";

export interface ShippingCompanyModalProps {
  showModal: boolean;
  setShowModal: (show: boolean) => void;
  editingCompany: ShippingCompany | null;
  addingAccountFor?: string | null;
  accountsByProvider?: Record<string, ShippingCompany[]>;
  formData: ShippingCompanyFormData;
  setFormData: React.Dispatch<React.SetStateAction<ShippingCompanyFormData>>;
  showAdvanced: boolean;
  setShowAdvanced: React.Dispatch<React.SetStateAction<boolean>>;
  testedProfile: TestedProfile | null;
  testingConnection: boolean;
  handleTestConnection: (companyId?: string) => Promise<void>;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  copyWebhookUrl: (providerKey?: string, companyId?: string) => void;
  handleTriggerChange?: (trigger: string) => Promise<void>;
}

export const ShippingCompanyModal: React.FC<ShippingCompanyModalProps> = ({
  showModal,
  setShowModal,
  editingCompany,
  addingAccountFor = null,
  accountsByProvider = {},
  formData,
  setFormData,
  showAdvanced,
  setShowAdvanced,
  testedProfile,
  testingConnection,
  handleTestConnection,
  handleSubmit,
  copyWebhookUrl,
  handleTriggerChange,
}) => {
  if (!showModal) return null;

  const isAddingAccount = Boolean(addingAccountFor);
  const addAccountTitle =
    (addingAccountFor && MULTI_ACCOUNT_PROVIDERS[addingAccountFor]?.addTitle) ||
    "إضافة حساب جديد";
  const hasMultipleTurboAccounts = (accountsByProvider.TURBO?.length || 0) > 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card rounded-xl shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto space-y-4 p-6">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border dark:border-border pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 dark:bg-primary/15 text-primary">
              <KeyIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                {isAddingAccount
                  ? addAccountTitle
                  : editingCompany
                  ? `إعدادات ربط ${editingCompany.name}`
                  : "إضافة شركة شحن جديدة"}
              </h3>
              {!isAddingAccount && (
                <p className="text-xs text-muted-foreground">
                  تهيئة مفاتيح الاتصال البرمجي وتدفق الشحنات
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowModal(false)}
            className="text-muted-foreground hover:text-foreground p-1 active:scale-[0.97]"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-right">
          {!editingCompany && !isAddingAccount && (
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                نوع مزوّد الشحن
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-muted/40 rounded-xl border border-border/80 text-xs">
                {[
                  { key: "MAXP_NETWORK", label: "شحن على MaxP", badge: "شبكة" },
                  { key: "QP_EXPRESS", label: "كيو بي", badge: "LIVE" },
                  { key: "BOSTA", label: "بوستا", badge: "LIVE" },
                  { key: "TURBO", label: "تربو", badge: "LIVE" },
                  { key: "HASHTAG", label: "هاشتاج", badge: "LIVE" },
                  { key: "MEGA", label: "ميجا", badge: "LIVE" },
                  { key: "LG_EXPRESS", label: "LG Express", badge: "LIVE" },
                  { key: "MANUAL", label: "أسطول يدوي", badge: "يدوي" },
                ].map((p) => {
                  const active = formData.providerKey === p.key;
                  return (
                    <button
                      type="button"
                      key={p.key}
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          providerKey: p.key,
                          integrationMode:
                            p.key === "MAXP_NETWORK"
                              ? "INTERNAL"
                              : p.key === "MANUAL"
                              ? "MANUAL"
                              : "LIVE",
                        }))
                      }
                      className={`py-2 px-1.5 rounded-lg font-medium transition text-center flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] ${
                        active
                          ? "bg-background text-foreground shadow-xs border border-border font-bold"
                          : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                      }`}
                    >
                      <span className="truncate w-full">{p.label}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                          p.key === "MAXP_NETWORK"
                            ? "bg-indigo-100 text-primary dark:bg-primary/15 dark:text-primary"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {p.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Provider Wizards */}
          {formData.providerKey === "MAXP_NETWORK" && (
            <MaxpNetworkWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
              testedProfile={testedProfile}
            />
          )}
          {formData.providerKey === "QP_EXPRESS" && (
            <QpExpressWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
              testedProfile={testedProfile}
            />
          )}

          {formData.providerKey === "BOSTA" && (
            <BostaWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
              isAddAccountMode={addingAccountFor === "BOSTA"}
            />
          )}

          {formData.providerKey === "TURBO" && (
            <TurboWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
              isAddAccountMode={addingAccountFor === "TURBO"}
              requireClientCode={Boolean(
                addingAccountFor === "TURBO" ||
                  hasMultipleTurboAccounts ||
                  (editingCompany?.providerKey === "TURBO" && editingCompany?.accountRole === "extra")
              )}
            />
          )}

          {formData.providerKey === "HASHTAG" && (
            <HashtagWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
            />
          )}

          {formData.providerKey === "MEGA" && (
            <MegaWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
            />
          )}

          {formData.providerKey === "LG_EXPRESS" && (
            <LgWizard
              formData={formData}
              setFormData={setFormData}
              editingCompany={editingCompany}
            />
          )}

          {formData.providerKey === "MANUAL" && (
            <ManualFleetWizard
              formData={formData}
              setFormData={setFormData}
            />
          )}

          {!isAddingAccount && (
            <>
              {/* Collapsible Advanced Settings (For Developers/Integrators) */}
              <ShippingAdvancedSettings
                showAdvanced={showAdvanced}
                setShowAdvanced={setShowAdvanced}
                formData={formData}
                setFormData={setFormData}
                copyWebhookUrl={copyWebhookUrl}
              />

              {/* Active Status Checkbox */}
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-primary/10 dark:bg-primary/15 border border-primary dark:border-primary/40">
                <input
                  type="checkbox"
                  id="modalIsActive"
                  checked={formData.isActive}
                  onChange={(e) => setFormData((prev) => ({ ...prev, isActive: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 text-primary rounded border-border focus:ring-primary"
                />
                <label htmlFor="modalIsActive" className="text-xs text-foreground cursor-pointer">
                  <span className="font-bold text-foreground">تفعيل شركة الشحن للعمل بالمتجر فوراً</span>
                  <span className="block text-[11px] text-muted-foreground">
                    عند التفعيل تظهر الشركة مباشرة في شحن الطلبات الفردية والجماعية وتوليد البوالص
                  </span>
                </label>
              </div>

              {/* Auto Create Shipments & Trigger Timing */}
              <div className="space-y-3 p-3 rounded-xl border border-border dark:border-border bg-muted dark:bg-muted">
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    id="modalAutoCreate"
                    checked={formData.autoCreateShipments}
                    onChange={(e) => setFormData((prev) => ({ ...prev, autoCreateShipments: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 text-primary rounded border-border focus:ring-primary"
                  />
                  <label htmlFor="modalAutoCreate" className="text-xs text-foreground cursor-pointer">
                    <span className="font-semibold text-foreground">إنشاء الشحنات تلقائياً</span>
                    <span className="block text-[11px] text-muted-foreground">
                      توليد بوليصة الشحن آلياً عند وصول الطلب للمرحلة المحددة أدناه
                    </span>
                  </label>
                </div>

                {formData.autoCreateShipments && (
                  <div className="pt-2 border-t border-border dark:border-border space-y-1.5">
                    <label htmlFor="modalShipmentTrigger" className="block text-xs font-semibold text-foreground dark:text-muted-foreground">
                      توقيت إنشاء بوليصة الشحن
                    </label>
                    <select
                      id="modalShipmentTrigger"
                      value={formData.shipmentCreateTrigger || 'ON_ORDER'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (handleTriggerChange) {
                          handleTriggerChange(val);
                        } else {
                          setFormData((prev) => ({ ...prev, shipmentCreateTrigger: val }));
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
                    >
                      <option value="ON_ORDER">عند إنشاء الطلب - إنشاء البوليصة فور تسجيل الطلب بالمتجر</option>
                      <option value="ON_CONFIRM">عند تأكيد الطلب - إنشاء البوليصة بعد مراجعة وتأكيد الطلب</option>
                      <option value="ON_READY">عند الجاهز للشحن - إنشاء البوليصة بعد اكتمال التجهيز</option>
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      {formData.shipmentCreateTrigger === 'ON_CONFIRM'
                        ? '⚡ يتم تأجيل البوليصة حتى يتحول الطلب إلى حالة "مؤكد" (CONFIRMED).'
                        : formData.shipmentCreateTrigger === 'ON_READY'
                        ? '📦 يتم تأجيل البوليصة حتى يدخل الطلب مرحلة "جاهز للشحن" (READY TO SHIP).'
                        : '🚀 يتم إرسال البوليصة فوراً بمجرد إنشاء الطلب لأول مرة بالمتجر.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Auto-dispatch routing rules (used when multiple carriers are eligible) */}
              <div className="space-y-3 p-3 rounded-xl border border-border bg-muted/30">
                <div>
                  <h4 className="text-xs font-bold text-foreground">قواعد الاختيار في الشحن التلقائي</h4>
                  <p className="text-[11px] text-muted-foreground">
                    عند تفعيل «إنشاء الشحنات تلقائياً» لأكتر من شركة، النظام يختار الشركة الأعلى أولوية والمطابقة للتغطية وحدود التحصيل.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="modalRoutingPriority" className="block text-[11px] font-semibold text-foreground mb-1">
                      الأولوية (الرقم الأقل يتقدم)
                    </label>
                    <input
                      id="modalRoutingPriority"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.routingPriority ?? ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, routingPriority: e.target.value }))}
                      placeholder="100"
                      className="w-full h-9 px-2.5 text-xs border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="modalDailyLimit" className="block text-[11px] font-semibold text-foreground mb-1">
                      الحد اليومي لعدد الشحنات
                    </label>
                    <input
                      id="modalDailyLimit"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.dailyLimit ?? ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, dailyLimit: e.target.value }))}
                      placeholder="بدون حد"
                      className="w-full h-9 px-2.5 text-xs border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="modalMaxCodAmount" className="block text-[11px] font-semibold text-foreground mb-1">
                      أقصى مبلغ تحصيل COD (ج.م)
                    </label>
                    <input
                      id="modalMaxCodAmount"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={formData.maxCodAmount ?? ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, maxCodAmount: e.target.value }))}
                      placeholder="بدون حد"
                      className="w-full h-9 px-2.5 text-xs border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="modalCoverageGovernorates" className="block text-[11px] font-semibold text-foreground mb-1">
                      المحافظات المغطاة
                    </label>
                    <input
                      id="modalCoverageGovernorates"
                      type="text"
                      value={formData.coverageGovernorates ?? ''}
                      onChange={(e) => setFormData((prev) => ({ ...prev, coverageGovernorates: e.target.value }))}
                      placeholder="فارغ = كل المحافظات"
                      className="w-full h-9 px-2.5 text-xs border border-border rounded-lg bg-card text-foreground focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Standalone AI Area Resolver Service Toggle (Turbo only) */}
              {formData.providerKey === 'TURBO' && (
                <div className="space-y-2 p-3 rounded-xl border border-border bg-muted/40">
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      id="modalTurboAiArea"
                      checked={formData.aiAreaResolverEnabled !== false}
                      onChange={(e) => setFormData((prev) => ({ ...prev, aiAreaResolverEnabled: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 text-primary rounded border-border focus:ring-primary"
                    />
                    <label htmlFor="modalTurboAiArea" className="text-xs text-foreground cursor-pointer">
                      <span className="font-semibold text-foreground">خدمة تحديد منطقة تربو بالذكاء الاصطناعي (مستقلة)</span>
                      <span className="block text-[11px] text-muted-foreground">
                        تخمين المدينة من عنوان العميل على خريطة تربو، تحديد المحافظة تلقائياً، ومراجعتها قبل الإرسال لتجنب حالة غير مكتمل
                      </span>
                    </label>
                  </div>
                  <div className="flex items-start gap-2 ps-6 pt-1 border-t border-border/60">
                    <input
                      type="checkbox"
                      id="modalTurboAiAreaOnCreate"
                      checked={Boolean(formData.aiAreaResolverOnCreate)}
                      disabled={formData.aiAreaResolverEnabled === false}
                      onChange={(e) => setFormData((prev) => ({ ...prev, aiAreaResolverOnCreate: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 text-primary rounded border-border focus:ring-primary disabled:opacity-50"
                    />
                    <label
                      htmlFor="modalTurboAiAreaOnCreate"
                      className={`text-xs cursor-pointer ${formData.aiAreaResolverEnabled === false ? 'text-muted-foreground opacity-60' : 'text-foreground'}`}
                    >
                      <span className="font-medium">توسيع التشغيل على الطلبات الجديدة فور وصولها (قبل التأكيد)</span>
                    </label>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Action Buttons & Test Connection */}
          <div className="pt-4 border-t border-border dark:border-border flex flex-wrap items-center justify-between gap-2">
            {editingCompany ? (
              <button
                type="button"
                onClick={() => handleTestConnection(editingCompany.id)}
                disabled={testingConnection}
                className="inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-muted text-foreground hover:bg-muted transition active:scale-[0.97]"
              >
                <ArrowPathIcon className={`h-3.5 w-3.5 ${testingConnection ? "animate-spin" : ""}`} />
                <span>فحص واختبار الاتصال</span>
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-9 px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted rounded-lg active:scale-[0.97]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="min-h-9 px-4 py-1.5 text-xs sm:text-sm font-semibold text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg shadow-sm active:scale-[0.97]"
              >
                {isAddingAccount ? "إضافة الحساب" : "حفظ الإعدادات"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
