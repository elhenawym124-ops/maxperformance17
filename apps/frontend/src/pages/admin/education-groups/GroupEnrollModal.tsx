import React from "react";
import { useTranslation } from "react-i18next";
import { XCircle, Search } from "lucide-react";
import type { EducationGroup } from "./types";

export interface GroupEnrollModalProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  setEnrollModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleEnrollStudent: (e: React.FormEvent) => Promise<void>;
  enrollStudentFilter: string;
  setEnrollStudentFilter: React.Dispatch<React.SetStateAction<string>>;
  enrollStudentId: string;
  setEnrollStudentId: React.Dispatch<React.SetStateAction<string>>;
  eligibleStudents: any[];
  enrollPaymentStatus: string;
  setEnrollPaymentStatus: React.Dispatch<React.SetStateAction<string>>;
  enrollAmountPaid: number | string;
  setEnrollAmountPaid: React.Dispatch<React.SetStateAction<number | string>>;
}

export function GroupEnrollModal({
  activeGroup,
  isEn,
  setEnrollModalOpen,
  handleEnrollStudent,
  enrollStudentFilter,
  setEnrollStudentFilter,
  enrollStudentId,
  setEnrollStudentId,
  eligibleStudents,
  enrollPaymentStatus,
  setEnrollPaymentStatus,
  enrollAmountPaid,
  setEnrollAmountPaid,
}: GroupEnrollModalProps) {
  const { t } = useTranslation();

  return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir={isEn ? "ltr" : "rtl"}>
          <div className="bg-card border border-border rounded-xl shadow-2xl p-6 w-full max-w-md mx-auto space-y-4 font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                {t("education.groups.enrollInGroupTitle", isEn ? "Enroll Student in" : "تسجيل طالب في")} ({activeGroup.name})
              </h3>
              <button
                type="button"
                onClick={() => setEnrollModalOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEnrollStudent} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  {t("education.groups.selectStudentLabel", isEn ? "Select Student to Enroll *" : "اختر الطالب للتسجيل *")}
                </label>
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 text-muted-foreground absolute top-1/2 -translate-y-1/2 ${isEn ? "left-2.5" : "right-2.5"}`} />
                  <input
                    type="text"
                    value={enrollStudentFilter}
                    onChange={(e) => setEnrollStudentFilter(e.target.value)}
                    placeholder={t("education.groups.searchStudentPrompt", isEn ? "Search by name, phone, or code..." : "ابحث عن طالب بالاسم، الهاتف، أو الكود...")}
                    className={`w-full bg-background border border-input rounded-xl py-1.5 text-xs text-foreground focus:ring-1 focus:ring-primary ${
                      isEn ? "ps-8 pe-3" : "pe-8 ps-3"
                    }`}
                  />
                </div>
                <select
                  required
                  value={enrollStudentId}
                  onChange={(e) => setEnrollStudentId(e.target.value)}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                >
                  <option value="">
                    {eligibleStudents.length === 0
                      ? (isEn ? "No available students to enroll" : "لا يوجد طلاب متاحون للتسجيل")
                      : (isEn ? "Select student from list..." : "اختر الطالب من القائمة...")}
                  </option>
                  {eligibleStudents.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.firstName} {st.lastName || ""} {st.code ? `(${st.code})` : ""} - {st.phone || (isEn ? "No phone" : "بدون هاتف")}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-muted-foreground">
                  ({t("education.groups.enrolledHiddenNotice", isEn ? "Already enrolled students are hidden automatically to prevent duplication" : "يتم إخفاء الطلاب المسجلين بالفعل في هذه المجموعة تلقائياً لمنع التكرار")})
                </span>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  {t("education.groups.feeStatusLabel", isEn ? "Subscription Payment Status" : "حالة سداد الاشتراك")}
                </label>
                <select
                  value={enrollPaymentStatus}
                  onChange={(e) => setEnrollPaymentStatus(e.target.value)}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                >
                  <option value="PAID">{t("education.groups.paidFull", isEn ? "Paid in Full" : "مسدد بالكامل")}</option>
                  <option value="PENDING">{t("education.groups.pendingPay", isEn ? "Pending / Unpaid" : "معلق / لم يسدد بعد")}</option>
                  <option value="PARTIAL">{t("education.groups.partialPay", isEn ? "Partial Payment" : "سداد جزئي")}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  {t("education.groups.amountPaidLabel", isEn ? "Amount Paid (EGP)" : "المبلغ المدفوع (ج.م)")}
                </label>
                <input
                  type="number"
                  min="0"
                  value={enrollAmountPaid}
                  onChange={(e) => setEnrollAmountPaid(e.target.value)}
                  placeholder={activeGroup.feeAmount ? `${isEn ? "Default value:" : "القيمة الافتراضية:"} ${activeGroup.feeAmount}` : "0"}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                />
              </div>

              {activeGroup.activeMembers >= activeGroup.capacity && (
                <div className="p-3 bg-warning/10 border border-warning/20 text-warning dark:text-warning rounded-xl text-xs space-y-1">
                  <strong>{t("education.common.warning", isEn ? "Notice:" : "تنبيه:")}</strong>{" "}
                  {isEn
                    ? `Group has reached maximum capacity (${activeGroup.capacity} students). Student will automatically be placed on the Waiting List.`
                    : `المجموعة مكتملة العدد (${activeGroup.capacity} طالب). سيتم إضافة الطالب تلقائياً في قائمة الانتظار إلا إذا تم تفريغ مقعد.`}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEnrollModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  {t("education.common.cancel", isEn ? "Cancel" : "إلغاء")}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
                >
                  {t("education.groups.confirmEnrollBtn", isEn ? "Confirm Enrollment" : "تأكيد التسجيل")}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
