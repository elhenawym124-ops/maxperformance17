import React from "react";
import {
  GlobeAltIcon,
  DocumentTextIcon,
  CheckCircleIcon,
  PencilSquareIcon,
  PlusIcon,
  XCircleIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import type { Template, EventRow, TemplateSlot } from "../types";
import { parseTemplateButtons, resolveVariablesCustom, resolveVariablesForPreview } from "../utils";

export interface StatusTemplateSlotProps {
  slot: TemplateSlot;
  template: Template | null;
  status: EventRow;
  isLegacy?: boolean;
  isPreviewExpanded: boolean;
  onTogglePreview: () => void;
  onEdit: () => void;
  onCreate: () => void;
  onSwitch?: () => void;
  onUnbind?: () => void;
  onDelete?: () => void;
  sampleVariables?: Record<string, string>;
}

export const StatusTemplateSlot: React.FC<StatusTemplateSlotProps> = ({
  slot,
  template,
  status,
  isLegacy,
  isPreviewExpanded,
  onTogglePreview,
  onEdit,
  onCreate,
  onSwitch,
  onUnbind,
  onDelete,
  sampleVariables,
}) => {
  const isMeta = slot === "meta";
  const bound = !!template?.metaTemplateName;
  const metaStatus = String(template?.metaTemplateStatus || "").toUpperCase();
  const hasContent = !!template?.content;
  const previewContent = hasContent ? template!.content : "";

  const colors = isMeta
    ? {
        border: "border-blue-200 dark:border-blue-800/40",
        badge: "bg-blue-100 text-info dark:bg-blue-900/30 dark:text-info",
        bg: "bg-blue-50/40 dark:bg-blue-900/10",
        accent: "text-info hover:bg-blue-50 dark:text-info dark:hover:bg-blue-900/30",
      }
    : {
        border: "border-emerald-200 dark:border-emerald-800/40",
        badge: "bg-emerald-100 text-success dark:bg-emerald-900/30 dark:text-emerald-400",
        bg: "bg-emerald-50/40 dark:bg-emerald-900/10",
        accent: "text-success hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30",
      };

  const statusBadge = isMeta
    ? bound
      ? metaStatus === "APPROVED"
        ? "bg-green-100 text-success dark:bg-green-900/30 dark:text-green-400"
        : metaStatus === "REJECTED"
          ? "bg-red-100 text-destructive dark:bg-red-900/30 dark:text-destructive"
          : "bg-amber-100 text-warning dark:bg-amber-900/30 dark:text-amber-400"
      : template
        ? "bg-muted text-muted-foreground dark:bg-slate-800 dark:text-muted-foreground"
        : "bg-amber-100 text-warning dark:bg-amber-900/30 dark:text-amber-400"
    : template
      ? "bg-green-100 text-success dark:bg-green-900/30 dark:text-green-400"
      : "bg-amber-100 text-warning dark:bg-amber-900/30 dark:text-amber-400";

  const statusLabel = isMeta
    ? bound
      ? metaStatus === "APPROVED"
        ? "معتمد"
        : metaStatus === "REJECTED"
          ? "مرفوض"
          : metaStatus
            ? metaStatus
            : "قيد المراجعة"
      : template
        ? "محفوظ (بدون ربط)"
        : "بدون قالب"
    : template
      ? "يوجد قالب"
      : "بدون قالب";

  const resolvedText = sampleVariables
    ? resolveVariablesCustom(previewContent, sampleVariables)
    : resolveVariablesForPreview(previewContent);

  return (
    <div
      data-testid={`${slot}-slot-${status.id}`}
      className={`min-w-0 overflow-hidden rounded-lg border p-3 ${colors.border} ${colors.bg}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${colors.badge}`}>
          {isMeta ? <GlobeAltIcon className="h-3 w-3" /> : <DocumentTextIcon className="h-3 w-3" />}
          {isMeta ? "قالب ميتا" : "واتساب عادي"}
        </span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusBadge}`}>
          {isMeta && bound ? <CheckCircleIcon className="h-3 w-3" /> : null}
          {statusLabel}
        </span>
      </div>

      {isMeta && bound && template?.metaTemplateName && (
        <p className="mt-1.5 truncate font-mono text-[11px] text-info dark:text-blue-300" dir="ltr">
          {template.metaTemplateName}
          {isLegacy ? " (توصيف قديم)" : ""}
        </p>
      )}

      <div className="mt-1.5 min-h-[2.75rem]">
        {template ? (
          <>
            <p className="truncate text-sm font-semibold text-foreground">
              {template.name || "قالب غير مسمّى"}
            </p>
            {hasContent && (
              <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                {resolvedText}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {isMeta
              ? "لا يوجد قالب ميتا - اضغط «إنشاء قالب ميتا» لتأليف رسالة وإرسالها لميتا للمراجعة، أو «اختيار قالب معتمد» لربط قالب معتمد موجود"
              : "لا يوجد قالب واتساب عادي - استخدم زر الإنشاء"}
          </p>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {hasContent && (
          <button
            onClick={onTogglePreview}
            className="flex items-center gap-1 rounded-lg bg-card/80 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:bg-card"
          >
            <DocumentTextIcon className="h-3 w-3" />
            {isPreviewExpanded ? "إخفاء" : "معاينة"}
          </button>
        )}
        {isMeta && (
          <button
            onClick={onSwitch}
            disabled={!status.notifyCustomer}
            title={!status.notifyCustomer ? "فعّل الإشعار أولاً" : ""}
            className="flex items-center gap-1 rounded-lg bg-card/80 px-2.5 py-1.5 text-[11px] font-medium text-info transition hover:bg-card dark:text-info disabled:opacity-50"
          >
            <GlobeAltIcon className="h-3 w-3" />
            {bound ? "تغيير القالب" : "اختيار قالب معتمد"}
          </button>
        )}
        {template ? (
          <button
            onClick={onEdit}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${colors.accent}`}
          >
            <PencilSquareIcon className="h-3 w-3" />
            {isMeta ? "تعديل المحتوى" : "تعديل"}
          </button>
        ) : onCreate ? (
          <button
            onClick={onCreate}
            disabled={!status.notifyCustomer}
            title={!status.notifyCustomer ? "فعّل الإشعار أولاً" : ""}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground ${
              isMeta ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-primary text-primary-foreground hover:bg-primary/90"
            }`}
          >
            <PlusIcon className="h-3 w-3" />
            {isMeta ? "إنشاء قالب ميتا" : "إنشاء"}
          </button>
        ) : null}
        {isMeta && bound && onUnbind && (
          <button
            onClick={onUnbind}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-destructive transition hover:bg-red-50 dark:text-destructive dark:hover:bg-red-900/20"
          >
            <XCircleIcon className="h-3 w-3" />
            فك الربط
          </button>
        )}
        {template && onDelete && (
          <button
            onClick={onDelete}
            title="حذف القالب"
            aria-label="حذف القالب"
            className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-destructive transition hover:bg-red-50 dark:text-destructive dark:hover:bg-red-900/20"
          >
            <TrashIcon className="h-3 w-3" />
            حذف
          </button>
        )}
      </div>

      {hasContent && isPreviewExpanded && (
        <div className="mt-2 rounded-md bg-card/80 p-2">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            المعاينة الكاملة
          </p>
          <p className="whitespace-pre-wrap break-words text-xs text-foreground">
            {resolvedText}
          </p>
          {template?.hasButtons && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {parseTemplateButtons(template?.buttons).map((b, i) => (
                <span
                  key={i}
                  className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                >
                  {b.text || b.id}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default StatusTemplateSlot;
