import { useState, useEffect, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { api, getAuthHeaders } from "./education-management/api";
import {
  Calculator,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
} from "lucide-react";
import { DateInput } from "../../components/ui/DateInput";
import { EducationPageHeader } from "./education-management/EducationPageHeader";
import { EducationStatStrip } from "./education-management/EducationStatStrip";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "./education-management/EducationFilterBar";
import { EducationSegments } from "./education-management/EducationSegments";
import {
  EducationTeacherPaymentsMobileList,
  type TeacherPaymentRow,
} from "./EducationTeacherPaymentsMobileList";

interface Teacher {
  id: string;
  name: string;
  subjectRates?: { subjectId: string; hourlyRate: number; subject: { name: string } }[];
}

interface CalcResult {
  teacherId: string;
  periodFrom: string;
  periodTo: string;
  totalSessions: number;
  totalHours: number;
  grossAmount: number;
  hourlyRate: number;
  sessions: { id: string; date: string; subject: string; duration: number }[];
}

export default function EducationTeacherPaymentsPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [payments, setPayments] = useState<TeacherPaymentRow[]>([]);
  const [selectedTeacher, setSelectedTeacher] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [calcTeacher, setCalcTeacher] = useState("");
  const [calcFrom, setCalcFrom] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0]
  );
  const [calcTo, setCalcTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [calcRate, setCalcRate] = useState(0);
  const [calcResult, setCalcResult] = useState<CalcResult | null>(null);
  const [calcError, setCalcError] = useState("");
  const [calcLoading, setCalcLoading] = useState(false);
  const [showCalc, setShowCalc] = useState(false);

  const [deductions, setDeductions] = useState(0);
  const [paymentNotes, setPaymentNotes] = useState("");

  const fetchTeachers = useCallback(async () => {
    try {
      const res = await fetch(api("teachers"), { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setTeachers(data.data);
      } else {
        setTeachers([]);
      }
    } catch {
      setTeachers([]);
    }
  }, []);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedTeacher) params.append("teacherId", selectedTeacher);
      if (paymentFilter) params.append("status", paymentFilter);
      const res = await fetch(api(`payments?${params}`), { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setPayments(data.data);
      } else {
        setPayments([]);
      }
    } catch {
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, [selectedTeacher, paymentFilter]);

  useEffect(() => {
    fetchTeachers();
  }, [fetchTeachers]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const handleCalculate = async () => {
    if (!calcTeacher || !calcFrom || !calcTo) return;
    setCalcLoading(true);
    setCalcResult(null);
    setCalcError("");
    try {
      const res = await fetch(api("payments/calculate"), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ teacherId: calcTeacher, from: calcFrom, to: calcTo, hourlyRate: calcRate }),
      });
      const data = await res.json();
      if (data.success) {
        setCalcResult(data.data);
      } else {
        setCalcError(data.error || (isEn ? "Failed to calculate dues" : "فشل احتساب المستحقات"));
      }
    } catch {
      setCalcError(
        isEn ? "Failed to connect to server. Please try again" : "تعذر الاتصال بالخادم لاحتساب المستحقات. حاول مرة أخرى"
      );
    } finally {
      setCalcLoading(false);
    }
  };

  const handleCreatePayment = async () => {
    if (!calcResult) return;
    try {
      const res = await fetch(api("payments"), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          teacherId: calcResult.teacherId,
          periodFrom: calcResult.periodFrom,
          periodTo: calcResult.periodTo,
          totalSessions: calcResult.totalSessions,
          totalHours: calcResult.totalHours,
          hourlyRate: calcResult.hourlyRate,
          grossAmount: calcResult.grossAmount,
          deductions,
          notes: paymentNotes,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCalc(false);
        setCalcResult(null);
        fetchPayments();
      } else {
        alert(data.error || (isEn ? "Failed to record payment" : "فشل تسجيل الدفعة"));
      }
    } catch {
      alert(isEn ? "Failed to connect to server. Please try again" : "تعذر الاتصال بالخادم لتسجيل الدفعة. حاول مرة أخرى");
    }
  };

  const handleMarkPaid = async (id: string) => {
    try {
      const res = await fetch(api(`payments/${id}/mark-paid`), { method: "PUT", headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        fetchPayments();
      } else {
        alert(data.error || (isEn ? "Failed to confirm payment" : "فشل تأكيد الدفع"));
      }
    } catch {
      alert(isEn ? "Failed to connect to server. Please try again" : "تعذر الاتصال بالخادم لتأكيد الدفع. حاول مرة أخرى");
    }
  };

  const handleCancel = async (id: string) => {
    const confirmed = window.confirm(
      isEn ? "Cancel this payroll? Treasury entries will be reversed." : "إلغاء هذا المسير؟ سيتم عكس قيد الخزينة المرتبط به."
    );
    if (!confirmed) return;
    const reason = window.prompt(isEn ? "Reason (optional)" : "سبب الإلغاء (اختياري)") || "";
    try {
      const res = await fetch(api(`payments/${id}/cancel`), {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (data.success) {
        fetchPayments();
      } else {
        alert(data.error || (isEn ? "Failed to cancel payroll" : "فشل إلغاء المسير"));
      }
    } catch {
      alert(isEn ? "Failed to connect to server. Please try again" : "تعذر الاتصال بالخادم لإلغاء المسير. حاول مرة أخرى");
    }
  };

  const stats = useMemo(() => {
    const paidAmount = payments.filter((p) => p.status === "PAID").reduce((acc, p) => acc + (p.netAmount || 0), 0);
    const pendingAmount = payments.filter((p) => p.status === "PENDING").reduce((acc, p) => acc + (p.netAmount || 0), 0);
    const totalHours = payments.reduce((acc, p) => acc + (p.totalHours || 0), 0);
    return { paidAmount, pendingAmount, totalHours };
  }, [payments]);

  const egp = t("education.common.egp", isEn ? "EGP" : "ج.م");
  const hourUnit = t("education.common.hour", isEn ? "hrs" : "ساعة");
  const locale = isEn ? "en-US" : "ar-EG";

  return (
    <div
      className="mx-auto h-full min-h-0 w-full max-w-[1600px] flex-1 space-y-4 overflow-y-auto p-3 pb-24 font-sans sm:p-5 sm:pb-12 lg:p-6"
      dir={isEn ? "ltr" : "rtl"}
    >
      <EducationPageHeader
        tab="teacher-payments"
        count={payments.length}
        actions={
          <>
            <button
              type="button"
              onClick={fetchPayments}
              disabled={loading}
              aria-label={isEn ? "Refresh" : "تحديث"}
              title={isEn ? "Refresh" : "تحديث"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCalc(true);
                setCalcResult(null);
                setCalcError("");
                setDeductions(0);
                setPaymentNotes("");
              }}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
            >
              <Calculator className="h-4 w-4" aria-hidden="true" />
              {t("education.payments.calcButton", isEn ? "Calculate payroll" : "حساب مرتب مدرس")}
            </button>
          </>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationStatStrip
          items={[
            {
              key: "paid",
              label: t("education.payments.completedPayments", isEn ? "Paid" : "مدفوع"),
              value: stats.paidAmount.toLocaleString(),
              unit: egp,
              tone: "success",
            },
            {
              key: "pending",
              label: t("education.payments.pendingDues", isEn ? "Due" : "مستحق"),
              value: stats.pendingAmount.toLocaleString(),
              unit: egp,
              tone: "warning",
            },
            {
              key: "hours",
              label: t("education.payments.totalHoursDisbursed", isEn ? "Hours" : "ساعات"),
              value: stats.totalHours.toLocaleString(),
              unit: hourUnit,
            },
          ]}
        />

        <div className="border-t border-border/70">
          <EducationFilterBar
            activeCount={selectedTeacher ? 1 : 0}
            onReset={() => setSelectedTeacher("")}
            trailing={
              <EducationSegments
                value={paymentFilter}
                onChange={setPaymentFilter}
                label={isEn ? "Payment status" : "حالة الدفع"}
                options={[
                  { value: "", label: isEn ? "All" : "الكل" },
                  { value: "PENDING", label: t("education.payments.pending", isEn ? "Pending" : "معلق") },
                  { value: "PAID", label: t("education.payments.paid", isEn ? "Paid" : "مدفوع") },
                ]}
              />
            }
          >
            <select
              className={EDUCATION_FILTER_FIELD}
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              aria-label={t("education.payments.fieldTeacher", isEn ? "Teacher" : "المدرس") ?? undefined}
            >
              <option value="">
                {t("education.payments.allTeachers", isEn ? "All teachers" : "كل المدرسين")} ({teachers.length})
              </option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
          </EducationFilterBar>
        </div>

        <div className="border-t border-border/70">
          {payments.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              {loading
                ? t("education.common.loading", isEn ? "Loading..." : "جاري التحميل...")
                : t("education.payments.noData", isEn ? "No payments yet" : "لا توجد مدفوعات بعد")}
            </div>
          ) : (
            <>
              <EducationTeacherPaymentsMobileList
                payments={payments}
                isEn={isEn}
                onMarkPaid={handleMarkPaid}
                onCancel={handleCancel}
              />

              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[750px] text-xs">
                  <thead>
                    <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colTeacher", isEn ? "Teacher" : "المدرس")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colPeriod", isEn ? "Period" : "الفترة")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colSessions", isEn ? "Sessions" : "الحصص")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colHours", isEn ? "Hours" : "الساعات")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colGross", isEn ? "Gross" : "الإجمالي")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colDeductions", isEn ? "Deductions" : "الخصومات")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colNet", isEn ? "Net due" : "الصافي")}
                      </th>
                      <th className="px-4 py-3 text-start font-semibold">
                        {t("education.payments.colStatus", isEn ? "Status" : "الحالة")}
                      </th>
                      <th className="px-4 py-3 text-end font-semibold">
                        {t("education.payments.colAction", isEn ? "Action" : "الإجراء")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {payments.map((p) => {
                      const isPaid = p.status === "PAID";
                      const isPending = p.status === "PENDING";
                      return (
                        <tr key={p.id} className="transition-colors hover:bg-muted/20">
                          <td className="px-4 py-3 font-semibold text-foreground">{p.teacher?.name || "…"}</td>
                          <td className="px-4 py-3 font-mono tabular-nums text-muted-foreground">
                            {new Date(p.periodFrom).toLocaleDateString(locale)} -{" "}
                            {new Date(p.periodTo).toLocaleDateString(locale)}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-foreground">{p.totalSessions}</td>
                          <td className="px-4 py-3 font-mono tabular-nums text-foreground">{p.totalHours}</td>
                          <td className="px-4 py-3 font-medium text-foreground">
                            <span className="font-mono tabular-nums">{p.grossAmount}</span> {egp}
                          </td>
                          <td className="px-4 py-3 text-destructive">
                            {p.deductions > 0 ? (
                              <>
                                <span className="font-mono tabular-nums">-{p.deductions}</span> {egp}
                              </>
                            ) : (
                              "…"
                            )}
                          </td>
                          <td className="px-4 py-3 font-bold text-foreground">
                            <span className="font-mono tabular-nums">{p.netAmount}</span> {egp}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                isPaid
                                  ? "border-success/20 bg-success/10 text-success"
                                  : isPending
                                  ? "border-warning/20 bg-warning/10 text-warning"
                                  : "border-destructive/20 bg-destructive/10 text-destructive"
                              }`}
                            >
                              {isPaid ? (
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              ) : isPending ? (
                                <Clock className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <AlertCircle className="h-3 w-3" aria-hidden="true" />
                              )}
                              {isPaid
                                ? t("education.payments.paid", isEn ? "Paid" : "مدفوع")
                                : isPending
                                ? t("education.payments.pending", isEn ? "Pending" : "معلق")
                                : t("education.payments.cancelled", isEn ? "Cancelled" : "ملغي")}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              {isPending ? (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(p.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-success/20 bg-success/10 px-2.5 text-[11px] font-medium text-success transition-colors hover:bg-success/20"
                                >
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  {t("education.payments.confirmPayment", isEn ? "Confirm payment" : "تأكيد الدفع")}
                                </button>
                              ) : null}
                              {isPaid || isPending ? (
                                <button
                                  type="button"
                                  onClick={() => handleCancel(p.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-destructive/10 px-2.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20"
                                >
                                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                                  {isEn ? "Cancel" : "إلغاء"}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {showCalc ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!calcLoading) setShowCalc(false);
          }}
          dir={isEn ? "ltr" : "rtl"}
        >
          <div
            className="mx-auto max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-border/70 bg-card p-4 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-foreground">
                  {t("education.payments.modalTitle", isEn ? "Calculate teacher dues" : "حساب مستحقات المدرس")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCalc(false)}
                aria-label={isEn ? "Close" : "إغلاق"}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!calcResult ? (
              <div className="space-y-3.5 text-xs">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {t("education.payments.fieldTeacher", isEn ? "Teacher" : "المدرس")}
                  </label>
                  <select
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    value={calcTeacher}
                    onChange={(e) => {
                      setCalcTeacher(e.target.value);
                      const tObj = teachers.find((item) => item.id === e.target.value);
                      const firstRate = tObj?.subjectRates?.[0]?.hourlyRate;
                      if (firstRate !== undefined) setCalcRate(firstRate);
                    }}
                  >
                    <option value="">
                      {t("education.payments.selectTeacher", isEn ? "Select teacher" : "اختر المدرس")}
                    </option>
                    {teachers.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>
                        {teacher.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">
                      {t("education.payments.fromDate", isEn ? "From date" : "من تاريخ")}
                    </label>
                    <DateInput
                      className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      value={calcFrom}
                      onChange={(e) => setCalcFrom(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">
                      {t("education.payments.toDate", isEn ? "To date" : "إلى تاريخ")}
                    </label>
                    <DateInput
                      className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      value={calcTo}
                      onChange={(e) => setCalcTo(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {t("education.payments.hourlyRate", isEn ? "Hourly rate (EGP)" : "سعر الساعة المعتمد (ج.م)")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    value={calcRate}
                    onChange={(e) => setCalcRate(Number(e.target.value))}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCalculate}
                  disabled={calcLoading || !calcTeacher}
                  className="h-10 w-full rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                >
                  {calcLoading
                    ? t("education.payments.calculating", isEn ? "Calculating..." : "جاري احتساب الساعات والحصص...")
                    : t("education.payments.calcGross", isEn ? "Calculate total dues" : "حساب المستحقات الإجمالية")}
                </button>

                {calcError ? (
                  <div className="flex items-start gap-1.5 text-[11px] text-destructive">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{calcError}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div className="rounded-xl border border-border/70 bg-muted/40 p-3">
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div>
                      <div className="font-mono text-lg font-bold tabular-nums text-foreground">
                        {calcResult.totalSessions}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {t("education.payments.sessions", isEn ? "Sessions" : "الحصص")}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-bold tabular-nums text-foreground">
                        {calcResult.totalHours}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {t("education.payments.hours", isEn ? "Hours" : "الساعات")}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-lg font-bold tabular-nums text-foreground">
                        {calcResult.hourlyRate}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {t("education.payments.ratePerHr", isEn ? "Rate/hr" : "السعر/س")}
                      </div>
                    </div>
                    <div>
                      <div className="text-lg font-bold text-success">
                        <span className="font-mono tabular-nums">{calcResult.grossAmount}</span>{" "}
                        <span className="text-xs font-medium">{egp}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {t("education.payments.grossTotal", isEn ? "Total" : "الإجمالي")}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {t("education.payments.deductionsField", isEn ? "Deductions (EGP)" : "الخصومات أو الاستقطاعات (ج.م)")}
                  </label>
                  <input
                    type="number"
                    min={0}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 font-mono text-xs tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    value={deductions}
                    onChange={(e) => setDeductions(Number(e.target.value))}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {t("education.payments.notesField", isEn ? "Payment notes" : "ملاحظات الصرف والتحويل")}
                  </label>
                  <textarea
                    rows={2}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                  />
                </div>

                <div className="flex items-center gap-2 border-t border-border/70 pt-2">
                  <button
                    type="button"
                    onClick={handleCreatePayment}
                    className="h-10 flex-1 rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    {t("education.payments.approveAndCreate", isEn ? "Approve & create payment" : "اعتماد وإنشاء الدفعة")} (
                    <span className="font-mono tabular-nums">{(calcResult.grossAmount - deductions).toLocaleString()}</span>{" "}
                    {egp})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalcResult(null)}
                    className="h-10 rounded-lg bg-muted px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted/80"
                  >
                    {t("education.common.edit", isEn ? "Edit" : "تعديل")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
