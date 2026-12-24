import { Clock, FileCheck, FileText, CalendarCheck, ShieldAlert } from "lucide-react";
import { ActionKind, CounterKey } from "./types";

export const MANAGER_ROLES = ["SUPER_ADMIN", "COMPANY_ADMIN", "OWNER", "MANAGER"];

export const canManageRadiology = (): boolean => {
  try {
    return MANAGER_ROLES.includes((JSON.parse(localStorage.getItem("user") || "{}") as { role?: string }).role || "");
  } catch {
    return false;
  }
};

export const ACTION_META: Record<ActionKind, { labelKey: string; messageKey: string; toastKey: string; cls: string }> = {
  review: {
    labelKey: "radiology.reports.review",
    messageKey: "radiology.reports.reviewConfirm",
    toastKey: "radiology.reports.reviewedToast",
    cls: "border-warning text-warning bg-warning/10 hover:bg-warning/20 dark:border-warning dark:text-warning dark:bg-warning/15 dark:hover:bg-warning/25",
  },
  sign: {
    labelKey: "radiology.reports.sign",
    messageKey: "radiology.reports.signConfirm",
    toastKey: "radiology.reports.signedToast",
    cls: "border-success text-success bg-success/10 hover:bg-success/20 dark:border-success dark:text-success dark:bg-success/15 dark:hover:bg-success/25",
  },
  deliver: {
    labelKey: "radiology.reports.deliver",
    messageKey: "radiology.reports.deliverConfirm",
    toastKey: "radiology.reports.deliveredToast",
    cls: "border-success text-success bg-success/10 hover:bg-success/20 dark:border-success dark:text-success dark:bg-success/15 dark:hover:bg-success/25",
  },
};

export const nextActionFor = (status: string): ActionKind | null => {
  switch (status) {
    case "DRAFT":
      return "review";
    case "REVIEWED":
      return "sign";
    case "SIGNED":
      return "deliver";
    default:
      return null;
  }
};

export const CLINICAL_PHRASES = [
  "الحالة ذات جودة فنية مناسبة.",
  "لا يوجد دليل على كسور حادة.",
  "المناطق الظليلة ضمن الحدود الطبيعية.",
];

export const IMPRESSION_PHRASES = [
  "تقرير ضمن الحدود الطبيعية.",
  "ينصح بمتابعة سريرية.",
  "ينصح بفحص إشعاعي إضافي للتوضيح.",
];

export const KPI_CARDS: Array<{ key: CounterKey; labelKey: string; icon: typeof FileText; iconCls: string }> = [
  { key: "total", labelKey: "radiology.reports.total", icon: FileText, iconCls: "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary" },
  { key: "awaitingReview", labelKey: "radiology.reports.awaitingReview", icon: Clock, iconCls: "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning" },
  { key: "awaitingSign", labelKey: "radiology.reports.awaitingSign", icon: FileCheck, iconCls: "bg-success/10 text-success dark:bg-success/15 dark:text-success" },
  { key: "deliveredToday", labelKey: "radiology.reports.deliveredToday", icon: CalendarCheck, iconCls: "bg-success/10 text-success dark:bg-success/15 dark:text-success" },
  { key: "critical", labelKey: "radiology.reports.critical", icon: ShieldAlert, iconCls: "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive" },
];

export const ROLES = [
  { key: "typed", labelKey: "radiology.reports.typedBy", field: "typedBy" },
  { key: "reviewed", labelKey: "radiology.reports.reviewedBy", field: "reviewedBy" },
  { key: "signed", labelKey: "radiology.reports.signedBy", field: "signedBy" },
] as const;

export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("ar-EG") : "…");
