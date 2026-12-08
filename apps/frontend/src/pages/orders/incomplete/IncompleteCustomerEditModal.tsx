import React from "react";
import { useTranslation } from "react-i18next";
import { MapPin, Pencil, X } from "lucide-react";

export interface CustomerOverrides {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  governorate: string;
  city: string;
  address: string;
  notes: string;
}

export const EMPTY_CUSTOMER_OVERRIDES: CustomerOverrides = {
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  governorate: "",
  city: "",
  address: "",
  notes: "",
};

export type EditOverridesMode = "contact" | "shipping";

interface FieldConfig {
  key: keyof CustomerOverrides;
  label: string;
  fallback: string;
  type?: string;
  dir?: "ltr" | "rtl";
  rows?: number;
}

const CONTACT_FIELDS: FieldConfig[] = [
  { key: "customerName", label: "orders.incompleteCustomerName", fallback: "اسم العميل" },
  { key: "customerPhone", label: "orders.incompleteContactPhone", fallback: "رقم الهاتف", type: "tel", dir: "ltr" },
  { key: "customerEmail", label: "orders.incompleteContactEmail", fallback: "البريد الإلكتروني", type: "email", dir: "ltr" },
];

const SHIPPING_FIELDS: FieldConfig[] = [
  { key: "governorate", label: "orderDetails.governorate", fallback: "المحافظة" },
  { key: "city", label: "orderDetails.city", fallback: "المدينة" },
  { key: "address", label: "orderDetails.address", fallback: "العنوان" },
  { key: "notes", label: "orderDetails.notes", fallback: "ملاحظات", rows: 2 },
];

interface IncompleteOverridesModalProps {
  mode: EditOverridesMode | null;
  value: CustomerOverrides;
  onChange: (value: CustomerOverrides) => void;
  onClose: () => void;
  onSave: () => void;
}

// تعديل بيانات العميل أو عنوان الشحن قبل التحويل — تُستخدم في إنشاء الطلب ولا تُحفظ على السلة
export const IncompleteCustomerEditModal: React.FC<
  IncompleteOverridesModalProps
> = ({ mode, value, onChange, onClose, onSave }) => {
  const { t } = useTranslation();

  if (!mode) return null;

  const isContact = mode === "contact";
  const fields = isContact ? CONTACT_FIELDS : SHIPPING_FIELDS;
  const setField = (key: keyof CustomerOverrides, next: string) =>
    onChange({ ...value, [key]: next });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-card rounded-xl shadow-xl border border-border/80 p-5 space-y-4 text-foreground max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-1 border-b border-border/50">
          <div className="flex items-center gap-2">
            {isContact ? (
              <Pencil className="h-4 w-4 text-primary" />
            ) : (
              <MapPin className="h-4 w-4 text-primary" />
            )}
            <h3 className="text-sm sm:text-base font-semibold font-heading leading-snug text-foreground">
              {isContact
                ? t("orders.incompleteEditCustomer", { defaultValue: "تعديل بيانات العميل" })
                : t("orders.incompleteEditShipping", { defaultValue: "تعديل عنوان الشحن" })}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label={String(t("orders.incompleteCancel", { defaultValue: "إلغاء" }))}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {fields.map((field) => (
            <div key={field.key}>
              <label
                htmlFor={`incomplete-edit-${field.key}`}
                className="block text-xs font-medium leading-snug text-muted-foreground mb-1"
              >
                {t(field.label, { defaultValue: field.fallback })}
              </label>
              {field.rows ? (
                <textarea
                  id={`incomplete-edit-${field.key}`}
                  rows={field.rows}
                  value={value[field.key]}
                  onChange={(e) => setField(field.key, e.target.value)}
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm leading-normal text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              ) : (
                <input
                  id={`incomplete-edit-${field.key}`}
                  type={field.type || "text"}
                  dir={field.dir}
                  value={value[field.key]}
                  onChange={(e) => setField(field.key, e.target.value)}
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm leading-normal text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              )}
            </div>
          ))}
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          {t("orders.incompleteEditCustomerHint", {
            defaultValue: "البيانات دي هتستخدم في إنشاء الطلب فقط، مش هتتعدل على السلة.",
          })}
        </p>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold leading-none whitespace-nowrap text-primary-foreground hover:bg-primary/90 transition-colors active:scale-97"
          >
            {t("orders.incompleteContactSave", { defaultValue: "حفظ" })}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3.5 py-2 text-xs font-medium leading-none whitespace-nowrap text-foreground hover:bg-muted transition-colors"
          >
            {t("orders.incompleteCancel", { defaultValue: "إلغاء" })}
          </button>
        </div>
      </div>
    </div>
  );
};

export default IncompleteCustomerEditModal;
