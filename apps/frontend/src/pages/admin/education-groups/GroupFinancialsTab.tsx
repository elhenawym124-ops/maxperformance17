import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import type { EducationGroup } from "./types";

export interface GroupFinancialsTabProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  handleDownloadGroupReceipt: (groupId: string) => Promise<void>;
  downloadingReceipt: boolean;
  financialsError: string | null;
  fetchGroupFinancials: (groupId: string) => Promise<void>;
  financialsData: any | null;
}

export function GroupFinancialsTab({
  activeGroup,
  isEn,
  handleDownloadGroupReceipt,
  downloadingReceipt,
  financialsError,
  fetchGroupFinancials,
  financialsData,
}: GroupFinancialsTabProps) {
  const { t } = useTranslation();

  return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-semibold text-foreground">
                      {isEn ? "Group collection receipt" : "إيصال تحصيل المجموعة"}
                    </div>
                    <button
                      type="button"
                      onClick={() => activeGroup && handleDownloadGroupReceipt(activeGroup.id)}
                      disabled={downloadingReceipt}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-background border border-border rounded-lg text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {downloadingReceipt
                        ? (isEn ? "Preparing..." : "جاري التحضير...")
                        : (isEn ? "This month's receipt (PDF)" : "إيصال الشهر (PDF)")}
                    </button>
                  </div>
                  {financialsError ? (
                    <div className="p-4 rounded-xl bg-destructive/10 space-y-2 text-center">
                      <p className="text-xs font-semibold text-destructive dark:text-destructive">{financialsError}</p>
                      {activeGroup?.id && (
                        <button
                          type="button"
                          onClick={() => fetchGroupFinancials(activeGroup.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-destructive text-white hover:bg-destructive transition-colors"
                        >
                          {isEn ? "Retry" : "إعادة المحاولة"}
                        </button>
                      )}
                    </div>
                  ) : financialsData ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="bg-muted/40 p-3 rounded-xl space-y-1">
                          <span className="text-muted-foreground">{t("education.groups.collectedFees", isEn ? "Total Collected Fees" : "إجمالي الاشتراكات المحصلة")}</span>
                          <div className="text-lg font-bold text-foreground ">
                            {financialsData.totalCollected} {t("education.common.egp", isEn ? "EGP" : "ج")}
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {t("education.groups.fromPaidStudents", isEn ? `from ${financialsData.paidCount} paid students` : `من ${financialsData.paidCount} طالب مسدد`)}
                          </span>
                        </div>

                        <div className="bg-muted/40 p-3 rounded-xl space-y-1">
                          <span className="text-muted-foreground">{t("education.groups.completedSessions", isEn ? "Executed Sessions" : "المحاضرات المنفذة")}</span>
                          <div className="text-lg font-bold text-foreground ">
                            {financialsData.sessionCount} {t("education.groups.sessionsUnit", isEn ? "sessions" : "محاضرة")}
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {t("education.groups.loggedSuccessfully", isEn ? "logged successfully" : "تم توثيقها بنجاح")}
                          </span>
                        </div>

                        <div className="bg-primary/10 p-3 rounded-xl space-y-1">
                          <span className="text-primary dark:text-primary font-semibold">
                            {t("education.groups.teacherShareCalculated", isEn ? "Instructor Share Calculated" : "مستحقات المعلم المحسوبة")}
                          </span>
                          <div className="text-xl font-bold text-primary dark:text-primary ">
                            {financialsData.teacherShare} {t("education.common.egp", isEn ? "EGP" : "ج")}
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {isEn
                              ? `Based on (${financialsData.teacherRateType === "PERCENTAGE" ? `${financialsData.teacherRateValue}% share` : `${financialsData.teacherRateValue} EGP/session`})`
                              : `بناءً على (${financialsData.teacherRateType === "PERCENTAGE" ? `${financialsData.teacherRateValue}% نسبة` : `${financialsData.teacherRateValue} ج / حصة`})`}
                          </span>
                        </div>

                        <div className="bg-success/10 p-3 rounded-xl space-y-1">
                          <span className="text-success dark:text-success font-semibold">
                            {t("education.groups.centerProfit", isEn ? "Center Net Profit" : "صافي ربح السنتر")}
                          </span>
                          <div className="text-xl font-bold text-success dark:text-success ">
                            {financialsData.centerProfit} {t("education.common.egp", isEn ? "EGP" : "ج")}
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {t("education.groups.afterTeacherShare", isEn ? "after instructor share deduction" : "بعد خصم أجر المعلم")}
                          </span>
                        </div>
                      </div>

                    </div>
                  ) : (
                    <div className="p-8 text-center text-xs text-muted-foreground">
                      {t("education.groups.calculatingFinancials", isEn ? "Calculating settlement and financials..." : "جاري احتساب التسوية والبيانات المالية...")}
                    </div>
                  )}
                </div>
  );
}
