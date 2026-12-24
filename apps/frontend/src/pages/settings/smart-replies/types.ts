export type SmartReplyChannel =
  | "WHATSAPP"
  | "FACEBOOK"
  | "INSTAGRAM"
  | "TIKTOK"
  | "TELEGRAM_USER"
  | "TELEGRAM_BOT";

export interface AutoReplyTemplate {
  id: string;
  name: string;
  type: "greeting" | "thanks" | "confirmation" | "farewell" | "custom";
  channels?: SmartReplyChannel[];
  keywords: string[];
  responses: string[];
  isDefault?: boolean;
}

export interface SmartRepliesSettingsData {
  enabled: boolean;
  channels: SmartReplyChannel[];
  templates: AutoReplyTemplate[];
}

export interface ChannelConfig {
  id: SmartReplyChannel;
  label: string;
  shortLabel: string;
  activeClass: string;
  inactiveClass: string;
  badgeClass: string;
}

export const DEFAULT_CHANNELS: SmartReplyChannel[] = [
  "WHATSAPP",
  "FACEBOOK",
  "INSTAGRAM",
];

export const ALL_CHANNELS: ChannelConfig[] = [
  {
    id: "WHATSAPP",
    label: "واتساب (WhatsApp)",
    shortLabel: "واتساب",
    activeClass:
      "bg-success/10 text-success border-success dark:bg-success/15 dark:text-success dark:border-success shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-success/10 text-success dark:bg-success/15 dark:text-success border-success/80 dark:border-success/80",
  },
  {
    id: "FACEBOOK",
    label: "فيسبوك ماسنجر (Messenger)",
    shortLabel: "ماسنجر",
    activeClass:
      "bg-primary/10 text-primary border-primary dark:bg-primary/15 dark:text-primary dark:border-primary shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-info/10 text-primary dark:bg-primary/15 dark:text-primary border-primary/80 dark:border-primary/80",
  },
  {
    id: "INSTAGRAM",
    label: "إنستغرام (Instagram)",
    shortLabel: "إنستغرام",
    activeClass:
      "bg-primary/10 text-primary border-primary dark:bg-primary/15 dark:text-primary dark:border-primary shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary border-primary/80 dark:border-primary/80",
  },
  {
    id: "TIKTOK",
    label: "تيك توك (TikTok)",
    shortLabel: "تيك توك",
    activeClass:
      "bg-muted text-white border-border dark:bg-muted dark:text-foreground dark:border-border shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground border-border dark:border-border",
  },
  {
    id: "TELEGRAM_USER",
    label: "تلجرام - حساب شخصي (User)",
    shortLabel: "تلجرام يوزر",
    activeClass:
      "bg-info/10 text-info border-info dark:bg-info/15 dark:text-info dark:border-info shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-info/10 text-info dark:bg-info/15 dark:text-info border-info/80 dark:border-info/80",
  },
  {
    id: "TELEGRAM_BOT",
    label: "تلجرام - بوت (Bot)",
    shortLabel: "تلجرام بوت",
    activeClass:
      "bg-info/10 text-info border-info dark:bg-info/15 dark:text-info dark:border-info shadow-xs",
    inactiveClass:
      "bg-muted text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border hover:bg-muted dark:hover:bg-muted",
    badgeClass:
      "bg-info/10 text-info dark:bg-info/15 dark:text-info border-info/80 dark:border-info/80",
  },
];
