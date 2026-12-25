export interface SettlementMerchant {
  id: string;
  name: string;
  phone?: string;
  email?: string;
}

export interface SettlementLine {
  id: string;
  shipmentId: string;
  shipmentBarcode?: string;
  barcode?: string;
  trackingNumber?: string;
  orderNumber?: string;
  recipientName?: string;
  destinationGovernorate?: string;
  destinationCity?: string;
  status: string;
  codAmount: number;
  collectedAmount: number;
  shippingFee: number;
  codFee: number;
  returnFee: number;
  extraFees?: number;
  net: number;
  createdAt: string;
  deliveredAt?: string;
  returnedAt?: string;
  /** Collected by our courier and not handed in yet */
  cashWithCourier?: boolean;
  shipment?: {
    id: string;
    barcode?: string;
    trackingNumber?: string;
    recipientName?: string;
    destinationGovernorate?: string;
    destinationCity?: string;
    status?: string;
    codAmount?: number;
    collectedAmount?: number;
    extraFees?: number;
    createdAt?: string;
  };
}

export interface SettlementItem {
  id: string;
  settlementNumber: string;
  merchantId: string;
  status: 'DRAFT' | 'ISSUED' | 'APPROVED' | 'PAID' | 'REJECTED';
  periodStart: string;
  periodEnd: string;
  totalShipments: number;
  deliveredCount: number;
  returnedCount: number;
  grossCOD: number;
  shippingFeesTotal: number;
  codFeesTotal: number;
  returnFeesTotal: number;
  extraFeesTotal?: number;
  netPayout: number;
  /** How much of this statement the couriers have not handed in yet */
  cashWithCourier?: number;
  paymentMethod?: string;
  paymentReference?: string;
  treasuryTransactionId?: string;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  createdAt: string;
  merchant?: SettlementMerchant;
  lines?: SettlementLine[];
}

export interface PreviewSummary {
  totalShipments: number;
  deliveredCount: number;
  returnedCount: number;
  grossCOD: number;
  shippingFeesTotal: number;
  codFeesTotal: number;
  returnFeesTotal: number;
  extraFeesTotal?: number;
  netPayout: number;
  periodStart: string;
  periodEnd: string;
}

export interface PreviewData {
  merchant: SettlementMerchant;
  summary: PreviewSummary;
  lines: SettlementLine[];
}

export const SETTLEMENT_STATUS_MAP: Record<
  string,
  { labelAr: string; labelEn: string; badgeClass: string }
> = {
  DRAFT: {
    labelAr: 'مسودة',
    labelEn: 'Draft',
    badgeClass: 'bg-muted text-foreground border-border dark:bg-muted dark:text-muted-foreground',
  },
  ISSUED: {
    labelAr: 'تم الإصدار',
    labelEn: 'Issued',
    badgeClass: 'bg-primary/10 text-primary border-primary dark:bg-primary/15 dark:text-primary',
  },
  APPROVED: {
    labelAr: 'معتمد',
    labelEn: 'Approved',
    badgeClass: 'bg-success/10 text-success border-success dark:bg-success/15 dark:text-success',
  },
  PAID: {
    labelAr: 'تم التوريد والصرف',
    labelEn: 'Paid',
    badgeClass: 'bg-success/10 text-success border-success dark:bg-success/15 dark:text-success',
  },
  REJECTED: {
    labelAr: 'مرفوض',
    labelEn: 'Rejected',
    badgeClass: 'bg-destructive/10 text-destructive border-destructive dark:bg-destructive/15 dark:text-destructive',
  },
};

export function formatEgp(val: number | string | undefined | null): string {
  const num = Number(val || 0);
  return `${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م`;
}
