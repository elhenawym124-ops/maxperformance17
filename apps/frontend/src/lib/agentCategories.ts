import {
  Briefcase,
  Headphones,
  GraduationCap,
  Hotel,
  Megaphone,
  Package,
  Rocket,
  Stethoscope,
  TrendingUp,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Merchant-facing agent categories — mirrors apps/backend/services/agentCategoryService.js
 * (single source of truth for role→category lives on the backend; this file only
 * carries display labels/icons for the UI).
 */
export const AGENT_CATEGORIES = [
  { id: "executive", label: "الإدارة التنفيذية" },
  { id: "sales", label: "المبيعات" },
  { id: "support", label: "خدمة العملاء" },
  { id: "operations", label: "الطلبات والشحن والمخزون" },
  { id: "marketing", label: "التسويق والإعلانات" },
  { id: "growth", label: "النمو ورفع AOV" },
  { id: "healthcare", label: "القطاع الطبي والتجميل" },
  { id: "education", label: "التعليم والأكاديميات" },
  { id: "hospitality", label: "الفنادق والضيافة" },
  { id: "hr", label: "الموارد البشرية" },
] as const;

export type AgentCategoryId = (typeof AGENT_CATEGORIES)[number]["id"];

export const AGENT_CATEGORY_ICONS: Record<AgentCategoryId, LucideIcon> = {
  executive: Briefcase,
  sales: TrendingUp,
  support: Headphones,
  operations: Package,
  marketing: Megaphone,
  growth: Rocket,
  healthcare: Stethoscope,
  education: GraduationCap,
  hospitality: Hotel,
  hr: Users,
};

export const AGENT_CATEGORY_LABELS: Record<string, string> = {
  executive: "الإدارة التنفيذية",
  sales: "المبيعات",
  support: "خدمة العملاء",
  operations: "الطلبات والشحن والمخزون",
  marketing: "التسويق والإعلانات",
  growth: "النمو ورفع AOV",
  healthcare: "القطاع الطبي والتجميل",
  education: "التعليم والأكاديميات",
  hospitality: "الفنادق والضيافة",
  hr: "الموارد البشرية",
};

export function getAgentCategoryLabel(category?: string | null): string {
  return (category && AGENT_CATEGORY_LABELS[category]) || AGENT_CATEGORY_LABELS["executive"];
}

/** Arabic display labels for the roles declared in roles.manifest.yaml. */
const AGENT_ROLE_LABELS: Record<string, string> = {
  EXECUTIVE_ASSISTANT: "المساعد التنفيذي",
  BROWSER_COPILOT: "مساعد المتصفح",
  STORE_MANAGER: "مدير المتجر",
  CEO: "المدير التنفيذي",
  MANAGER_CEO: "المدير التنفيذي",
  SALES: "مبيعات",
  SALES_REP: "مندوب مبيعات",
  SAS_SALES: "مبيعات فيسبوك والكتالوج",
  SMART_SELLER: "بائع ذكي",
  FACEBOOK_SALES_SUPPORT: "مبيعات وخدمة الصفحات",
  SUPPORT: "دعم فني",
  ORDER: "طلبات",
  ORDER_CONFIRMATION: "تأكيد الطلبات",
  VOICE_ORDER_CONFIRMATION: "تأكيد بالاتصال",
  SHIPPING: "شحن ولوجستيات",
  INVENTORY: "مخزون وتسعير",
  PRODUCT_CREATOR: "إدراج منتجات",
  STOCK_TARGET_MONITOR: "مراقبة مخزون ومستهدفات",
  MARKETING: "تسويق",
  MEDIA_BUYER: "مشتري إعلانات",
  COMPETITOR: "تحليل منافسين",
  AOV_SPECIALIST: "رفع متوسط الطلب",
  AOV_ANALYST: "محلل AOV",
  AOV_EXECUTOR: "منفذ عروض",
  AOV_AUDITOR: "مدقق أرقام",
  MEDICAL_CENTER: "مركز طبي",
  MEDICAL_CENTER_MANAGER: "مدير مركز طبي",
  PHYSIOTHERAPY: "علاج طبيعي",
  DENTAL: "عيادة أسنان",
  AESTHETIC: "تجميل وعناية",
  MEDICAL_LAB: "تحاليل طبية",
  MENTAL_HEALTH: "دعم نفسي",
  EDUCATION_CENTER: "مركز تعليمي",
  ACADEMY_GRADER: "تصحيح تمارين",
  COURSE_COACH: "كوتش دورات",
  HOTEL: "فندق",
  HR_ASSISTANT: "شؤون موظفين",
};

export function getAgentRoleLabel(role?: string | null): string {
  if (!role) return "";
  return AGENT_ROLE_LABELS[role.toUpperCase()] || role;
}
