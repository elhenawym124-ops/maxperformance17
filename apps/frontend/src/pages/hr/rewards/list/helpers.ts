import { RewardUiStatus } from "../rewardRecordUtils";
import { RewardListFilters } from "./types";

export const REWARD_STATUS_BADGE_CONFIG: Record<
  RewardUiStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: "قيد الانتظار",
    className: "bg-warning/10 text-warning",
  },
  APPROVED: {
    label: "معتمد",
    className: "bg-success/10 text-success",
  },
  APPLIED: {
    label: "مطبق",
    className: "bg-info/10 text-primary",
  },
  REJECTED: {
    label: "مرفوض",
    className: "bg-destructive/10 text-destructive",
  },
  VOIDED: {
    label: "ملغي",
    className: "bg-muted text-foreground",
  },
};

export const REWARD_CATEGORY_BADGE_CONFIG: Record<
  string,
  { label: string; className: string }
> = {
  ATTENDANCE: {
    label: "حضور وانضباط",
    className: "bg-info/10 text-primary",
  },
  PERFORMANCE: {
    label: "أداء متميز",
    className: "bg-primary/10 text-primary",
  },
  ACHIEVEMENT: {
    label: "إنجاز",
    className: "bg-success/10 text-success",
  },
  SEASONAL: {
    label: "موسمية",
    className: "bg-warning/10 text-warning",
  },
  TEAM_BASED: {
    label: "فريق",
    className: "bg-info/10 text-primary",
  },
  COMPANY_WIDE: { label: "عامة", className: "bg-primary/10 text-primary" },
  TARGET_ACHIEVEMENT: {
    label: "تحقيق تارجت",
    className: "bg-success/10 text-success",
  },
  TARGET_EXCEED: {
    label: "تجاوز تارجت",
    className: "bg-info/10 text-info",
  },
  PUNCTUALITY: {
    label: "التزام بالمواعيد",
    className: "bg-info/10 text-info",
  },
  NO_ABSENCE: {
    label: "عدم غياب",
    className: "bg-success/10 text-success",
  },
  QUALITY: {
    label: "جودة العمل",
    className: "bg-primary/10 text-primary",
  },
  EMPLOYEE_OF_MONTH: {
    label: "موظف الشهر",
    className: "bg-warning/10 text-warning",
  },
  INITIATIVE: {
    label: "مبادرة مميزة",
    className: "bg-destructive/10 text-destructive",
  },
  PROJECT_SUCCESS: {
    label: "مشروع ناجح",
    className: "bg-success/10 text-success",
  },
  SALES: { label: "مبيعات", className: "bg-info/10 text-primary" },
  ADMINISTRATIVE: {
    label: "مكافأة إدارية",
    className: "bg-muted text-foreground",
  },
  OTHER: { label: "أخرى", className: "bg-muted text-foreground" },
};

export const getRewardCategoryBadgeConfig = (category: string) =>
  REWARD_CATEGORY_BADGE_CONFIG[category] || REWARD_CATEGORY_BADGE_CONFIG.OTHER;

export const createDefaultRewardFilters = (): RewardListFilters => ({
  search: "",
  status: "",
  category: "",
  month: "",
  year: new Date().getFullYear().toString(),
  userId: "",
  rewardTypeId: "",
});
