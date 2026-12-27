export interface PlatformEscalationItem {
  id: string;
  company_id: string;
  companyName?: string;
  agent_id?: string | null;
  agent_role?: string | null;
  agent_name?: string | null;
  category: string;
  severity: string;
  title: string;
  user_goal: string;
  summary: string;
  failed_tool?: string | null;
  error_excerpt?: string | null;
  occurrences_count: number;
  status: string;
  ai_triage_verdict?: string | null;
  ai_triage_notes?: string | null;
  ai_matched_capabilities?: string[];
  platform_reply?: string | null;
  resolved_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface GroupedDemandItem {
  dedup_key: string;
  title: string;
  category: string;
  failed_tool?: string | null;
  companies_count: number;
  total_occurrences: number;
  latest_status: string;
}

export interface SummaryCounts {
  total: number;
  submitted: number;
  answered: number;
  confirmed_for_devs: number;
  shipped: number;
  rejected: number;
}

export const STATUS_META: Record<string, { label: string; tone: string }> = {
  submitted: { label: "بانتظار التقييم", tone: "bg-warning/15 text-warning-foreground dark:text-warning border-warning/40" },
  triaging: { label: "قيد الفحص", tone: "bg-primary/10 text-primary border-primary/30" },
  answered: { label: "تم الرد بالحل", tone: "bg-success/10 text-success border-success/30" },
  confirmed_for_devs: { label: "مؤكد للمطورين", tone: "bg-persimmon-tint text-persimmon-hover border-persimmon/40" },
  shipped: { label: "تم الإطلاق", tone: "bg-primary/15 text-primary border-primary/30" },
  rejected: { label: "مغلق", tone: "bg-muted text-muted-foreground border-border" },
};

export const VERDICT_META: Record<string, { label: string; tone: string }> = {
  solvable_now: { label: "محلول بميزة موجودة", tone: "bg-success/10 text-success border-success/30" },
  real_issue_for_devs: { label: "يحتاج تطوير / إصلاح", tone: "bg-persimmon-tint text-persimmon-hover border-persimmon/40" },
  needs_info: { label: "يحتاج مراجعة بشرية", tone: "bg-warning/15 text-warning-foreground dark:text-warning border-warning/40" },
};

export const CATEGORY_LABELS: Record<string, string> = {
  bug: "عطل تقني",
  missing_feature: "ميزة غير متوفرة",
  integration_issue: "مشكلة ربط",
  config_help: "مساعدة إعدادات",
};
