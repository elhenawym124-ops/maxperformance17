import React from "react";
import { useTranslation } from "react-i18next";
import { XCircle } from "lucide-react";
import type { EducationGroup, GroupDetails } from "./types";

export interface BulkAttendanceModalProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  setAttendanceModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleSaveAttendance: (e: React.FormEvent) => Promise<void>;
  sessionDate: string | undefined;
  setSessionDate: React.Dispatch<React.SetStateAction<string | undefined>>;
  sessionTopic: string;
  setSessionTopic: React.Dispatch<React.SetStateAction<string>>;
  sessionHomework: string;
  setSessionHomework: React.Dispatch<React.SetStateAction<string>>;
  attendanceRecords: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>;
  setAttendanceRecords: React.Dispatch<React.SetStateAction<Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>>>;
  groupDetails: GroupDetails | null;
  notifyWhatsApp: boolean;
  setNotifyWhatsApp: React.Dispatch<React.SetStateAction<boolean>>;
}

export function BulkAttendanceModal({
  activeGroup,
  isEn,
  setAttendanceModalOpen,
  handleSaveAttendance,
  sessionDate,
  setSessionDate,
  sessionTopic,
  setSessionTopic,
  sessionHomework,
  setSessionHomework,
  attendanceRecords,
  setAttendanceRecords,
  groupDetails,
  notifyWhatsApp,
  setNotifyWhatsApp,
}: BulkAttendanceModalProps) {
  const { t } = useTranslation();

  return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir={isEn ? "ltr" : "rtl"}>
          <div className="bg-card border border-border rounded-xl shadow-2xl p-6 w-full max-w-2xl mx-auto space-y-4 max-h-[90vh] overflow-y-auto font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  {t("education.groups.bulkAttendanceModalTitle", isEn ? "Log Session & Bulk Attendance" : "تسجيل محاضرة وحضور جماعي")} ({activeGroup.name})
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  {t("education.groups.instructor", isEn ? "Instructor" : "المعلم")}: {activeGroup.teacherName || (isEn ? "Unassigned" : "غير معين")} • {t("education.common.date", isEn ? "Date" : "التاريخ")}: {sessionDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAttendanceModalOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendance} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.sessionDateField", isEn ? "Session Date *" : "تاريخ المحاضرة *")}
                  </label>
                  <input
                    type="date"
                    required
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.sessionTopicField", isEn ? "Lesson Topic (Topic)" : "موضوع الدرس المشروح (Topic)")}
                  </label>
                  <input
                    type="text"
                    value={sessionTopic}
                    onChange={(e) => setSessionTopic(e.target.value)}
                    placeholder={t("education.groups.topicPlaceholder", isEn ? "e.g. Unit 1 Review & Exercises" : "مثال: مراجعة الوحدة الأولى وحل التمارين")}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.sessionHomeworkField", isEn ? "Homework (Homework)" : "الواجب المنزلي (Homework)")}
                  </label>
                  <input
                    type="text"
                    value={sessionHomework}
                    onChange={(e) => setSessionHomework(e.target.value)}
                    placeholder={t("education.groups.homeworkPlaceholder", isEn ? "e.g. Solve pages 24-25 in Workbook" : "مثال: حل صفحة 24 و25 في كتاب التدريبات")}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Bulk Attendance Checklist */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground">
                      {t("education.groups.rosterChecklist", isEn ? "Attendance Roster:" : "كشف حضور الطلاب:")}
                    </span>
                    <span className="text-[11px] font-semibold text-success bg-success/10 px-2 py-0.5 rounded-full">
                      {t("education.groups.present", isEn ? "Present" : "حاضر")}: {Object.values(attendanceRecords).filter((r) => r.status === "PRESENT").length}
                    </span>
                    <span className="text-[11px] font-semibold text-destructive bg-destructive/10 px-2 py-0.5 rounded-full">
                      {t("education.groups.absent", isEn ? "Absent" : "غائب")}: {Object.values(attendanceRecords).filter((r) => r.status === "ABSENT").length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const updated: any = {};
                        Object.keys(attendanceRecords).forEach((id) => {
                          updated[id] = { status: "PRESENT", notes: "" };
                        });
                        setAttendanceRecords(updated);
                      }}
                      className="px-2.5 py-1 bg-success/10 text-success rounded-lg text-[11px] font-semibold hover:bg-success/20"
                    >
                      {t("education.groups.markAllPresent", isEn ? "Mark All Present" : "تحضير الكل")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const updated: any = {};
                        Object.keys(attendanceRecords).forEach((id) => {
                          updated[id] = { status: "ABSENT", notes: "" };
                        });
                        setAttendanceRecords(updated);
                      }}
                      className="px-2.5 py-1 bg-destructive/10 text-destructive rounded-lg text-[11px] font-semibold hover:bg-destructive/20"
                    >
                      {t("education.groups.markAllAbsent", isEn ? "Mark All Absent" : "تغييب الكل")}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto p-1">
                  {groupDetails?.members
                    ?.filter((m) => m.status === "ACTIVE")
                    .map((member) => {
                      const record = attendanceRecords[member.studentId] || { status: "PRESENT", notes: "" };
                      return (
                        <div
                          key={member.studentId}
                          className="flex items-center justify-between gap-3 p-2 bg-muted/40 rounded-xl"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{member.studentName}</span>
                            {member.studentCode && (
                              <span className="text-[10px] font-mono text-muted-foreground">({member.studentCode})</span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setAttendanceRecords({
                                  ...attendanceRecords,
                                  [member.studentId]: { ...record, status: "PRESENT" },
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                record.status === "PRESENT"
                                  ? "bg-success text-white shadow-xs"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {t("education.groups.present", isEn ? "Present" : "حاضر")}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setAttendanceRecords({
                                  ...attendanceRecords,
                                  [member.studentId]: { ...record, status: "ABSENT" },
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                record.status === "ABSENT"
                                  ? "bg-destructive text-white shadow-xs"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {t("education.groups.absent", isEn ? "Absent" : "غائب")}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setAttendanceRecords({
                                  ...attendanceRecords,
                                  [member.studentId]: { ...record, status: "EXCUSED" },
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                record.status === "EXCUSED"
                                  ? "bg-warning text-white shadow-xs"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {t("education.groups.excused", isEn ? "Excused" : "معتذر")}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* WhatsApp Notification toggle */}
              <div className="flex items-center gap-2 p-3 bg-success/10 border border-success/20 rounded-xl">
                <input
                  type="checkbox"
                  id="whatsappToggle"
                  checked={notifyWhatsApp}
                  onChange={(e) => setNotifyWhatsApp(e.target.checked)}
                  className="rounded text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                />
                <label htmlFor="whatsappToggle" className="cursor-pointer font-medium text-success dark:text-success">
                  {t(
                    "education.groups.whatsappNotifyDesc",
                    isEn
                      ? "Automatically send instant WhatsApp absence notification to guardians of absent students"
                      : "إرسال إشعار غياب فوري عبر واتساب لأولياء أمور الطلاب الغائبين تلقائياً"
                  )}
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setAttendanceModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  {t("education.common.cancel", isEn ? "Cancel" : "إلغاء")}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-success shadow-md shadow-primary/20"
                >
                  {t("education.groups.saveAttendanceBtn", isEn ? "Save Session & Attendance" : "حفظ المحاضرة والحضور")}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
