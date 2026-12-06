import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Landmark, Wallet } from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperPayoutMethod,
  type ThemeDeveloperPayoutsPayload,
} from "../../services/themeMarketplaceService";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const METHOD_LABELS: Record<ThemeDeveloperPayoutMethod, string> = {
  INSTAPAY: "إنستا باي (InstaPay)",
  BANK_TRANSFER: "تحويل بنكي (Bank Transfer)",
  VODAFONE_CASH: "فودافون كاش (Vodafone Cash)",
};

export default function ThemeDeveloperPayouts() {
  const [data, setData] = useState<ThemeDeveloperPayoutsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [method, setMethod] = useState<ThemeDeveloperPayoutMethod>("INSTAPAY");
  const [accountHolder, setAccountHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    themeMarketplaceService
      .getDeveloperPayouts()
      .then((payload) => {
        setData(payload);
        if (payload?.payoutSettings) {
          setMethod(payload.payoutSettings.method);
          setAccountHolder(payload.payoutSettings.accountHolder);
          setBankName(payload.payoutSettings.bankName);
          setAccountNumber(payload.payoutSettings.accountNumber);
          setTaxId(payload.payoutSettings.taxId);
          setNotes(payload.payoutSettings.notes);
        }
      })
      .catch(() => toast.error("تعذر تحميل سجل الأرباح"))
      .finally(() => setLoading(false));
  }, []);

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
  const currency = summary?.currency || "EGP";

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
              {loading ? "…" : `${summary?.availableBalance ?? 0} ${currency}`}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>معلق (فترة الضمان {summary?.holdDays ?? 14} يوم)</span>
              <Clock className="size-4 text-amber-600" />
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : `${summary?.pendingHoldBalance ?? 0} ${currency}`}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="text-xs text-muted-foreground">صافي أرباحك الإجمالي (85%)</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : `${summary?.netEarnings ?? 0} ${currency}`}
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4">
            <div className="text-xs text-muted-foreground">إجمالي مبيعات قوالبك</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "…" : `${summary?.grossRevenue ?? 0} ${currency}`}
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
                          {row.grossAmount} {row.currency}
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                          -{row.platformFee} {row.currency}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold tabular-nums text-emerald-700">
                          +{row.netAmount} {row.currency}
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

        <div className="rounded-xl border border-border/70 bg-card p-5 text-xs leading-6 text-muted-foreground">
          تُحسب أرباحك بنسبة 85% من قيمة كل عملية بيع بعد خصم عمولة المنصة (15%). تنتقل الأرباح من فترة الضمان ({summary?.holdDays ?? 14} يوماً) إلى الرصيد المتاح للسحب تلقائياً.
        </div>
      </div>
    </DeveloperPortalLayout>
  );
}
