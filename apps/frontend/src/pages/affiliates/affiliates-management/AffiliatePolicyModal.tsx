import React from "react";
import { Affiliate, AffiliatePolicyFormData } from "./types";

interface AffiliatePolicyModalProps {
  isDark: boolean;
  affiliate: Affiliate | null;
  policyForm: AffiliatePolicyFormData;
  setPolicyForm: React.Dispatch<React.SetStateAction<AffiliatePolicyFormData>>;
  savingPolicy: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const AffiliatePolicyModal: React.FC<AffiliatePolicyModalProps> = ({
  isDark,
  affiliate,
  policyForm,
  setPolicyForm,
  savingPolicy,
  onClose,
  onSave,
}) => {
  if (!affiliate) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <div
        className={`w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl shadow-xl ${
          isDark
            ? "bg-foreground border border-border"
            : "bg-card border border-border"
        }`}
      >
        <div className="p-4 sm:p-6 border-b border-border dark:border-border">
          <h2
            className={`text-xl font-bold ${
              isDark ? "text-white" : "text-foreground"
            }`}
          >
            ضوابط المسوق
          </h2>
          <p
            className={`mt-2 text-sm ${
              isDark ? "text-muted-foreground" : "text-muted-foreground"
            }`}
          >
            {affiliate.user.firstName} {affiliate.user.lastName}
          </p>
        </div>

        <div className="p-4 sm:p-6 space-y-4">
          <div>
            <label
              className={`block text-sm font-medium mb-2 ${
                isDark ? "text-muted-foreground" : "text-foreground"
              }`}
            >
              الحد الأدنى للسحب
            </label>
            <input
              type="number"
              min="0"
              aria-label="الحد الأدنى للسحب"
              value={policyForm.minPayout}
              onChange={(e) =>
                setPolicyForm({
                  ...policyForm,
                  minPayout: Number(e.target.value),
                })
              }
              className={`w-full rounded-xl border px-4 py-2 tabular-nums ${
                isDark
                  ? "bg-foreground border-border text-white"
                  : "bg-card border-border text-foreground"
              }`}
            />
          </div>

          <label
            className={`flex items-center justify-between rounded-xl border px-4 py-3 cursor-pointer ${
              isDark ? "border-border bg-muted" : "border-border/70 bg-muted"
            }`}
          >
            <div>
              <p
                className={`font-medium ${
                  isDark ? "text-white" : "text-foreground"
                }`}
              >
                السماح بالطلبات المباشرة
              </p>
              <p className="text-xs text-muted-foreground">
                تمكين المسوق من إنشاء طلبات نيابة عن العملاء
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="السماح بالطلبات المباشرة"
              checked={policyForm.canCreateOrdersForOthers}
              onChange={(e) =>
                setPolicyForm({
                  ...policyForm,
                  canCreateOrdersForOthers: e.target.checked,
                })
              }
              className="h-4 w-4 text-primary rounded border-border"
            />
          </label>

          <label
            className={`flex items-center justify-between rounded-xl border px-4 py-3 cursor-pointer ${
              isDark ? "border-border bg-muted" : "border-border/70 bg-muted"
            }`}
          >
            <div>
              <p
                className={`font-medium ${
                  isDark ? "text-white" : "text-foreground"
                }`}
              >
                عرض بيانات العملاء
              </p>
              <p className="text-xs text-muted-foreground">
                إظهار بيانات العميل في صفحات العملاء والإحالات
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="عرض بيانات العملاء"
              checked={policyForm.canViewCustomerData}
              onChange={(e) =>
                setPolicyForm({
                  ...policyForm,
                  canViewCustomerData: e.target.checked,
                })
              }
              className="h-4 w-4 text-primary rounded border-border"
            />
          </label>
        </div>

        <div className="flex justify-end gap-3 p-4 sm:p-6 border-t border-border dark:border-border">
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              isDark
                ? "bg-foreground text-muted-foreground hover:bg-muted"
                : "bg-muted text-foreground hover:bg-muted"
            }`}
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={savingPolicy}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary disabled:opacity-60 transition"
          >
            {savingPolicy ? "جارٍ الحفظ..." : "حفظ التغييرات"}
          </button>
        </div>
      </div>
    </div>
  );
};
