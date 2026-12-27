import React from "react";
import {
  dateModeToFlags,
  getDocumentDateMode,
  getItemQuantityMode,
  type DocumentDateDisplayMode,
  type ItemQuantityDisplayMode,
  type OrderDocumentDisplayOptions,
} from "../../utils/orderDocumentFormatting";

export interface WaybillDisplayQuickControlsProps {
  value?: OrderDocumentDisplayOptions;
  onChange: (patch: Partial<OrderDocumentDisplayOptions>) => void;
  compact?: boolean;
  idPrefix?: string;
}

export const WaybillDisplayQuickControls: React.FC<WaybillDisplayQuickControlsProps> = ({
  value,
  onChange,
  compact = false,
  idPrefix = "waybill-quick",
}) => {
  const dateMode = getDocumentDateMode(value);
  const quantityMode = getItemQuantityMode(value);
  const hasDateEnabled = dateMode !== "none";

  if (compact) {
    return (
      <div
        className="no-print flex flex-wrap items-center gap-2 text-xs"
        dir="rtl"
      >
        <select
          id={`${idPrefix}-date-mode`}
          aria-label="التاريخ في البوليصة"
          value={dateMode}
          onChange={(e) =>
            onChange(dateModeToFlags(e.target.value as DocumentDateDisplayMode))
          }
          className="h-8 rounded-lg border border-border/70 bg-background px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 cursor-pointer"
        >
          <option value="none">بدون تاريخ</option>
          <option value="order">تاريخ الطلب</option>
          <option value="print">تاريخ الطباعة</option>
          <option value="both">تاريخ الطلب + الطباعة</option>
        </select>

        {hasDateEnabled && (
          <label className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={Boolean(value?.showDateTime)}
              onChange={(e) => onChange({ showDateTime: e.target.checked })}
              className="rounded border-border accent-primary"
            />
            <span>الوقت</span>
          </label>
        )}

        <select
          id={`${idPrefix}-quantity-mode`}
          aria-label="عرض الكمية"
          value={quantityMode}
          onChange={(e) =>
            onChange({
              splitItemQuantityRows:
                (e.target.value as ItemQuantityDisplayMode) === "split",
            })
          }
          className="h-8 rounded-lg border border-border/70 bg-background px-2 text-xs font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 cursor-pointer"
        >
          <option value="grouped">صف واحد بالعدد</option>
          <option value="split">كل قطعة في صف</option>
        </select>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <label
          htmlFor={`${idPrefix}-date-mode`}
          className="text-xs font-semibold text-foreground"
        >
          التاريخ في البوليصة:
        </label>
        <select
          id={`${idPrefix}-date-mode`}
          aria-label="التاريخ في البوليصة"
          value={dateMode}
          onChange={(e) =>
            onChange(dateModeToFlags(e.target.value as DocumentDateDisplayMode))
          }
          className="border border-border/70 rounded-lg px-2.5 py-1.5 text-xs bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary font-medium cursor-pointer"
        >
          <option value="none">بدون تاريخ</option>
          <option value="order">تاريخ الطلب فقط</option>
          <option value="print">تاريخ الطباعة فقط</option>
          <option value="both">تاريخ الطلب + الطباعة</option>
        </select>
        <label
          className={`inline-flex items-center gap-1.5 text-[10px] select-none ${
            hasDateEnabled
              ? "text-foreground cursor-pointer"
              : "text-muted-foreground opacity-50 cursor-not-allowed"
          }`}
        >
          <input
            type="checkbox"
            disabled={!hasDateEnabled}
            checked={Boolean(value?.showDateTime)}
            onChange={(e) => onChange({ showDateTime: e.target.checked })}
            className="rounded border-border accent-primary"
          />
          <span>إظهار الوقت مع التاريخ</span>
        </label>
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor={`${idPrefix}-quantity-mode`}
          className="text-xs font-semibold text-foreground"
        >
          عرض الكمية:
        </label>
        <select
          id={`${idPrefix}-quantity-mode`}
          aria-label="عرض الكمية"
          value={quantityMode}
          onChange={(e) =>
            onChange({
              splitItemQuantityRows:
                (e.target.value as ItemQuantityDisplayMode) === "split",
            })
          }
          className="border border-border/70 rounded-lg px-2.5 py-1.5 text-xs bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 focus:border-primary font-medium cursor-pointer"
        >
          <option value="grouped">صف واحد بالعدد</option>
          <option value="split">كل قطعة في صف منفصل</option>
        </select>
      </div>
    </>
  );
};
