import React from "react";
import {
  Check,
  CheckCheck,
  Clock,
  MessageCircle,
  XCircle,
} from "lucide-react";
import type {
  ReturnWhatsappLogItem,
  ReturnWhatsappStatus,
} from "../../../services/returnService";

export const WHATSAPP_STATUS_CONFIG: Record<
  ReturnWhatsappStatus,
  {
    label: string;
    badgeClass: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  READ: {
    label: "تمت القراءة",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    Icon: CheckCheck,
  },
  DELIVERED: {
    label: "تم الاستلام",
    badgeClass:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    Icon: CheckCheck,
  },
  SENT: {
    label: "تم الإرسال",
    badgeClass:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    Icon: Check,
  },
  PENDING: {
    label: "قيد الإرسال",
    badgeClass:
      "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    Icon: Clock,
  },
  FAILED: {
    label: "فشل الإرسال",
    badgeClass:
      "bg-rose-500/10 text-destructive border-destructive/25",
    Icon: XCircle,
  },
  NOT_SENT: {
    label: "لم يُرسل",
    badgeClass:
      "bg-muted/60 text-muted-foreground border-border/60",
    Icon: MessageCircle,
  },
};

export const WHATSAPP_EVENT_LABELS: Record<string, string> = {
  ORDER_CREATED: "إنشاء الطلب",
  ORDER_CONFIRMED: "تأكيد الطلب",
  ORDER_PROCESSING: "قيد التجهيز",
  ORDER_SHIPPED: "تم الشحن",
  ORDER_OUT_FOR_DELIVERY: "خرج للتوصيل",
  ORDER_DELIVERED: "تم التسليم",
  ORDER_CANCELLED: "إلغاء الطلب",
  ORDER_RETURNED: "إشعار مرتجع",
  RETURN_REQUESTED: "طلب إرجاع",
  RETURN_UNDER_REVIEW: "مراجعة المرتجع",
  RETURN_APPROVED: "قبول المرتجع",
  RETURN_REJECTED: "رفض المرتجع",
  RETURN_PICKUP_SCHEDULED: "موعد استلام المرتجع",
  RETURN_IN_TRANSIT: "المرتجع في الطريق",
  RETURN_RECEIVED: "تم استلام المرتجع",
  RETURN_INSPECTED: "تم فحص المرتجع",
  REFUND_PROCESSING: "معالجة الاسترداد",
  ORDER_REFUNDED: "تم الاسترداد",
  PARTIAL_REFUND: "استرداد جزئي",
  EXCHANGE_REQUESTED: "طلب استبدال",
  RETURNED_TO_SENDER: "مرتجع للمرسل",
};

export function getWhatsappEventLabel(
  log?: Pick<ReturnWhatsappLogItem, "eventType" | "rawEventType"> | null,
): string {
  if (!log) return "";
  if (log.eventType && WHATSAPP_EVENT_LABELS[log.eventType]) {
    return WHATSAPP_EVENT_LABELS[log.eventType];
  }
  if (log.rawEventType && WHATSAPP_EVENT_LABELS[log.rawEventType]) {
    return WHATSAPP_EVENT_LABELS[log.rawEventType];
  }
  return log.rawEventType || log.eventType || "إشعار واتساب";
}

export function getWhatsappLogTimestamp(log?: ReturnWhatsappLogItem | null): string | null {
  if (!log) return null;
  return log.readAt || log.deliveredAt || log.sentAt || log.failedAt || log.createdAt || null;
}

export function formatWhatsappTimestamp(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ar-EG", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ReturnWhatsappStatusBadge: React.FC<{
  status: ReturnWhatsappStatus;
  title?: string;
}> = ({ status, title }) => {
  const cfg = WHATSAPP_STATUS_CONFIG[status] || WHATSAPP_STATUS_CONFIG.NOT_SENT;
  const Icon = cfg.Icon;

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${cfg.badgeClass}`}
    >
      <Icon className="size-3 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
};
