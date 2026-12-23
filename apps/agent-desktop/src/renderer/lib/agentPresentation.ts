import { Bot, Briefcase, Headset, LineChart, Megaphone, Package, PenTool, Users } from 'lucide-react';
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
};

const FALLBACK: RoleMeta = { label: 'وكيل', icon: Bot };

export function agentPresentation(agent: { role?: string | null; departmentName?: string | null }): RoleMeta {
  const meta = (agent.role && ROLE_META[agent.role]) || FALLBACK;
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
