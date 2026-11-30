export interface Stats {
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  deliveryRate: string;
  readRate: string;
  byCategory: Record<string, number>;
  byEvent: Record<string, number>;
}

export interface NotificationLog {
  id: string;
  recipientPhone: string;
  recipientName: string;
  category: string;
  eventType: string;
  content: string;
  status: string;
  sentAt: string;
  createdAt: string;
  failureReason: string | null;
  template?: { name: string };
  order?: { orderNumber: string };
  customer?: { firstName: string; lastName: string };
}

export interface WhatsAppAnalyticsProps {
  companyId?: string;
  companyName?: string;
  superAdminMode?: boolean;
}

export const STATUS_BADGE_CLASSES: Record<string, string> = {
  PENDING:
    "border-warning/70 bg-warning/10 text-warning dark:border-warning/40 dark:text-warning",
  QUEUED:
    "border-info/70 bg-info/10 text-info dark:border-info/40 dark:text-info",
  SENDING:
    "border-info/70 bg-info/10 text-info dark:border-info/40 dark:text-info",
  SENT:
    "border-success/70 bg-success/10 text-success dark:border-success/40 dark:text-success",
  DELIVERED:
    "border-success/70 bg-success/10 text-success dark:border-success/40 dark:text-success",
  READ: "border-primary/70 bg-primary/10 text-primary dark:border-primary/40 dark:text-primary",
  FAILED:
    "border-destructive/70 bg-destructive/10 text-destructive dark:border-destructive/40 dark:text-destructive",
  CANCELLED:
    "/70/70border-border bg-muted text-foreground dark:border-border dark:text-muted-foreground",
};
