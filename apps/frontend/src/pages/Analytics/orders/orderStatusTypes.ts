export interface Summary {
  totalOrders: number;
  totalRevenue: number;
  avgOrderValue: number;
  shortageFailedCount: number;
  shortageFailedRevenue: number;
  shortageFailedPercentage: string;
  dateRange: { start: string; end: string };
}

export interface StatusRow {
  status: string;
  count: number;
  percentage: string;
}

export interface TrendDay {
  date: string;
  [key: string]: string | number;
}

export interface HourlyRow {
  hour: string;
  count: number;
}

export interface GovernorateRow {
  name: string;
  count: number;
}

export interface PaymentRow {
  method: string;
  count: number;
}

export interface SourceRow {
  source: string;
  count: number;
}

export interface ShortageFailedOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  total: number;
  governorate: string;
  createdAt: string;
}

export interface ShortageByProduct {
  product: string;
  ordersCount: number;
  units: number;
  revenue: number;
}

export interface AnalyticsData {
  summary: Summary;
  statusDistribution: StatusRow[];
  trendData: TrendDay[];
  hourlyData: HourlyRow[];
  topGovernorates: GovernorateRow[];
  paymentStats: PaymentRow[];
  sourceStats: SourceRow[];
  recentShortageFailed: ShortageFailedOrder[];
  shortageByProduct?: ShortageByProduct[];
}

export const STATUS_COLORS: Record<string, string> = {
  SHORTAGE_FAILED: "var(--color-primary)",
  CANCELLED: "var(--color-destructive)",
  DELIVERED: "var(--color-success)",
  SHIPPED: "var(--color-info)",
  PROCESSING: "var(--color-primary)",
  CONFIRMED: "var(--color-success)",
  PENDING: "var(--color-warning)",
  STOCK_SHORTAGE: "var(--color-warning)",
  RETURNED: "var(--color-destructive)",
  REFUNDED: "var(--color-primary)",
  PARTIALLY_DELIVERED: "var(--color-info)",
  DUPLICATE_ORDER: "var(--color-muted-foreground)",
};

export const PIE_COLORS = [
  "var(--color-primary)", "var(--color-destructive)", "var(--color-success)", "var(--color-info)", "var(--color-primary)",
  "var(--color-warning)", "var(--color-warning)", "var(--color-destructive)", "var(--color-info)", "var(--color-muted-foreground)",
];

export const STATUS_LABELS: Record<string, string> = {
  SHORTAGE_FAILED: "عجز نهائي",
  CANCELLED: "ملغي",
  DELIVERED: "تم التسليم",
  SHIPPED: "تم الشحن",
  PROCESSING: "قيد المعالجة",
  CONFIRMED: "مؤكد",
  PENDING: "معلق",
  STOCK_SHORTAGE: "عجز مخزون",
  RETURNED: "مسترجع",
  REFUNDED: "مسترد",
  PARTIALLY_DELIVERED: "تسليم جزئي",
  DUPLICATE_ORDER: "مكرر",
};

export const PAYMENT_LABELS: Record<string, string> = {
  CASH: "كاش عند الاستلام",
  CREDIT_CARD: "بطاقة ائتمان",
  BANK_TRANSFER: "تحويل بنكي",
  PAYPAL: "باي بال",
  STRIPE: "سترايب",
  WALLET: "محفظة رقمية",
  INSTAPAY: "إنستاباي",
  VISA: "فيزا",
  MASTERCARD: "ماستركارد",
  VODAFONE_CASH: "فودافون كاش",
};

export const SOURCE_LABELS: Record<string, string> = {
  storefront: "المتجر",
  ai_conversation: "محادثة ذكية",
  internal_push: "إدخال داخلي",
  woocommerce: "ووكومرس",
  manual: "يدوي",
  REGULAR: "عادي",
  AFFILIATE_REFERRAL: "تسويق بالعمولة (إحالة)",
  AFFILIATE_DIRECT: "تسويق بالعمولة (مباشر)",
  INTERNAL_IMPORT: "استيراد داخلي",
};
