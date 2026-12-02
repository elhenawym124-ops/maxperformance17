export type UnifiedDiscountLifecycleStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | null;

export interface DiscountDisplayInfo {
  appliedDiscount: number;
  pendingOnlineDiscount: number;
  onlineDiscountAmount: number;
  onlineDiscountPercent: number;
  payableOnlineAmount: number | null;
  status: UnifiedDiscountLifecycleStatus;
  statusLabelAr: string | null;
  reasonLabelAr: string;
  hasAnyDiscountInfo: boolean;
}

export function resolveOrderDiscountDisplay(order: any): DiscountDisplayInfo {
  const meta =
    typeof order?.metadata === 'string'
      ? (() => {
          try {
            return JSON.parse(order.metadata);
          } catch {
            return {};
          }
        })()
      : order?.metadata || {};

  const walletMeta = meta?.walletDiscount && typeof meta.walletDiscount === 'object' ? meta.walletDiscount : null;
  const appliedDiscount = Number(order?.discount ?? 0) || 0;
  const onlineDiscountAmount = Number(order?.onlineDiscountAmount ?? walletMeta?.discountAmount ?? 0) || 0;
  const onlineDiscountPercent = Number(order?.onlineDiscountPercent ?? walletMeta?.percent ?? 0) || 0;
  const payableOnlineAmount =
    order?.payableOnlineAmount != null
      ? Number(order.payableOnlineAmount)
      : walletMeta?.payableOnlineAmount != null
      ? Number(walletMeta.payableOnlineAmount)
      : null;

  const rawStatus = String(
    order?.discountStatus || meta?.discountStatus || walletMeta?.status || ''
  ).toUpperCase();
  const approvalStatus = String(
    order?.discountApprovalStatus || meta?.discountApprovalStatus || ''
  ).toUpperCase();

  let status: UnifiedDiscountLifecycleStatus = null;
  if (rawStatus === 'PENDING' || approvalStatus === 'PENDING_APPROVAL' || order?.needsDiscountApproval) {
    status = 'PENDING';
  } else if (rawStatus === 'CANCELLED' || rawStatus === 'EXPIRED' || approvalStatus === 'REJECTED') {
    status = 'CANCELLED';
  } else if (
    rawStatus === 'CONFIRMED' ||
    approvalStatus === 'APPROVED' ||
    approvalStatus === 'AUTO_APPROVED_PAID' ||
    appliedDiscount > 0
  ) {
    status = 'CONFIRMED';
  }

  const pendingOnlineDiscount = status === 'PENDING' ? onlineDiscountAmount : 0;

  let statusLabelAr: string | null = null;
  if (status === 'PENDING') {
    statusLabelAr = approvalStatus === 'PENDING_APPROVAL' ? 'معلّق (بانتظار الاعتماد)' : 'معلّق (بانتظار الدفع)';
  } else if (status === 'CONFIRMED') {
    statusLabelAr = approvalStatus === 'AUTO_APPROVED_PAID' ? 'مؤكد (مدفوع إلكترونياً)' : 'مؤكد';
  } else if (status === 'CANCELLED') {
    statusLabelAr = 'ملغي';
  }

  const rawReason = String(
    order?.discountReason || meta?.discountReason || walletMeta?.reason || ''
  ).trim();

  const reasonLabelAr =
    rawReason ||
    (onlineDiscountAmount > 0
      ? `خصم الدفع الإلكتروني${onlineDiscountPercent ? ` (${onlineDiscountPercent}%)` : ''}`
      : status === 'CANCELLED'
      ? 'بدون خصم'
      : appliedDiscount > 0
      ? 'خصم بدون مصدر مسجل'
      : 'بدون خصم');

  const hasAnyDiscountInfo =
    appliedDiscount > 0 ||
    onlineDiscountAmount > 0 ||
    status === 'PENDING' ||
    status === 'CANCELLED' ||
    Boolean(rawReason);

  return {
    appliedDiscount,
    pendingOnlineDiscount,
    onlineDiscountAmount,
    onlineDiscountPercent,
    payableOnlineAmount,
    status,
    statusLabelAr,
    reasonLabelAr,
    hasAnyDiscountInfo,
  };
}
