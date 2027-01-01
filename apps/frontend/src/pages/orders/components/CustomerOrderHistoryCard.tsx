import React, { useState, useEffect, useMemo } from "react";
import {
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShoppingBag,
} from "lucide-react";
import {
  CustomerOrderHistoryData,
  CustomerOrderHistoryItem,
} from "../types";
import { useCompanyApi } from "../../../services/companyApi";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { useOrderMoney } from "../hooks/useOrderMoney";
import { formatOrdersCount } from "../utils/orderMoney";
import { getSuccessRateBadge } from "../utils/customerHistoryHelpers";
import { CustomerHistoryItemCard } from "./CustomerHistoryItemCard";

interface CustomerOrderHistoryCardProps {
  orderNumber: string;
  initialHistory?: CustomerOrderHistoryData | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  customerId?: string | null;
  currency?: string;
  onRefreshHistory?: () => void;
}

export const CustomerOrderHistoryCard: React.FC<CustomerOrderHistoryCardProps> = ({
  orderNumber,
  initialHistory,
  currency = "EGP",
}) => {
  const apiClient = useCompanyApi();
  const { formatDate } = useDateFormat();
  const { formatPrice } = useOrderMoney();
  const [history, setHistory] = useState<CustomerOrderHistoryData | null>(
    initialHistory || null,
  );
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "delivered" | "failed">("all");

  useEffect(() => {
    if (initialHistory) {
      setHistory(initialHistory);
    }
  }, [initialHistory]);

  const handleRefresh = async () => {
    if (!orderNumber) return;
    setLoading(true);
    try {
      const res = await apiClient.get(
        `/orders-new/simple/${encodeURIComponent(orderNumber)}/customer-history`,
      );
      if (res.data?.success && res.data.data) {
        setHistory(res.data.data);
      }
    } catch (err) {
      console.error("Failed to refresh customer order history:", err);
    } finally {
      setLoading(false);
    }
  };

  const stats = history?.stats;
  const orders = history?.orders || [];

  const filteredOrders = useMemo(() => {
    if (filter === "delivered") {
      return orders.filter((o) => o.category === "DELIVERED");
    }
    if (filter === "failed") {
      return orders.filter(
        (o) => o.category === "CANCELLED" || o.category === "RETURNED",
      );
    }
    return orders;
  }, [orders, filter]);

  const failedCount = (stats?.cancelledCount || 0) + (stats?.returnedCount || 0);
  const successRateInfo = getSuccessRateBadge(stats?.deliverySuccessRate);
  const unavailable = !history || history.unavailable === true;

  return (
    <div className="bg-card shadow-xs rounded-xl p-4 sm:p-5 border border-border/70">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="h-4 w-4 text-primary shrink-0" />
          <h3 className="text-sm sm:text-base font-semibold text-foreground truncate">
            سجل طلبات العميل
          </h3>
          {!unavailable && stats && stats.totalOrders > 1 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-primary/10 text-primary border border-primary/20 shrink-0">
              {formatOrdersCount(stats.totalOrders)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          aria-label="تحديث سجل طلبات العميل"
          title="تحديث السجل الشرائي للعميل"
          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition active:scale-97 disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-primary" : ""}`} />
        </button>
      </div>

      {unavailable ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {loading ? (
            <span className="text-muted-foreground">جاري التحميل...</span>
          ) : (
            <>
              <span className="text-muted-foreground">تعذر تحميل سجل العميل</span>
              <button
                type="button"
                onClick={handleRefresh}
                className="px-2.5 py-1 rounded-md font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition active:scale-97"
              >
                إعادة المحاولة
              </button>
            </>
          )}
        </div>
      ) : !stats || stats.totalOrders === 0 ? (
        <p className="text-xs text-muted-foreground">
          لا توجد بيانات كافية لمطابقة طلبات العميل
        </p>
      ) : (
        <>
          {/* Primary KPI Strip */}
          {stats.totalOrders > 1 && (
            <div className="grid grid-cols-2 gap-2 mb-4">
              {/* Total Orders */}
              <div className="rounded-xl border border-border/70 bg-muted/20 p-2.5">
                <span className="text-[11px] font-medium text-muted-foreground block">
                  إجمالي الطلبات
                </span>
                <span className="text-base font-bold font-mono tabular-nums text-foreground mt-0.5 block">
                  {stats.totalOrders}
                </span>
                <span className="text-[11px] text-muted-foreground/80 block mt-0.5">
                  {stats.totalOrders - 1} سابقة + الحالي
                </span>
              </div>

              {/* Delivered */}
              <div className="rounded-xl border border-success/20 bg-success/10 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-success dark:text-success">
                    مستلمة
                  </span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-success dark:text-success" />
                </div>
                <span className="text-base font-bold font-mono tabular-nums text-success dark:text-success mt-0.5 block">
                  {stats.deliveredCount ?? 0}
                </span>
                <span className="text-[11px] text-success/80 dark:text-success/80 block mt-0.5 tabular-nums">
                  {formatPrice(stats.totalDeliveredSpent ?? 0, currency)}
                </span>
              </div>

              {/* Cancelled / Returned */}
              <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-destructive">
                    ملغية / مرتجعة
                  </span>
                  <XCircle className="h-3.5 w-3.5 text-destructive" />
                </div>
                <span className="text-base font-bold font-mono tabular-nums text-destructive mt-0.5 block">
                  {failedCount}
                </span>
                <span className="text-[11px] text-destructive/80 block mt-0.5 tabular-nums">
                  {stats.cancelledCount || 0} إلغاء • {stats.returnedCount || 0} رجوع
                </span>
              </div>

              {/* Delivery Success Rate */}
              <div className="rounded-xl border border-border/70 bg-muted/20 p-2.5">
                <span className="text-[11px] font-medium text-muted-foreground block">
                  نسبة الاستلام
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  {stats.deliverySuccessRate != null ? (
                    <span className="text-base font-bold font-mono tabular-nums text-foreground">
                      {stats.deliverySuccessRate}%
                    </span>
                  ) : (
                    <span className="text-sm font-bold text-muted-foreground">
                      لا يوجد بعد
                    </span>
                  )}
                </div>
                {stats.deliverySuccessRate != null && (
                  <span
                    className={`inline-block mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded border ${successRateInfo.className}`}
                  >
                    {stats.deliverySuccessRate >= 80
                      ? "موثوق"
                      : stats.deliverySuccessRate >= 50
                      ? "متوسط"
                      : "مرتفع الخطورة"}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Filter Tabs (when multiple orders exist) */}
          {stats.totalOrders > 1 && (
            <div className="flex flex-wrap gap-1.5 border-b border-border/70 pb-2.5 mb-3 text-xs">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={`px-2.5 py-1 rounded-md font-medium transition active:scale-97 shrink-0 ${
                  filter === "all"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                الكل ({orders.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("delivered")}
                className={`px-2.5 py-1 rounded-md font-medium transition active:scale-97 shrink-0 ${
                  filter === "delivered"
                    ? "bg-success text-white"
                    : "text-success dark:text-success hover:bg-success/10"
                }`}
              >
                المستلمة ({stats.deliveredCount || 0})
              </button>
              <button
                type="button"
                onClick={() => setFilter("failed")}
                className={`px-2.5 py-1 rounded-md font-medium transition active:scale-97 shrink-0 ${
                  filter === "failed"
                    ? "bg-destructive text-destructive-foreground"
                    : "text-destructive hover:bg-destructive/10"
                }`}
              >
                الملغية والمرتجعة ({failedCount})
              </button>
            </div>
          )}

          {/* Order List */}
          <div className="space-y-2.5">
            {filteredOrders.length > 0 ? (
              filteredOrders.map((ord: CustomerOrderHistoryItem) => (
                <CustomerHistoryItemCard
                  key={ord.id || ord.orderNumber}
                  ord={ord}
                  formatPrice={formatPrice}
                  formatDate={formatDate}
                />
              ))
            ) : (
              <div className="text-center py-4 text-xs text-muted-foreground">
                لا توجد طلبات تطابق الفلتر المحدد.
              </div>
            )}

            {/* First order notice (only 1 total order) */}
            {stats.totalOrders === 1 && (
              <div className="flex items-center gap-2 rounded-xl border border-info/20 bg-info/10 px-3 py-2 text-xs text-info dark:text-info mt-2">
                <ShoppingBag className="h-4 w-4 text-info dark:text-info shrink-0" />
                <p className="font-semibold">الطلب الأول لهذا العميل</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default CustomerOrderHistoryCard;
