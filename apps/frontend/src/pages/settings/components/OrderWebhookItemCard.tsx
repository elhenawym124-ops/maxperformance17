import React from "react";
import {
  Play,
  Trash2,
  Pencil,
  RefreshCw,
  Clock,
  ShieldCheck,
  FileText,
  KeyRound,
} from "lucide-react";
import { WebhookConfig } from "./OrderWebhookFormModal";

interface OrderWebhookItemCardProps {
  webhook: WebhookConfig;
  isTesting: boolean;
  isRotating?: boolean;
  onToggleActive: (wh: WebhookConfig) => void;
  onTest: (wh: WebhookConfig) => void;
  onRotateSecret: (wh: WebhookConfig) => void;
  onOpenLogs: (wh: WebhookConfig) => void;
  onEdit: (wh: WebhookConfig) => void;
  onDelete: (id: string) => void;
}

export const OrderWebhookItemCard: React.FC<OrderWebhookItemCardProps> = ({
  webhook: wh,
  isTesting,
  isRotating = false,
  onToggleActive,
  onTest,
  onRotateSecret,
  onOpenLogs,
  onEdit,
  onDelete,
}) => {
  const maskedDisplay =
    wh.maskedSecret ||
    (wh.secretLast4 ? `whsec_••••••••${wh.secretLast4}` : "whsec_••••••••");

  return (
    <div className="bg-card border border-border/80 rounded-xl p-4 sm:p-5 space-y-3.5 transition-all hover:border-primary/40 shadow-xs font-sans">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              wh.isActive ? "bg-success ring-4 ring-success/20" : "bg-muted-foreground/40"
            }`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="text-xs sm:text-sm font-semibold text-foreground truncate">
                {wh.name || "Webhook Endpoint"}
              </h4>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/60 shrink-0">
                {wh.events}
              </span>
            </div>
            <p className="text-[11px] font-mono text-muted-foreground break-all mt-0.5 select-all" dir="ltr">
              {wh.url}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => onToggleActive(wh)}
            className={`text-[11px] px-2.5 py-1 rounded-lg font-medium border transition ${
              wh.isActive
                ? "bg-success/10 border-success/30 text-success dark:text-success"
                : "bg-muted/40 border-border/70 text-muted-foreground hover:bg-muted/60"
            }`}
          >
            {wh.isActive ? "نشط" : "معطل"}
          </button>
          <button
            type="button"
            onClick={() => onTest(wh)}
            disabled={isTesting}
            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg font-medium bg-warning/10 hover:bg-warning/20 border border-warning/30 text-warning dark:text-warning transition disabled:opacity-50"
            title="إرسال طلب تجريبي"
          >
            {isTesting ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
            <span>اختبار</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenLogs(wh)}
            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg font-medium bg-card hover:bg-muted/60 border border-border/70 text-foreground transition shadow-xs"
            title="عرض سجلات الإرسال"
          >
            <FileText className="w-3 h-3 text-muted-foreground" />
            <span>السجلات</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(wh)}
            className="p-1.5 rounded-lg border border-border/70 bg-card hover:bg-muted/60 text-muted-foreground hover:text-foreground transition shadow-xs"
            title="تعديل"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(wh.id)}
            className="p-1.5 rounded-lg border border-border/70 bg-card hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition shadow-xs"
            title="حذف"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Secret Key Row (Masked — Rotate only, never exposed after creation) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/20 border border-border/60 rounded-xl px-3 py-2 text-xs">
        <div className="flex items-center gap-2 font-mono text-[11px] min-w-0" dir="ltr">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="text-muted-foreground font-sans">Secret:</span>
          <span className="text-foreground truncate select-all">{maskedDisplay}</span>
          <span className="font-sans text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/50">
            محمي
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isRotating}
            onClick={() => onRotateSecret(wh)}
            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-md border border-border/60 bg-card hover:bg-muted text-foreground transition disabled:opacity-50"
            title="توليد سر توقيع جديد وإلغاء القديم"
          >
            {isRotating ? (
              <RefreshCw className="w-3 h-3 animate-spin" />
            ) : (
              <KeyRound className="w-3 h-3 text-primary" />
            )}
            <span>تدوير السر</span>
          </button>
        </div>
      </div>

      {/* Status & Telemetry Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="font-medium text-foreground">الحالة الأخيرة:</span>
            {wh.lastStatusCode ? (
              <span
                className={`font-mono font-bold px-1.5 py-0.2 rounded ${
                  wh.lastStatusCode >= 200 && wh.lastStatusCode < 300
                    ? "bg-success/10 text-success dark:text-success"
                    : "bg-destructive/10 text-destructive"
                }`}
              >
                HTTP {wh.lastStatusCode}
              </span>
            ) : (
              <span className="text-muted-foreground">لم يُرسل بعد</span>
            )}
          </span>

          <span className="flex items-center gap-1 font-mono tabular-nums">
            <span className="text-success dark:text-success font-semibold">{wh.successCount}</span>{" "}
            ناجح / <span className="text-destructive font-semibold">{wh.failureCount}</span> فاشل
          </span>
        </div>

        <div className="flex items-center gap-1 text-muted-foreground font-mono tabular-nums">
          <Clock className="w-3 h-3 text-muted-foreground/70" />
          <span>
            {wh.lastTriggeredAt
              ? `آخر إرسال: ${new Date(wh.lastTriggeredAt).toLocaleString("ar-EG")}`
              : "لم يُرسل أي طلب بعد"}
          </span>
        </div>
      </div>

      {wh.lastError && (
        <div className="p-2 rounded-xl border border-destructive/20 bg-destructive/10 text-destructive text-[11px] font-mono break-all">
          {wh.lastError}
        </div>
      )}
      {(wh.autoDisabledReason || wh.includeFields || wh.filters) && (
        <div className="flex flex-wrap gap-1.5 text-[10px]">
          {wh.autoDisabledReason && (
            <span className="px-2 py-0.5 rounded bg-destructive/10 text-destructive border border-destructive/30">
              {wh.autoDisabledReason}
            </span>
          )}
          {wh.includeFields && (
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground font-mono" dir="ltr">
              fields: {wh.includeFields}
            </span>
          )}
          {wh.filters?.statuses?.length ? (
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground font-mono" dir="ltr">
              statuses: {wh.filters.statuses.join(",")}
            </span>
          ) : null}
          {wh.filters?.minTotal !== undefined ? (
            <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground font-mono" dir="ltr">
              minTotal &gt;= {wh.filters.minTotal}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
};
