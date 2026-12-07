import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Clock, Landmark, Printer, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperPayoutMethod,
  type ThemeDeveloperPayoutRequest,
  type ThemeDeveloperPayoutRequestStatus,
  type ThemeDeveloperPayoutsPayload,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const METHOD_LABELS: Record<ThemeDeveloperPayoutMethod, string> = {
  INSTAPAY: "إنستا باي (InstaPay)",
  BANK_TRANSFER: "تحويل بنكي (Bank Transfer)",
  VODAFONE_CASH: "فودافون كاش (Vodafone Cash)",
};

const PAYOUT_STATUS_META: Record<
  ThemeDeveloperPayoutRequestStatus,
  { label: string; cls: string }
> = {
  PENDING: { label: "قيد المراجعة", cls: "bg-amber-50 text-amber-800" },
  APPROVED: { label: "معتمد للتحويل", cls: "bg-sky-50 text-sky-800" },
  PAID: { label: "تم التحويل", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
};

export default function ThemeDeveloperPayouts() {
  const [data, setData] = useState<ThemeDeveloperPayoutsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [requestAmount, setRequestAmount] = useState("");
  const [requestNotes, setRequestNotes] = useState("");
  const [statementItem, setStatementItem] = useState<ThemeDeveloperPayoutRequest | null>(null);

  const [method, setMethod] = useState<ThemeDeveloperPayoutMethod>("INSTAPAY");
  const [accountHolder, setAccountHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");

  const reloadPayouts = async () => {
    const payload = await themeMarketplaceService.getDeveloperPayouts();
    setData(payload);
    if (payload?.summary?.availableBalance && !requestAmount) {
      setRequestAmount(String(payload.summary.availableBalance));
    }
    if (payload?.payoutSettings) {
      setMethod(payload.payoutSettings.method);
      setAccountHolder(payload.payoutSettings.accountHolder);
      setBankName(payload.payoutSettings.bankName);
      setAccountNumber(payload.payoutSettings.accountNumber);
      setTaxId(payload.payoutSettings.taxId);
      setNotes(payload.payoutSettings.notes);
    }
  };

  useEffect(() => {
    reloadPayouts()
      .catch(() => toast.error("تعذر تحميل سجل الأرباح"))
      .finally(() => setLoading(false));
  }, []);

  const submitPayoutRequest = async () => {
    const minAmount = summary?.minPayoutAmount ?? 200;
    const numericAmount = requestAmount.trim() ? Number(requestAmount) : summary?.availableBalance ?? 0;
    if (!Number.isFinite(numericAmount) || numericAmount < minAmount) {
      toast.error(`الحد الأدنى للسحب هو ${minAmount} ${currency}`);
      return;
    }
    setRequesting(true);
    try {
      await themeMarketplaceService.requestDeveloperPayout({
        amount: numericAmount,
        notes: requestNotes.trim() || undefined,
      });
      toast.success("تم إرسال طلب سحب الأرباح للمراجعة المالية");
      setRequestNotes("");
      await reloadPayouts();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر إرسال طلب السحب");
    } finally {
      setRequesting(false);
    }
  };

  const savePayoutSettings = async () => {
    if (accountHolder.trim().length < 2 || accountNumber.trim().length < 4) {
      toast.error("أدخل اسم المستفيد ورقم الحساب / المحفظة بشكل صحيح");
      return;
    }
    setSaving(true);
    try {
      const saved = await themeMarketplaceService.saveDeveloperPayoutSettings({
        method,
        accountHolder,
        bankName,
        accountNumber,
        taxId,
        notes,
      });
      setData((current) => (current ? { ...current, payoutSettings: saved } : current));
      toast.success("تم حفظ بيانات استلام الأرباح بنجاح");
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر حفظ بيانات الاستلام");
    } finally {
      setSaving(false);
    }
  };

  const summary = data?.summary;
  const ledger = data?.ledger || [];
  const payoutRequests = data?.payoutRequests || [];
  const currency = summary?.currency || "EGP";
  const minPayoutAmount = summary?.minPayoutAmount ?? 200;

  return (
    <DeveloperPortalLayout>
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>الرصيد المتاح للسحب</span>
              <Wallet className="size-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
              {loading ? "…" : <span dir="ltr" className="inline-block">{summary?.availableBalance ?? 0} {currency}</span>}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              محول فعلياً:{" "}
              <span dir="ltr" className="inline-block tabular-nums">
                {summary?.totalPaidOut ?? 0} {currency}
              </span>{" "}
              · طلبات معلقة:{" "}
              <span dir="ltr" className="inline-block tabular-nums">
                {summary?.pendingPayoutBalance ?? 0} {currency}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>معلق (فترة الضمان {summary?.holdDays ?? 14} يوم)</span>
              <Clock className="size-4 text-amber-600" />
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : <span dir="ltr" className="inline-block">{summary?.pendingHoldBalance ?? 0} {currency}</span>}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="text-xs text-muted-foreground">صافي أرباحك الإجمالي (85%)</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : <span dir="ltr" className="inline-block">{summary?.netEarnings ?? 0} {currency}</span>}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="text-xs text-muted-foreground">إجمالي مبيعات قوالبك</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : <span dir="ltr" className="inline-block">{summary?.grossRevenue ?? 0} {currency}</span>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-xl border border-border/70 bg-card">
            <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
              <h2 className="text-sm font-semibold">سجل المبيعات والتسويات</h2>
              <span className="text-xs text-muted-foreground">عمولة المنصة 15%</span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">جارٍ التحميل…</div>
            ) : ledger.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                لا توجد مبيعات مدفوعة بعد. تظهر كل عملية بيع لقوالبك هنا فوراً بحساب العمولة والصافي.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
                      <th className="px-4 py-3 font-medium">القالب</th>
                      <th className="px-4 py-3 font-medium">الإجمالي</th>
                      <th className="px-4 py-3 font-medium">عمولة 15%</th>
                      <th className="px-4 py-3 font-medium">صافي المطور</th>
                      <th className="px-4 py-3 font-medium">الحالة</th>
                      <th className="px-4 py-3 font-medium">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((row) => (
                      <tr key={row.id} className="border-b border-border/70 last:border-0">
                        <td className="px-4 py-3 font-medium">{row.themeName}</td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          <span dir="ltr" className="inline-block">
                            {row.grossAmount} {row.currency}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                          <span dir="ltr" className="inline-block">
                            -{row.platformFee} {row.currency}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold tabular-nums text-emerald-700">
                          <span dir="ltr" className="inline-block">
                            +{row.netAmount} {row.currency}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] ${
                              row.payoutStatus === "AVAILABLE"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {row.payoutStatus === "AVAILABLE" ? "متاح للسحب" : "فترة الضمان"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-muted-foreground tabular-nums">
                          {new Date(row.createdAt).toLocaleDateString("ar-EG")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-xl border border-border/70 bg-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="size-4 text-petrol" />
                <h2 className="text-sm font-semibold">بيانات استلام الأرباح</h2>
              </div>
              {data?.payoutSettings?.configured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] text-emerald-700">
                  <CheckCircle2 className="size-3" />
                  مُفعّل
                </span>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">طريقة الاستلام</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as ThemeDeveloperPayoutMethod)}
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                >
                  {Object.entries(METHOD_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">اسم المستفيد</label>
                <input
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="الاسم الكامل لصاحب الحساب"
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                />
              </div>

              {method === "BANK_TRANSFER" && (
                <div>
                  <label className="mb-1 block text-xs font-medium">اسم البنك</label>
                  <input
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="البنك الأهلي / CIB / ..."
                    className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium">
                  {method === "BANK_TRANSFER"
                    ? "رقم الحساب / IBAN"
                    : method === "INSTAPAY"
                      ? "عنوان InstaPay (IPA) أو الموبايل"
                      : "رقم محفظة فودافون كاش"}
                </label>
                <input
                  dir="ltr"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder={method === "INSTAPAY" ? "name@instapay" : "EG... / 010..."}
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">البطاقة الضريبية (اختياري)</label>
                <input
                  dir="ltr"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="اختياري للفواتير"
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">ملاحظات الصرف (اختياري)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات إضافية لفريق المالية"
                  className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs"
                />
              </div>

              <button
                type="button"
                disabled={saving || loading}
                onClick={savePayoutSettings}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white active:scale-[0.98] disabled:opacity-60"
              >
                {saving ? "جارٍ الحفظ…" : "حفظ بيانات الاستلام"}
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ArrowUpRight className="size-4 text-emerald-600" />
                <span>طلب سحب الرصيد المتاح</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                الحد الأدنى للسحب <span dir="ltr" className="inline-block">{minPayoutAmount} {currency}</span>. تُحول الأرباح إلى وسيلة الاستلام المفعّلة في قسم «بيانات استلام الأرباح».
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium">المبلغ ({currency})</label>
                <input
                  dir="ltr"
                  type="number"
                  min={minPayoutAmount}
                  step={10}
                  value={requestAmount}
                  onChange={(e) => setRequestAmount(e.target.value)}
                  placeholder={String(summary?.availableBalance ?? minPayoutAmount)}
                  className="w-32 rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium">ملاحظة (اختياري)</label>
                <input
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="ملاحظة لفريق المالية"
                  className="w-44 rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={
                  requesting ||
                  loading ||
                  !data?.payoutSettings?.configured ||
                  (summary?.availableBalance ?? 0) < minPayoutAmount
                }
                onClick={submitPayoutRequest}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {requesting ? "جارٍ الإرسال…" : "إرسال طلب سحب"}
              </button>
            </div>
          </div>

          {payoutRequests.length > 0 && (
            <div className="mt-4 overflow-x-auto border-t border-border/70 pt-3">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-right text-[11px] text-muted-foreground">
                    <th className="py-2 font-medium">رقم الطلب</th>
                    <th className="py-2 font-medium">المبلغ</th>
                    <th className="py-2 font-medium">الوسيلة</th>
                    <th className="py-2 font-medium">الحالة</th>
                    <th className="py-2 font-medium">مرجع التحويل / ملاحظات</th>
                    <th className="py-2 font-medium">التاريخ</th>
                    <th className="py-2 font-medium">الفاتورة</th>
                  </tr>
                </thead>
                <tbody>
                  {payoutRequests.map((reqItem) => {
                    const meta = PAYOUT_STATUS_META[reqItem.status] ?? PAYOUT_STATUS_META.PENDING;
                    return (
                      <tr key={reqItem.id} className="border-t border-border/50">
                        <td className="py-2 font-mono text-[11px]" dir="ltr">
                          {reqItem.id}
                        </td>
                        <td className="py-2 font-semibold tabular-nums">
                          <span dir="ltr" className="inline-block">
                            {reqItem.amount} {reqItem.currency}
                          </span>
                        </td>
                        <td className="py-2">{METHOD_LABELS[reqItem.method] ?? reqItem.method}</td>
                        <td className="py-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {reqItem.transferReference ? (
                            <span className="font-mono text-foreground" dir="ltr">
                              {reqItem.transferReference}
                            </span>
                          ) : (
                            reqItem.adminNotes || "—"
                          )}
                        </td>
                        <td className="py-2 tabular-nums text-muted-foreground">
                          {reqItem.requestedAt
                            ? new Date(reqItem.requestedAt).toLocaleDateString("ar-EG")
                            : "—"}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => setStatementItem(reqItem)}
                            className="inline-flex items-center gap-1 rounded border border-border/70 px-2 py-1 text-[11px] hover:bg-muted/40"
                          >
                            <Printer className="size-3" />
                            <span>كشف تسوية</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-5 text-xs leading-6 text-muted-foreground">
          تُحسب أرباحك بنسبة 85% من قيمة كل عملية بيع بعد خصم عمولة المنصة (15%). تنتقل الأرباح من فترة الضمان ({summary?.holdDays ?? 14} يوماً) إلى الرصيد المتاح للسحب تلقائياً.
        </div>

        {statementItem && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <div>
                  <div className="text-xs text-muted-foreground">MaxP Theme Partners Statement</div>
                  <h3 className="text-base font-semibold">فاتورة تسوية أرباح المطور</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStatementItem(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground">رقم التسوية:</span>{" "}
                  <strong className="font-mono" dir="ltr">{statementItem.id}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">الحالة:</span>{" "}
                  <strong>{PAYOUT_STATUS_META[statementItem.status]?.label ?? statementItem.status}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">المستفيد:</span>{" "}
                  <strong>{statementItem.accountHolder}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">الوسيلة:</span>{" "}
                  <strong>{METHOD_LABELS[statementItem.method] ?? statementItem.method}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">الحساب:</span>{" "}
                  <strong dir="ltr">{statementItem.accountNumber}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">الرقم الضريبي:</span>{" "}
                  <strong dir="ltr">{data?.payoutSettings?.taxId || "—"}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">صافي المبلغ المحوّل (85%):</span>{" "}
                  <strong dir="ltr" className="inline-block text-emerald-700">
                    {statementItem.amount} {statementItem.currency}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">تقدير الإجمالي قبل عمولة 15%:</span>{" "}
                  <strong dir="ltr" className="inline-block">
                    {Math.round((statementItem.amount / 0.85) * 100) / 100} {statementItem.currency}
                  </strong>
                </div>
                {statementItem.transferReference && (
                  <div className="col-span-2">
                    <span className="text-muted-foreground">مرجع التحويل البنكي/المالي:</span>{" "}
                    <strong className="font-mono" dir="ltr">{statementItem.transferReference}</strong>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-petrol px-4 py-2 text-xs font-medium text-white"
                >
                  <Printer className="size-3.5" />
                  <span>طباعة / حفظ PDF</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DeveloperPortalLayout>
  );
}
