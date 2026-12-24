import { Bot, Briefcase, GraduationCap, Headset, HeartPulse, LineChart, Megaphone, Package, PenTool, Truck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface RoleMeta {
  label: string;
  icon: LucideIcon;
}

/** Role → Arabic label and icon. The server's department name wins when it has one. */
const ROLE_META: Record<string, RoleMeta> = {
  CEO: { label: 'المدير التنفيذي', icon: Briefcase },
  MEDIA_BUYER: { label: 'مسؤول الإعلانات', icon: Megaphone },
  MARKETING: { label: 'التسويق', icon: Megaphone },
  SALES_REP: { label: 'مندوب المبيعات', icon: Users },
  ORDER_CONFIRMATION: { label: 'تأكيد الطلبات', icon: Package },
  CREATIVE_STUDIO: { label: 'استوديو الإبداع', icon: PenTool },
  INVENTORY_PRICING: { label: 'المخزون والتسعير', icon: LineChart },
  SUPPORT: { label: 'خدمة العملاء', icon: Headset },
  CUSTOMER_SUPPORT: { label: 'خدمة العملاء', icon: Headset },
  EXECUTIVE_ASSISTANT: { label: 'المساعد التنفيذي', icon: Briefcase },
  STORE_MANAGER: { label: 'مدير المتجر', icon: Briefcase },
  GROWTH_DIRECTOR: { label: 'مدير النمو', icon: LineChart },
  AGENCY_MANAGER: { label: 'مدير الوكالة', icon: Briefcase },
  BROWSER_COPILOT: { label: 'مساعد المتصفح', icon: Bot },
  SALES: { label: 'المبيعات', icon: Users },
  SAS_SALES: { label: 'مبيعات فيسبوك والكتالوج', icon: Users },
  SMART_SELLER: { label: 'البائع الذكي', icon: Users },
  FACEBOOK_SALES_SUPPORT: { label: 'مبيعات وخدمة الصفحات', icon: Headset },
  ORDER: { label: 'الطلبات', icon: Package },
  VOICE_ORDER_CONFIRMATION: { label: 'التأكيد بالاتصال', icon: Headset },
  SHIPPING: { label: 'الشحن', icon: Truck },
  INVENTORY: { label: 'المخزون والتسعير', icon: Package },
  STOCK_TARGET_MONITOR: { label: 'المخزون والمستهدفات', icon: LineChart },
  PRODUCT_CREATOR: { label: 'إدراج المنتجات', icon: Package },
  COMPETITOR: { label: 'تحليل المنافسين', icon: LineChart },
  CONTENT_ANALYST: { label: 'تحليل المحتوى', icon: LineChart },
  AOV_SPECIALIST: { label: 'رفع متوسط الطلب', icon: LineChart },
  HR_ASSISTANT: { label: 'شؤون الموظفين', icon: Users },
  EDUCATION_CENTER: { label: 'المركز التعليمي', icon: GraduationCap },
  ACADEMY_GRADER: { label: 'تصحيح التمارين', icon: GraduationCap },
  COURSE_COACH: { label: 'كوتش الدورات', icon: GraduationCap },
  MEDICAL_CENTER: { label: 'المركز الطبي', icon: HeartPulse },
  MEDICAL_CENTER_MANAGER: { label: 'مدير المركز الطبي', icon: HeartPulse },
  PHYSIOTHERAPY: { label: 'العلاج الطبيعي', icon: HeartPulse },
  DENTAL: { label: 'عيادة الأسنان', icon: HeartPulse },
  AESTHETIC: { label: 'التجميل والعناية', icon: HeartPulse },
  MEDICAL_LAB: { label: 'التحاليل الطبية', icon: HeartPulse },
  MENTAL_HEALTH: { label: 'الدعم النفسي', icon: HeartPulse },
  HOTEL: { label: 'الفندق', icon: Bot },
};

const FALLBACK: RoleMeta = { label: 'وكيل', icon: Bot };

export function agentPresentation(agent: { role?: string | null; departmentName?: string | null }): RoleMeta {
  const meta = (agent.role && ROLE_META[agent.role.toUpperCase()]) || FALLBACK;
  return { label: agent.departmentName?.trim() || meta.label, icon: meta.icon };
}

/** Branding logos may arrive as site-relative paths; resolve them against the configured server. */
export function resolveLogoUrl(logo: string | null | undefined, serverUrl: string): string | null {
  if (!logo) return null;
  if (/^https?:\/\//i.test(logo) || logo.startsWith('data:')) return logo;
  return `${serverUrl.replace(/\/+$/, '')}/${logo.replace(/^\/+/, '')}`;
}

export function initialOf(name: string): string {
  return (name || 'M').trim().charAt(0).toUpperCase() || 'M';
}
