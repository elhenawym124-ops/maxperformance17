import React from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { toFacebookAdsDateInput } from "../../../utils/facebookAdsReportFilters";

export const STORAGE_KEY = "facebook-ad-details-date-range";

export const getDefaultDateRange = () => {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 29);

  return {
    startDate: toFacebookAdsDateInput(start),
    endDate: toFacebookAdsDateInput(end),
  };
};

export const getStoredDateRange = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return getDefaultDateRange();
    const parsed = JSON.parse(stored) as {
      startDate?: string;
      endDate?: string;
    };
    return {
      startDate: parsed.startDate || getDefaultDateRange().startDate,
      endDate: parsed.endDate || getDefaultDateRange().endDate,
    };
  } catch {
    return getDefaultDateRange();
  }
};

export const getApiErrorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === "object" && "response" in error) {
    const response = error.response as {
      data?: { error?: string };
    };

    if (typeof response.data?.error === "string") {
      return response.data.error;
    }
  }

  return fallback;
};

export const getSafeNumber = (value?: number) =>
  Number.isFinite(Number(value)) ? Number(value) : 0;

type ResultLabels = { title: [string, string]; cost: [string, string] };
const CLICK_LABELS: ResultLabels = { title: ["النقرات", "Clicks"], cost: ["تكلفة النقرة", "Cost per click"] };
const RESULT_LABELS: Record<string, ResultLabels> = {
  MESSAGE: { title: ["المحادثات", "Conversations"], cost: ["تكلفة المحادثة", "Cost per conversation"] },
  LEAD: { title: ["العملاء المحتملون", "Leads"], cost: ["تكلفة العميل المحتمل", "Cost per lead"] },
  ENGAGEMENT: { title: ["التفاعل", "Engagement"], cost: ["تكلفة التفاعل", "Cost per engagement"] },
  VIDEO_VIEW: { title: ["مشاهدات الفيديو", "Video views"], cost: ["تكلفة المشاهدة", "Cost per view"] },
  LANDING_PAGE_VIEW: { title: ["زيارات الصفحة", "Page visits"], cost: ["تكلفة الزيارة", "Cost per visit"] },
  LINK_CLICK: { title: ["نقرات الرابط", "Link clicks"], cost: ["تكلفة نقرة الرابط", "Cost per link click"] },
  REACH: { title: ["الوصول", "Reach"], cost: ["تكلفة ألف وصول", "Cost per 1,000 reach"] },
};

export const getResultLabels = (type?: string | null, isEn = false) => {
  const labels = RESULT_LABELS[type || ""] || CLICK_LABELS;
  const index = isEn ? 1 : 0;
  return { title: labels.title[index], cost: labels.cost[index] };
};

export const getCreativePayload = (creative: unknown): Record<string, unknown> => {
  if (!creative) return {};
  if (typeof creative === "object") return creative as Record<string, unknown>;

  if (typeof creative === "string") {
    try {
      const parsed = JSON.parse(creative);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  return {};
};

export const getStatusLabel = (status?: string, isEn = false) => {
  const labels: Record<string, string> = {
    ACTIVE: isEn ? "Active" : "نشط",
    PAUSED: isEn ? "Paused" : "متوقف",
    ARCHIVED: isEn ? "Archived" : "مؤرشف",
    DELETED: isEn ? "Deleted" : "محذوف",
    IN_PROCESS: isEn ? "In Process" : "قيد المعالجة",
    WITH_ISSUES: isEn ? "With Issues" : "به مشاكل",
    DISAPPROVED: isEn ? "Disapproved" : "مرفوض",
  };

  return labels[status || ""] || status || (isEn ? "Unspecified" : "غير محدد");
};

export const getStatusBadge = (status?: string) => {
  const normalized = status || "";
  if (normalized === "ACTIVE") {
    return "border-success bg-success/10 text-success";
  }
  if (normalized === "PAUSED") {
    return "border-warning bg-warning/10 text-warning";
  }
  if (["DISAPPROVED", "WITH_ISSUES", "DELETED"].includes(normalized)) {
    return "border-destructive bg-destructive/10 text-destructive";
  }
  return "border-border bg-muted text-foreground";
};

export const getVerdictClass = (tone?: string) => {
  const classes: Record<string, string> = {
    green: "border-success bg-success/10 text-success",
    red: "border-destructive bg-destructive/10 text-destructive",
    amber: "border-warning bg-warning/10 text-warning",
    blue: "border-primary bg-primary/10 text-primary",
    slate: "border-border bg-muted text-foreground",
  };

  return classes[tone || "slate"] || classes["slate"];
};

export const getPriorityClass = (priority?: string) => {
  if (priority === "HIGH") return "border-destructive bg-destructive/10 text-destructive";
  if (priority === "MEDIUM") {
    return "border-warning bg-warning/10 text-warning";
  }
  return "border-border bg-muted text-foreground";
};

export const getPreviewHtml = (preview: unknown[]) => {
  const first = preview?.[0];
  if (first && typeof first === "object" && "body" in first) {
    return String((first as { body?: string }).body || "");
  }

  return "";
};

export const InfoLine = ({
  label,
  value,
  notAvailableText = "غير متاح",
}: {
  label: string;
  value?: string;
  notAvailableText?: string;
}) => (
  <div className="rounded-lg border border-border bg-muted p-2">
    <p className="text-[11px] font-bold text-muted-foreground">{label}</p>
    <p className="mt-1 truncate text-sm font-bold text-foreground">
      {value || notAvailableText}
    </p>
  </div>
);

export const QualityLine = ({
  label,
  value,
  notAvailableText = "غير متاح",
}: {
  label: string;
  value?: string;
  notAvailableText?: string;
}) => (
  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-3 py-2">
    <span className="text-xs font-bold text-muted-foreground">{label}</span>
    <span className="text-sm font-black text-foreground">{value || notAvailableText}</span>
  </div>
);

export const HealthLine = ({
  ok,
  label,
  value,
}: {
  ok: boolean;
  label: string;
  value: string;
}) => (
  <div className="flex items-start gap-2 rounded-lg border border-border bg-muted p-2">
    {ok ? (
      <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-success" />
    ) : (
      <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
    )}
    <div className="min-w-0">
      <p className="text-[11px] font-bold text-muted-foreground">{label}</p>
      <p className="truncate text-sm font-bold text-foreground">{value}</p>
    </div>
  </div>
);
