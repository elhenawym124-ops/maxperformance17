const RETURNED = { label: 'مرتجع', className: 'bg-rose-50 text-destructive border-destructive' };
const MOVING = 'bg-blue-50 text-primary border-primary';
const POSTPONED = { label: 'مؤجل', className: 'bg-amber-50 text-warning border-warning' };

/** What a shipping client sees for each parcel status */
export const CLIENT_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  PENDING: { label: 'قيد المراجعة', className: 'bg-amber-50 text-warning border-warning' },
  ACCEPTED: { label: 'تم القبول', className: 'bg-blue-50 text-primary border-primary' },
  ASSIGNED: { label: 'قيد التوزيع للمندوب', className: MOVING },
  PICKED_UP: { label: 'استلمها المندوب', className: MOVING },
  RECEIVED_AT_HUB: { label: 'وصلت مركز الشحن', className: MOVING },
  TRANSFERRED: { label: 'نُقلت إلى فرع آخر', className: MOVING },
  IN_TRANSIT: { label: 'في الطريق', className: MOVING },
  ORDER_CHANGED: { label: 'تم تعديل البيانات', className: MOVING },
  OUT_FOR_DELIVERY: { label: 'خرج للتوصيل', className: 'bg-indigo-50 text-primary border-primary' },
  DELIVERED: { label: 'تم التسليم', className: 'bg-emerald-50 text-success border-success' },
  FAILED: { label: 'تعذر التسليم', className: 'bg-rose-50 text-destructive border-destructive' },
  POSTPONED,
  DELAYED: POSTPONED,
  RETURNED,
  RETURNED_AT_COMPANY: RETURNED,
  RETURNED_RECEIVED: RETURNED,
  CANCELLED: { label: 'ملغي', className: 'bg-muted text-foreground border-border' },
};
