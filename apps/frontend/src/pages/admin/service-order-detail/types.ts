import { ServiceMediaFile } from "../../../components/services/MediaUploadZone";

export type { ServiceMediaFile };

export const STATUS_MAP: Record<string, { label: string; color: string; badge: string }> = {
  NEW: {
    label: "جديد",
    color: "bg-primary/10 text-primary border-primary dark:bg-primary/40 dark:text-primary dark:border-primary",
    badge: "bg-primary",
  },
  IN_PROGRESS: {
    label: "قيد التنفيذ",
    color: "bg-warning/10 text-warning border-warning dark:bg-warning/40 dark:text-warning dark:border-warning",
    badge: "bg-warning",
  },
  COMPLETED: {
    label: "مكتمل",
    color: "bg-success/10 text-success border-success dark:bg-success/40 dark:text-success dark:border-success",
    badge: "bg-success",
  },
  CANCELLED: {
    label: "ملغي",
    color: "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/40 dark:text-destructive dark:border-destructive",
    badge: "bg-destructive",
  },
};

export const PAYMENT_STATUS_MAP: Record<string, { label: string; color: string; badge: string }> = {
  UNPAID: {
    label: "غير مدفوع",
    color: "bg-destructive/10 text-destructive border-destructive dark:bg-destructive/40 dark:text-destructive dark:border-destructive",
    badge: "bg-destructive",
  },
  PARTIALLY_PAID: {
    label: "مدفوع جزئياً (عربون)",
    color: "bg-warning/10 text-warning border-warning dark:bg-warning/40 dark:text-warning dark:border-warning",
    badge: "bg-warning",
  },
  PAID: {
    label: "مدفوع بالكامل",
    color: "bg-success/10 text-success border-success dark:bg-success/40 dark:text-success dark:border-success",
    badge: "bg-success",
  },
  REFUNDED: {
    label: "مسترد",
    color: "bg-muted text-foreground border-border dark:bg-muted dark:text-muted-foreground dark:border-border",
    badge: "bg-muted",
  },
};

export const PAYMENT_METHOD_NAMES: Record<string, string> = {
  CASH: "نقداً (كاش)",
  VODAFONE_CASH: "فودافون كاش / محافظ",
  INSTAPAY: "إنستاباي (InstaPay)",
  BANK_TRANSFER: "تحويل بنكي",
  CARD: "بطاقة دفع إلكتروني",
  OTHER: "أخرى",
};

export interface PaymentFormState {
  totalAmount: number;
  newPaymentAmount: string;
  paymentMethod: string;
  newPaymentNote: string;
}

export const formatFileSize = (bytes?: number) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  "Content-Type": "application/json",
});
