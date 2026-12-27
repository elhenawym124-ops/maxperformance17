import React from "react";
import { useTranslation } from "react-i18next";
import { MessageSquare, DollarSign, FileText, UserPlus, Search, ArrowRightLeft, Trash2 } from "lucide-react";
import type { EducationGroup, GroupDetails, GroupMember } from "./types";

export interface GroupRosterTabProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  groupDetails: GroupDetails | null;
  dueMembersCount: number;
  remindingDue: boolean;
  handleRemindDue: () => Promise<void>;
  collectingAllDue: boolean;
  handleCollectAllDue: () => Promise<void>;
  setEnrollModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  memberSearch: string;
  setMemberSearch: React.Dispatch<React.SetStateAction<string>>;
  filteredMembers: GroupMember[];
  setTransferStudent: React.Dispatch<React.SetStateAction<GroupMember | null>>;
  setTransferModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleCollectMemberFee: (member: { id: string; studentId: string; studentName?: string }) => Promise<void>;
  collectingMemberId: string | null;
  handleRemoveMember: (studentId: string, studentName: string) => Promise<void>;
}

export function GroupRosterTab({
  activeGroup,
  isEn,
  groupDetails,
  dueMembersCount,
  remindingDue,
  handleRemindDue,
  collectingAllDue,
  handleCollectAllDue,
  setEnrollModalOpen,
  memberSearch,
  setMemberSearch,
  filteredMembers,
  setTransferStudent,
  setTransferModalOpen,
  handleCollectMemberFee,
  collectingMemberId,
  handleRemoveMember,
}: GroupRosterTabProps) {
  const { t } = useTranslation();

  return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-semibold text-foreground">
                      {t("education.groups.enrolledList", isEn ? "Enrolled Students List" : "قائمة الطلاب المسجلين")} (
                      {groupDetails?.members?.filter((m) => m.status === "ACTIVE").length || 0} {t("education.groups.ofTotal", isEn ? "of" : "من أصل")}{" "}
                      {activeGroup.capacity})
                    </div>
                    <div className="flex items-center gap-2">
                      {activeGroup.feeType === "MONTHLY" && dueMembersCount > 0 && (
                        <button
                          type="button"
                          onClick={handleRemindDue}
                          disabled={remindingDue}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-warning/10 text-warning border border-warning/30 rounded-lg text-xs font-semibold hover:bg-warning/20 transition-all disabled:opacity-50"
                          title={isEn ? "WhatsApp reminder to guardians" : "تذكير أولياء الأمور على واتساب"}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          {remindingDue
                            ? (isEn ? "Sending..." : "جاري الإرسال...")
                            : (isEn ? `Remind due (${dueMembersCount})` : `تذكير المستحقين (${dueMembersCount})`)}
                        </button>
                      )}
                      {activeGroup.feeType === "MONTHLY" && dueMembersCount > 0 && (
                        <button
                          type="button"
                          onClick={handleCollectAllDue}
                          disabled={collectingAllDue}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-success/10 text-success border border-success/30 rounded-lg text-xs font-semibold hover:bg-success/20 transition-all disabled:opacity-50"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          {isEn
                            ? `Collect due (${dueMembersCount})`
                            : `تحصيل المستحق (${dueMembersCount})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => window.print()}
                        aria-label={t("education.groups.printRoster", isEn ? "Print Student Roster" : "طباعة كشف طلاب المجموعة")} title={t("education.groups.printRoster", isEn ? "Print Student Roster" : "طباعة كشف طلاب المجموعة")}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-muted text-foreground border border-border rounded-lg text-xs font-medium hover:bg-muted/80 transition-all"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {t("education.groups.printBtn", isEn ? "Print Roster" : "طباعة الكشف")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEnrollModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-primary/90 transition-all shadow-xs"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        {t("education.groups.enrollNewStudent", isEn ? "Enroll New Student" : "تسجيل طالب جديد")}
                      </button>
                    </div>
                  </div>

                  {groupDetails?.members && groupDetails.members.length > 3 && (
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 text-muted-foreground absolute top-1/2 -translate-y-1/2 ${isEn ? "left-2.5" : "right-2.5"}`} />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder={t("education.groups.searchStudentPrompt", isEn ? "Search student by name, code, or phone..." : "بحث عن طالب بالاسم، الكود، أو رقم الهاتف...")}
                        className={`w-full bg-background border border-input rounded-xl py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${
                          isEn ? "ps-8 pe-3" : "pe-8 ps-3"
                        }`}
                      />
                    </div>
                  )}

                  {groupDetails?.members?.length === 0 ? (
                    <div className="p-8 text-center bg-muted/30 rounded-xl space-y-2">
                      <p className="text-xs text-muted-foreground">
                        {t("education.groups.noEnrolledYet", isEn ? "No students enrolled in this group yet." : "لا يوجد طلاب مسجلين في هذه المجموعة حتى الآن.")}
                      </p>
                      <button
                        type="button"
                        onClick={() => setEnrollModalOpen(true)}
                        className="text-xs text-primary font-semibold hover:underline"
                      >
                        {t("education.groups.clickToEnrollFirst", isEn ? "Click here to enroll the first student" : "اضغط هنا لتسجيل أول طالب")}
                      </button>
                    </div>
                  ) : filteredMembers.length === 0 ? (
                    <div className="p-6 text-center bg-muted/20 rounded-xl text-xs text-muted-foreground">
                      {t("education.groups.noSearchResults", isEn ? `No students found matching "${memberSearch}"` : `لا يوجد طلاب مطابقون لبحثك "${memberSearch}".`)}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredMembers.map((member) => (
                        <div
                          key={member.id}
                          className="bg-muted/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs shadow-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-foreground text-sm">{member.studentName}</span>
                              {member.studentCode && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  {member.studentCode}
                                </span>
                              )}
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                  member.status === "ACTIVE"
                                    ? "bg-success/10 text-success"
                                    : "bg-primary/10 text-primary"
                                }`}
                              >
                                {member.status === "ACTIVE"
                                  ? (isEn ? "Active" : "منتظم")
                                  : (isEn ? "Waiting List" : "قائمة انتظار")}
                              </span>
                            </div>
                            <div className="text-muted-foreground text-[11px] flex items-center gap-3">
                              {member.studentPhone && <span>{t("education.common.phone", isEn ? "Phone" : "هاتف")}: {member.studentPhone}</span>}
                              {member.guardianName && <span>{t("education.common.guardian", isEn ? "Guardian" : "ولي الأمر")}: {member.guardianName}</span>}
                              {member.nextRenewalDate && (
                                <span className="font-mono tabular-nums text-[10px]">
                                  {isEn ? "Renews" : "التجديد"}: {String(member.nextRenewalDate).slice(0, 10)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                                member.paymentStatus === "PAID"
                                  ? "bg-success/10 text-success"
                                  : member.paymentStatus === "PARTIAL"
                                    ? "bg-warning/10 text-warning"
                                    : "bg-destructive/10 text-destructive"
                              }`}
                            >
                              {member.paymentStatus === "PAID"
                                ? (isEn ? "Paid" : "تم السداد")
                                : member.paymentStatus === "PARTIAL"
                                  ? `${isEn ? "Partial" : "جزئي"} ${Number(member.amountPaid || 0).toLocaleString()}`
                                  : (isEn ? "Unpaid" : "غير مسدد")}
                            </span>

                            {activeGroup.feeType === "MONTHLY" && (
                              <button
                                type="button"
                                onClick={() => handleCollectMemberFee(member)}
                                disabled={collectingMemberId === member.id}
                                className="p-1.5 text-muted-foreground hover:text-success hover:bg-success/10 rounded-lg transition-colors disabled:opacity-40"
                                aria-label={isEn ? "Collect monthly fee" : "تحصيل رسوم الشهر"}
                                title={isEn ? "Collect monthly fee" : "تحصيل رسوم الشهر"}
                              >
                                <DollarSign className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setTransferStudent(member);
                                setTransferModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                              aria-label={t("education.groups.transferBtn", isEn ? "Transfer to another group" : "نقل لمجموعة أخرى")} title={t("education.groups.transferBtn", isEn ? "Transfer to another group" : "نقل لمجموعة أخرى")}
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveMember(member.studentId, member.studentName)}
                              className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                              aria-label={t("education.groups.removeBtn", isEn ? "Remove from group" : "إزالة من المجموعة")} title={t("education.groups.removeBtn", isEn ? "Remove from group" : "إزالة من المجموعة")}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
  );
}
