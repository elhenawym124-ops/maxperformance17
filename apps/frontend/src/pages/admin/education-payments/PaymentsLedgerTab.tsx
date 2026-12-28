import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import {
  downloadPaymentsCsv,
  fetchBranches,
  fetchPackages,
  fetchPayments,
  reversePayment,
} from "./api";
import { INPUT_CLS, money, monthStartInput, todayInput } from "./shared";
import { PAYMENT_METHOD_LABELS } from "./types";
import type { EducationPayment, PaymentsPagination } from "./types";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";
import { PaymentsLedgerList } from "./PaymentsLedgerList";

interface Props {
  reloadKey: number;
  onChanged: () => void;
  onOpenReceipt: (id: string) => void;
  onRangeChange?: (range: { from: string; to: string }) => void;
}

const PAGE_SIZE = 25;

const PaymentsLedgerTab: React.FC<Props> = ({ reloadKey, onChanged, onOpenReceipt, onRangeChange }) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const defaultFrom = useMemo(() => monthStartInput(), []);
  const defaultTo = useMemo(() => todayInput(), []);

  const [items, setItems] = useState<EducationPayment[]>([]);
  const [pagination, setPagination] = useState<PaymentsPagination>({ total: 0, page: 1, limit: PAGE_SIZE, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({
    from: defaultFrom,
    to: defaultTo,
    method: "",
    status: "",
    branchId: "",
    packageId: "",
    q: "",
  });
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [packages, setPackages] = useState<Array<{ id: string; name: string }>>([]);
  const [page, setPage] = useState(1);
  const [reverseTarget, setReverseTarget] = useState<EducationPayment | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseAmount, setReverseAmount] = useState<number | "">("");
  const [reversing, setReversing] = useState(false);
  const [reverseError, setReverseError] = useState("");

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError("");
    fetchPayments({ ...filters, page, limit: PAGE_SIZE })
      .then((res) => {
        if (!alive) return;
        setItems(res.items);
        setPagination(res.pagination);
      })
      .catch((e) => alive && setError(e.message || (isEn ? "Failed to load payments" : "فشل جلب المدفوعات")))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [filters, page, reloadKey, isEn]);

  useEffect(() => {
    const cleanup = load();
    return cleanup;
  }, [load]);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([fetchBranches(), fetchPackages()]).then(([branchResult, packageResult]) => {
      if (!alive) return;
      if (branchResult.status === "fulfilled" && Array.isArray(branchResult.value)) setBranches(branchResult.value);
      if (packageResult.status === "fulfilled" && Array.isArray(packageResult.value)) setPackages(packageResult.value);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!onRangeChange) return;
    onRangeChange({ from: filters.from, to: filters.to });
  }, [filters.from, filters.to, onRangeChange]);

  const startReverse = (payment: EducationPayment) => {
    const remainingToReverse = Math.max(0, Number(payment.amount) - Number(payment.reversedAmount || 0));
    setReverseTarget(payment);
    setReverseReason("");
    setReverseAmount(remainingToReverse);
    setReverseError("");
  };

  const submitReverse = async () => {
    if (!reverseTarget) return;
    const value = Number(reverseAmount);
    const remaining = Math.max(0, Number(reverseTarget.amount) - Number(reverseTarget.reversedAmount || 0));
    if (!value || value <= 0) {
      setReverseError(isEn ? "Enter a valid amount" : "أدخل مبلغاً صحيحاً");
      return;
    }
    if (value > remaining + 0.01) {
      setReverseError(
        isEn ? `Amount exceeds the remaining (${money(remaining)} EGP)` : `المبلغ أكبر من المتبقي (${money(remaining)} ج.م)`,
      );
      return;
    }
    try {
      setReversing(true);
      setReverseError("");
      await reversePayment(reverseTarget.id, value, reverseReason.trim() || undefined);
      setReverseTarget(null);
      setReverseReason("");
      setReverseAmount("");
      onChanged();
      load();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      setReverseError(msg || (isEn ? "Failed to reverse payment" : "فشل إلغاء الدفعة"));
    } finally {
      setReversing(false);
    }
  };

  const resetFilters = () => {
    setFilters({ from: defaultFrom, to: defaultTo, method: "", status: "", branchId: "", packageId: "", q: "" });
    setPage(1);
  };

  const activeFilterCount =
    (filters.from !== defaultFrom ? 1 : 0) +
    (filters.to !== defaultTo ? 1 : 0) +
    (filters.method ? 1 : 0) +
    (filters.status ? 1 : 0) +
    (filters.branchId ? 1 : 0) +
    (filters.packageId ? 1 : 0);

  return (
    <div className="space-y-4">
      {error ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
          <span>{error}</span>
          <button type="button" onClick={load} className="inline-flex items-center gap-1 font-semibold">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isEn ? "Retry" : "إعادة المحاولة"}
          </button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationFilterBar
          search={{
            value: filters.q,
            onChange: (q) => {
              setFilters((prev) => ({ ...prev, q }));
              setPage(1);
            },
            placeholder: isEn ? "Student, receipt or reference" : "طالب، إيصال أو مرجع",
          }}
          activeCount={activeFilterCount}
          onReset={resetFilters}
          trailing={
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadPaymentsCsv({ ...filters, page: 1, limit: PAGE_SIZE });
                } catch (e: unknown) {
                  const msg = e instanceof Error ? e.message : "";
                  setError(msg || (isEn ? "Export failed" : "فشل التصدير"));
                }
              }}
              aria-label={isEn ? "Export CSV" : "تصدير CSV"}
              title={isEn ? "Export CSV" : "تصدير CSV"}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:h-9"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{isEn ? "CSV" : "تصدير CSV"}</span>
            </button>
          }
        >
          <label className="flex min-w-0 flex-col gap-1 lg:block" htmlFor="edu-pay-from">
            <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">{isEn ? "From" : "من"}</span>
            <input
              id="edu-pay-from"
              type="date"
              aria-label={isEn ? "From" : "من"}
              title={isEn ? "From" : "من"}
              className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              value={filters.from}
              onChange={(e) => {
                setFilters((prev) => ({ ...prev, from: e.target.value }));
                setPage(1);
              }}
            />
          </label>

          <label className="flex min-w-0 flex-col gap-1 lg:block" htmlFor="edu-pay-to">
            <span className="text-[11px] font-medium text-muted-foreground lg:sr-only">{isEn ? "To" : "إلى"}</span>
            <input
              id="edu-pay-to"
              type="date"
              aria-label={isEn ? "To" : "إلى"}
              title={isEn ? "To" : "إلى"}
              className={`${EDUCATION_FILTER_FIELD} font-mono tabular-nums`}
              value={filters.to}
              onChange={(e) => {
                setFilters((prev) => ({ ...prev, to: e.target.value }));
                setPage(1);
              }}
            />
          </label>

          <select
            id="edu-pay-method-filter"
            aria-label={isEn ? "Method" : "طريقة الدفع"}
            className={EDUCATION_FILTER_FIELD}
            value={filters.method}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, method: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">{isEn ? "All methods" : "كل الطرق"}</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {isEn ? label.en : label.ar}
              </option>
            ))}
          </select>

          <select
            id="edu-pay-status-filter"
            aria-label={isEn ? "Status" : "الحالة"}
            className={EDUCATION_FILTER_FIELD}
            value={filters.status}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, status: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">{isEn ? "All statuses" : "كل الحالات"}</option>
            <option value="COMPLETED">{isEn ? "Completed" : "محصلة"}</option>
            <option value="PARTIALLY_REVERSED">{isEn ? "Partially reversed" : "ملغاة جزئياً"}</option>
            <option value="REVERSED">{isEn ? "Reversed" : "ملغاة"}</option>
          </select>

          <select
            id="edu-pay-branch-filter"
            aria-label={isEn ? "Branch" : "الفرع"}
            className={EDUCATION_FILTER_FIELD}
            value={filters.branchId}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, branchId: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">{isEn ? "All branches" : "كل الفروع"}</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>

          <select
            id="edu-pay-package-filter"
            aria-label={isEn ? "Package" : "الباقة"}
            className={EDUCATION_FILTER_FIELD}
            value={filters.packageId}
            onChange={(e) => {
              setFilters((prev) => ({ ...prev, packageId: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">{isEn ? "All packages" : "كل الباقات"}</option>
            {packages.map((pkg) => (
              <option key={pkg.id} value={pkg.id}>
                {pkg.name}
              </option>
            ))}
          </select>
        </EducationFilterBar>

        {!error && !loading && items.length === 0 ? (
          <div className="border-t border-border/70 px-4 py-10 text-center text-xs text-muted-foreground">
            {isEn ? "No payments in this range" : "لا توجد مدفوعات في هذه الفترة"}
          </div>
        ) : items.length > 0 ? (
          <div className="border-t border-border/70">
            <PaymentsLedgerList
              items={items}
              isEn={isEn}
              onOpenReceipt={onOpenReceipt}
              onStartReverse={startReverse}
            />
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2.5">
          <span className="text-[11px] text-muted-foreground">
            {loading ? (
              isEn ? "Loading..." : "جارٍ التحميل..."
            ) : (
              <>
                <span className="font-mono tabular-nums">{pagination.total}</span>{" "}
                {isEn ? "payments" : "دفعة"}
              </>
            )}
          </span>

          {pagination.totalPages > 1 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40"
                aria-label={isEn ? "Previous page" : "السابق"}
                title={isEn ? "Previous page" : "السابق"}
              >
                <ChevronRight className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
              </button>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={page >= pagination.totalPages}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-40"
                aria-label={isEn ? "Next page" : "التالي"}
                title={isEn ? "Next page" : "التالي"}
              >
                <ChevronLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {reverseTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs"
          dir={isEn ? "ltr" : "rtl"}
          onClick={() => setReverseTarget(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-sm space-y-3 overflow-y-auto rounded-xl border border-border bg-card p-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? "Reverse payment" : "إلغاء دفعة"}
          >
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <h3 className="text-sm font-bold">{isEn ? "Reverse payment" : "إلغاء دفعة"}</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              {isEn
                ? "The amount is returned to the student balance and deducted from the treasury."
                : "المبلغ هيرجع لرصيد الطالب ويتخصم من الخزينة."}
            </p>
            <p className="text-[11px] text-foreground">
              <span className="font-mono tabular-nums">{reverseTarget.paymentNumber}</span>
              {" - "}
              <span>{reverseTarget.studentName || "…"}</span>
            </p>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground" htmlFor="edu-reverse-amount">
                {isEn ? "Amount to reverse (EGP)" : "مبلغ الإلغاء (ج.م)"}
              </label>
              <input
                id="edu-reverse-amount"
                type="number"
                min={0}
                step="0.01"
                className={`${INPUT_CLS} font-mono tabular-nums`}
                value={reverseAmount}
                onChange={(e) => setReverseAmount(e.target.value === "" ? "" : Number(e.target.value))}
              />
              <p className="text-[10px] text-muted-foreground">
                {isEn ? "Remaining to reverse: " : "المتبقي للإلغاء: "}
                <span className="font-mono tabular-nums">
                  {money(Math.max(0, Number(reverseTarget.amount) - Number(reverseTarget.reversedAmount || 0)))}
                </span>{" "}
                {isEn ? "EGP" : "ج.م"}
              </p>
            </div>
            <input
              className={INPUT_CLS}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder={isEn ? "Reason (optional)" : "سبب الإلغاء (اختياري)"}
            />
            {reverseError ? <p className="text-[11px] text-destructive">{reverseError}</p> : null}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="h-9 rounded-lg bg-muted px-3 text-xs font-semibold text-foreground"
              >
                {isEn ? "Keep" : "تراجع"}
              </button>
              <button
                type="button"
                onClick={submitReverse}
                disabled={reversing}
                className="h-9 rounded-lg bg-destructive px-3.5 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
              >
                {reversing ? (isEn ? "Reversing..." : "جارٍ الإلغاء...") : isEn ? "Reverse" : "تأكيد الإلغاء"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default PaymentsLedgerTab;
