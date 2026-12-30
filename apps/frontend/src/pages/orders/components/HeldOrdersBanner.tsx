import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { format } from "date-fns";
import { AlertCircle, X, ExternalLink, CreditCard } from "lucide-react";
import { useAuth } from "../../../hooks/useAuthSimple";
import { apiClient } from "../../../services/apiClient";
import { companyApi } from "../../../services/companyApi";
import type { WorkCompanies } from "../../../hooks/useWorkCompanies";
import { CompanyTag } from "../../../components/common/CompanyScopeSelect";
import { formatCurrency } from "../../../utils/currency";
import { getCompanyMeta, isAdminInCompany } from "../utils/orderCompanyAccess";

export interface BillingHoldOrder {
  id: string | number;
  orderNumber: string;
  companyId?: string;
  companyName?: string;
  currency?: string;
  customerName?: string;
  customerPhone?: string;
  createdAt: string;
  billingHoldAmount?: number;
  holdReason: "wallet_insufficient" | "subscription_expired" | string;
  itemCount: number;
}

interface CompanyHoldSummary {
  companyId?: string;
  companyName?: string;
  count: number;
  amount: number;
  subscriptionCount: number;
  currency: string;
}

export const HELD_REASON_LABEL: Record<string, string> = {
  wallet_insufficient: "رصيد المحفظة غير كافٍ",
  subscription_expired: "انتهاء اشتراك الطلبات اليدوية",
};

export const HeldOrdersBanner: React.FC<{ work?: Pick<WorkCompanies, "mine" | "shown"> }> = ({ work }) => {
  const { user } = useAuth();
  const [summaries, setSummaries] = useState<CompanyHoldSummary[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [heldOrders, setHeldOrders] = useState<BillingHoldOrder[]>([]);
  const [loadingHeld, setLoadingHeld] = useState(false);

  const hasMulti = Boolean(work?.mine.length);
  const adminTargets = useMemo(
    () => (hasMulti ? (work?.shown ?? []).filter((c) => isAdminInCompany(user, c.id)) : []),
    [hasMulti, work?.shown, user],
  );
  const targetsKey = adminTargets.map((c) => c.id).join(",");
  const isAdmin = hasMulti
    ? adminTargets.length > 0
    : ["OWNER", "COMPANY_ADMIN", "SUPER_ADMIN", "MANAGER"].includes(user?.role || "");

  useEffect(() => {
    if (!isAdmin) { setSummaries([]); return; }
    let cancelled = false;
    if (!hasMulti) {
      apiClient
        .get("/wallet/billing/summary")
        .then((res: any) => {
          const d = res?.data?.data?.heldOrders;
          const count = Number(d?.count || 0);
          if (!cancelled) {
            setSummaries(count > 0 ? [{ count, amount: Number(d?.amount || 0), subscriptionCount: Number(d?.subscriptionCount || 0), currency: "EGP" }] : []);
          }
        })
        .catch(() => { if (!cancelled) setSummaries([]); });
      return () => { cancelled = true; };
    }

    void Promise.all(
      adminTargets.map(async (c): Promise<CompanyHoldSummary | null> => {
        try {
          const res = await companyApi(c.id).get("/wallet/billing/summary", { _skipErrorToast: true });
          const d = res?.data?.data?.heldOrders;
          const count = Number(d?.count || 0);
          if (count <= 0) return null;
          return {
            companyId: c.id,
            companyName: c.name,
            count,
            amount: Number(d?.amount || 0),
            subscriptionCount: Number(d?.subscriptionCount || 0),
            currency: getCompanyMeta(user, c.id).currency,
          };
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!cancelled) setSummaries(results.filter((x): x is CompanyHoldSummary => x !== null));
    });
    return () => { cancelled = true; };
  }, [isAdmin, hasMulti, targetsKey]);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") setModalOpen(false); };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [modalOpen]);

  const openMoreInfo = async () => {
    setModalOpen(true);
    setLoadingHeld(true);
    try {
      if (!hasMulti) {
        const res = await apiClient.get<any>("/orders-new/billing-holds");
        setHeldOrders(res?.data?.data?.orders || []);
        return;
      }
      const rows: BillingHoldOrder[] = [];
      await Promise.all(
        summaries.map(async (s) => {
          try {
            const res = await companyApi(s.companyId).get("/orders-new/billing-holds", { _skipErrorToast: true });
            const orders = (res?.data?.data?.orders || []) as BillingHoldOrder[];
            orders.forEach((o) => rows.push({ ...o, companyId: s.companyId, companyName: s.companyName, currency: s.currency }));
          } catch {
            // Skip failed company silently in detail drawer
          }
        }),
      );
      setHeldOrders(rows);
    } catch {
      setHeldOrders([]);
    } finally {
      setLoadingHeld(false);
    }
  };

  if (summaries.length === 0) return null;

  const totalCount = summaries.reduce((s, x) => s + x.count, 0);
  const totalSubscriptionCount = summaries.reduce((s, x) => s + x.subscriptionCount, 0);
  const withAmount = summaries.filter((x) => x.amount > 0);
  const distinctCurrencies = new Set(withAmount.map((x) => x.currency));
  const mixedCurrencies = distinctCurrencies.size > 1;
  const totalAmount = mixedCurrencies ? 0 : withAmount.reduce((s, x) => s + x.amount, 0);
  const singleCurrency = withAmount[0]?.currency || "EGP";

  const amountSummaryText =
    withAmount.length === 0
      ? null
      : mixedCurrencies
        ? withAmount.map((x) => `${x.companyName || ""}: ${formatCurrency(x.amount, x.currency)}`).join(" • ")
        : `${formatCurrency(totalAmount, singleCurrency)}`;

  const modalContent = modalOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-200" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" onClick={() => setModalOpen(false)} />
      <div className="relative z-10 w-full max-w-2xl rounded-xl border border-border/70 bg-card p-5 sm:p-6 shadow-2xl text-card-foreground animate-in zoom-in-95 duration-150" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between border-b border-border/50 pb-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-warning" />
            <h3 className="text-base sm:text-lg font-bold text-foreground">الطلبات المعلّقة ({heldOrders.length})</h3>
          </div>
          <button type="button" onClick={() => setModalOpen(false)} aria-label="إغلاق" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingHeld ? (
          <div className="py-8 text-center text-xs sm:text-sm text-muted-foreground">جاري التحميل...</div>
        ) : heldOrders.length === 0 ? (
          <div className="py-8 text-center text-xs sm:text-sm text-muted-foreground">لا توجد طلبات معلّقة.</div>
        ) : (
          <>
            <div className="mb-3 rounded-xl border border-border/70 bg-muted/40 p-3 text-xs sm:text-sm text-foreground">
              {amountSummaryText ? (
                <>المبلغ المستحق الإجمالي: <b className="font-bold font-mono tabular-nums text-foreground">{amountSummaryText}</b></>
              ) : (
                "لا توجد رسوم مستحقة - الطلبات معلّقة بسبب انتهاء الاشتراك."
              )}
            </div>
            <div className="max-h-96 space-y-2 overflow-y-auto pe-1">
              {heldOrders.map((o) => (
                <div key={`${o.companyId || ""}|${o.id}`} className="rounded-xl border border-border/70 bg-background/80 p-3 shadow-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold font-mono tabular-nums text-foreground text-xs sm:text-sm">{o.orderNumber}</span>
                      <CompanyTag name={o.companyName} />
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${o.holdReason === "subscription_expired" ? "bg-primary/10 text-primary" : "bg-warning/10 text-warning"}`}>
                      {HELD_REASON_LABEL[o.holdReason] || "معلّق"}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-muted-foreground">
                    {format(new Date(o.createdAt), "dd/MM/yyyy HH:mm")} • عدد القطع: {o.itemCount}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-foreground/80">
                    <span>العميل: {o.customerName || "-"}</span>
                    <span dir="ltr">الهاتف: {o.customerPhone || "-"}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground font-medium pt-1 border-t border-border/40">
                    {o.holdReason === "subscription_expired"
                      ? "معلّق حتى تجديد اشتراك الطلبات اليدوية"
                      : `رسوم الاستخدام المستحقة: ${formatCurrency(o.billingHoldAmount || 0, o.currency || "EGP")}`}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-border/50">
              <Link to="/payments" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs sm:text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-all active:scale-[0.98]">
                <CreditCard className="h-4 w-4" />
                <span>شحن الرصيد / تجديد الاشتراك لإظهار الطلبات</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-warning shadow-xs">
        <AlertCircle className="h-4 w-4 text-warning shrink-0" />
        <span className="font-bold text-xs sm:text-sm">
          لديك <span className="font-mono tabular-nums">{totalCount}</span> طلب معلّق
          {totalSubscriptionCount > 0 && totalSubscriptionCount === totalCount
            ? " بسبب انتهاء اشتراك الطلبات اليدوية"
            : totalSubscriptionCount > 0
              ? " (رصيد + اشتراك)"
              : " بسبب انخفاض رصيد المحفظة"}.
        </span>
        <span className="text-xs sm:text-sm text-warning/90">
          {amountSummaryText ? <>المبلغ المستحق <span className="font-mono tabular-nums font-semibold">{amountSummaryText}</span> - </> : ""}
          اشحن رصيدك أو جدّد اشتراكك ليُخصم المبلغ وتظهر الطلبات تلقائياً.
        </span>
        <button type="button" onClick={openMoreInfo} className="text-xs sm:text-sm font-bold underline underline-offset-4 hover:text-warning transition-colors cursor-pointer">
          مزيد المعلومات
        </button>
        <Link to="/payments" className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold underline underline-offset-4 hover:text-warning transition-colors">
          <span>شحن الرصيد</span>
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
      {typeof document !== "undefined" && modalContent ? createPortal(modalContent, document.body) : modalContent}
    </>
  );
};

export default HeldOrdersBanner;
