import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../api";
import type { EducationEnrollment } from "../types";
import { computeRenewalExpiry } from "../educationSharedHelpers";
import { monthsLabel } from "./enrollmentHelpers";
import type { EnrollmentActivationFilter, RenewalSummary } from "./types";

interface UseEnrollmentsTabArgs {
  enrollments: EducationEnrollment[];
  onRefresh: () => void;
}

export const useEnrollmentsTab = ({ enrollments, onRefresh }: UseEnrollmentsTabArgs) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  const [selectedEnrollmentForInstallments, setSelectedEnrollmentForInstallments] =
    useState<EducationEnrollment | null>(null);
  const [payingInstallment, setPayingInstallment] = useState(false);

  // الافتراضي: الاشتراكات النشطة فقط - المعطلة تظهر بفلتر صريح
  const [activationFilter, setActivationFilter] = useState<EnrollmentActivationFilter>("active");
  const activeCount = enrollments.filter((e) => e.isActive !== false).length;
  const inactiveCount = enrollments.length - activeCount;
  const visibleEnrollments = enrollments.filter((e) =>
    activationFilter === "all" ? true : activationFilter === "active" ? e.isActive !== false : e.isActive === false
  );
  const emptyMessage =
    enrollments.length > 0 && visibleEnrollments.length === 0
      ? isEn
        ? "No subscriptions match this filter"
        : "لا توجد اشتراكات مطابقة للفلتر"
      : t("education.enrollments.empty", isEn ? "No subscriptions" : "لا توجد اشتراكات");

  // تجديد اشتراك: يمدد المدة، يسجل الدفعة، ويمدّد تجديد المجموعة
  const [renewTarget, setRenewTarget] = useState<EducationEnrollment | null>(null);
  const [renewMonths, setRenewMonths] = useState(3);
  const [renewAmount, setRenewAmount] = useState(0);
  const [renewMethod, setRenewMethod] = useState<"CASH" | "CARD" | "TRANSFER">("CASH");
  const [renewSaving, setRenewSaving] = useState(false);

  // ملخص التجديدات: عدد ومبلغ التجديدات، الإيراد الشهري المتكرر، واللي بتنتهي خلال أسبوع
  const [renewalSummary, setRenewalSummary] = useState<RenewalSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(api("enrollments/renewals-report?months=6"), { headers: getAuthHeaders() });
        const data = await res.json();
        if (!cancelled && data?.success) {
          setRenewalSummary({
            renewals: Number(data.data?.totals?.renewals) || 0,
            amount: Number(data.data?.totals?.amount) || 0,
            mrr: Number(data.data?.mrr) || 0,
            expiringIn7Days: Number(data.data?.expiringIn7Days) || 0,
            activeWithoutExpiry: Number(data.data?.activeWithoutExpiry) || 0,
          });
        }
      } catch {
        /* الملخص تحسيني - تجاهل الفشل بدون تعطيل الصفحة */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const openRenew = (enrollment: EducationEnrollment) => {
    const months = Math.min(24, Math.max(1, Number(enrollment.package?.durationMonths) || 3));
    setRenewMonths(months);
    // Money carried over from earlier terms is not part of this term's price.
    const carried = (enrollment.installments || []).reduce(
      (sum, inst) => sum + (inst.carried ? Number(inst.amount) || 0 : 0),
      0
    );
    setRenewAmount(Math.max(0, Number(enrollment.finalAmount || enrollment.package?.price || 0) - carried));
    setRenewMethod("CASH");
    setRenewTarget(enrollment);
  };

  const renewPreviewDate = renewTarget ? computeRenewalExpiry(renewTarget.expiresAt, renewMonths) : "";

  const handleRenewEnrollment = async () => {
    if (!renewTarget) return;
    try {
      setRenewSaving(true);
      const res = await fetch(api(`enrollments/${renewTarget.id}/renew`), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ months: renewMonths, amountPaid: renewAmount, paymentMethod: renewMethod }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(
          isEn
            ? `Renewed for ${monthsLabel(renewMonths, isEn)} until ${data.meta?.newExpiry?.slice(0, 10) || renewPreviewDate}`
            : `تم التجديد ${monthsLabel(renewMonths, isEn)} حتى ${data.meta?.newExpiry?.slice(0, 10) || renewPreviewDate}`
        );
        setRenewTarget(null);
        onRefresh();
      } else {
        toast.error(data.error || (isEn ? "Could not renew" : "تعذّر تجديد الاشتراك"));
      }
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Error while renewing" : "حدث خطأ أثناء التجديد"));
    } finally {
      setRenewSaving(false);
    }
  };

  const handlePayInstallment = async (enrollmentId: string, installmentNumber: number) => {
    try {
      setPayingInstallment(true);
      const res = await fetch(api(`enrollments/${enrollmentId}/installments/${installmentNumber}/pay`), {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(isEn ? `Installment #${installmentNumber} marked as paid!` : `تم تحصيل القسط رقم ${installmentNumber} بنجاح!`);
        // The server's answer: collecting one can settle others and changes the paid total.
        setSelectedEnrollmentForInstallments((prev) =>
          prev && prev.id === enrollmentId
            ? { ...prev, amountPaid: data.data?.amountPaid ?? prev.amountPaid, installments: data.data?.installments ?? prev.installments }
            : prev
        );
        onRefresh();
      } else {
        toast.error(data.error || (isEn ? "Failed to pay installment" : "فشل تحصيل القسط"));
      }
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Error" : "حدث خطأ أثناء تحصيل القسط"));
    } finally {
      setPayingInstallment(false);
    }
  };

  return {
    isEn,
    selectedEnrollmentForInstallments,
    setSelectedEnrollmentForInstallments,
    payingInstallment,
    activationFilter,
    setActivationFilter,
    activeCount,
    inactiveCount,
    visibleEnrollments,
    emptyMessage,
    renewTarget,
    setRenewTarget,
    renewMonths,
    setRenewMonths,
    renewAmount,
    setRenewAmount,
    renewMethod,
    setRenewMethod,
    renewSaving,
    renewalSummary,
    openRenew,
    renewPreviewDate,
    handleRenewEnrollment,
    handlePayInstallment,
  };
};
