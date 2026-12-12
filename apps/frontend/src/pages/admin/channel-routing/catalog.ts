import { Bot, Globe, Instagram, Megaphone, MessagesSquare, Package, Phone, Send, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ChannelGroup = "messaging" | "workspace";

export interface ChannelDef {
  key: string;
  label: string;
  labelAr: string;
  caption?: string;
  captionAr?: string;
  icon: LucideIcon;
  group: ChannelGroup;
  tool: string;
}

/**
 * Single source of truth for routable channels. Order defines the render order
 * inside each group (messaging first, then workspace surfaces).
 */
export const CHANNELS: ChannelDef[] = [
  { key: "MESSENGER", label: "Messenger", labelAr: "ماسنجر", icon: MessagesSquare, group: "messaging", tool: "facebook.reply" },
  { key: "WHATSAPP", label: "WhatsApp", labelAr: "واتساب", icon: Phone, group: "messaging", tool: "whatsapp.send" },
  { key: "INSTAGRAM", label: "Instagram", labelAr: "انستغرام", icon: Instagram, group: "messaging", tool: "" },
  { key: "TELEGRAM", label: "Telegram", labelAr: "تيليجرام", icon: Send, group: "messaging", tool: "" },
  { key: "WEB_CHAT", label: "Website chat", labelAr: "شات الموقع", icon: Globe, group: "messaging", tool: "" },
  {
    key: "DASHBOARD",
    label: "Executive assistant",
    labelAr: "المساعد التنفيذي",
    caption: "The agent you link here is the one responding in Executive Assistant (Ctrl+J)",
    captionAr: "الوكيل اللي بتربطه هنا هو نفسه اللي بيرد في المساعد التنفيذي (Ctrl+J)",
    icon: Bot,
    group: "workspace",
    tool: "",
  },
  {
    key: "WHATSAPP_ADMIN",
    label: "Manager WhatsApp",
    labelAr: "واتساب المدير",
    caption: "Answers the admin numbers registered under Users — not customers",
    captionAr: "يرد على أرقام الإدارة المسجلة في المستخدمين — مش العملاء",
    icon: ShieldCheck,
    group: "workspace",
    tool: "",
  },
  { key: "MARKETING_STUDIO", label: "Marketing studio", labelAr: "استوديو التسويق", icon: Megaphone, group: "workspace", tool: "facebook_ad_create_full_draft" },
  { key: "INVENTORY_STUDIO", label: "Inventory studio", labelAr: "استوديو المخزون", icon: Package, group: "workspace", tool: "inventory_check" },
];

export const MESSAGING_CHANNELS = CHANNELS.filter((c) => c.group === "messaging");
export const WORKSPACE_CHANNELS = CHANNELS.filter((c) => c.group === "workspace");
