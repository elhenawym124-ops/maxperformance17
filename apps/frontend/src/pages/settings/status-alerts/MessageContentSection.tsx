import React from "react";
import { Eye, Loader2, Send } from "lucide-react";
import type { StatusAlertMessageFields } from "./types";

interface MessageContentSectionProps {
  fields: StatusAlertMessageFields;
  disabled?: boolean;
  testing?: boolean;
  onToggle: (key: keyof StatusAlertMessageFields) => void;
  onTest?: () => void;
}

const FIELD_ROWS: Array<{ key: keyof StatusAlertMessageFields; label: string; testId: string }> = [
  { key: "items", label: "الأصناف", testId: "message-field-items" },
  { key: "totals", label: "الإجمالي", testId: "message-field-totals" },
  { key: "payment", label: "طريقة الدفع", testId: "message-field-payment" },
  { key: "address", label: "العنوان", testId: "message-field-address" },
  { key: "orderLink", label: "رابط الطلب", testId: "message-field-order-link" },
];

const SAMPLE_ITEMS = [
  { name: "تيشيرت أحمر", variant: "L", quantity: 2, total: "700 ج.م" },
  { name: "بنطلون أسود", variant: "32", quantity: 1, total: "550 ج.م" },
];

export const MessageContentSection: React.FC<MessageContentSectionProps> = ({
  fields,
  disabled,
  testing,
  onToggle,
  onTest,
}) => {
  const previewLines: string[] = ["🛒 طلب جديد #TEST-1001", "👤 عميل تجريبي · 01000000000"];
  if (fields.payment) previewLines.push("💳 الدفع: عند الاستلام");
  if (fields.totals) previewLines.push("💰 الإجمالي: 1,250 ج.م");
  if (fields.items) {
    previewLines.push(`📦 ${SAMPLE_ITEMS.length} أصناف:`);
    for (const item of SAMPLE_ITEMS) {
      previewLines.push(`• ${item.name} (${item.variant}) ×${item.quantity} - ${item.total}`);
    }
  }
  if (fields.address) previewLines.push("📍 القاهرة – مدينة نصر · 12 شارع الجلاء");
  if (fields.orderLink) previewLines.push("🔗 https://maxp.online/orders/TEST-1001");

  return (
    <div className="bg-card border border-border/70 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Eye className="w-4 h-4 text-primary" />
          محتوى رسالة الطلب الجديد
        </h2>
        {onTest && (
          <button
            type="button"
            data-testid="test-new-order-alert-btn"
            onClick={onTest}
            disabled={testing || disabled}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {testing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Send className="w-3 h-3 text-primary" />
            )}
            <span>جرّب رسالة الطلب</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FIELD_ROWS.map((row) => {
          const isOn = Boolean(fields[row.key]);
          return (
            <button
              key={row.key}
              type="button"
              role="checkbox"
              aria-checked={isOn}
              aria-label={row.label}
              data-testid={row.testId}
              disabled={disabled}
              onClick={() => onToggle(row.key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                isOn
                  ? "bg-primary/10 text-primary border-primary/40"
                  : "bg-background text-muted-foreground border-border hover:bg-muted"
              }`}
            >
              {isOn ? "✓ " : ""}
              {row.label}
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-success/25 bg-success/5 p-3 max-w-sm">
        <pre
          className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-foreground font-sans"
          dir="rtl"
          data-testid="new-order-message-preview"
        >
          {previewLines.join("\n")}
        </pre>
      </div>
    </div>
  );
};

export default MessageContentSection;
