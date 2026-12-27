import { useTranslation } from "react-i18next";
import { Calendar, UserCheck } from "lucide-react";
import type { EducationGroup, GroupDetails, GroupSessionItem } from "./types";

export interface GroupAttendanceTabProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  groupDetails: GroupDetails | null;
  handleGenerateSessions: (g: EducationGroup) => Promise<void>;
  handleOpenAttendanceModal: () => void;
  handleOpenAttendanceForSession: (session: GroupSessionItem) => void;
}

export function GroupAttendanceTab({
  activeGroup,
  isEn,
  groupDetails,
  handleGenerateSessions,
  handleOpenAttendanceModal,
  handleOpenAttendanceForSession,
}: GroupAttendanceTabProps) {
  const { t } = useTranslation();

  return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-foreground">
                      {t("education.groups.attendanceLogsTitle", isEn ? "Session Logs & Group Attendance" : "سجلات المحاضرات والحضور الجماعي")}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => activeGroup && handleGenerateSessions(activeGroup)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted hover:bg-muted/80 text-foreground rounded-lg text-xs font-semibold transition-all shadow-xs border border-border"
                      >
                        <Calendar className="w-3.5 h-3.5 text-primary" />
                        {isEn ? "Generate Sessions" : "توليد الحصص"}
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenAttendanceModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-success transition-all shadow-xs"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {t("education.groups.logNewSessionBtn", isEn ? "Log New Session & Attendance" : "تسجيل محاضرة وحضور جديد")}
                      </button>
                    </div>
                  </div>

                  {groupDetails?.sessions?.length === 0 ? (
                    <div className="p-8 text-center bg-muted/30 rounded-xl space-y-2">
                      <p className="text-xs text-muted-foreground">
                        {t("education.groups.noSessionsYet", isEn ? "No sessions or attendance recorded for this group yet." : "لم يتم تسجيل أي محاضرات أو حضور للجروب حتى الآن.")}
                      </p>
                      <div className="flex items-center justify-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => activeGroup && handleGenerateSessions(activeGroup)}
                          className="text-xs text-primary font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <Calendar className="w-3 h-3" />
                          {isEn ? "Generate schedule sessions" : "توليد جدول الحصص تلقائياً"}
                        </button>
                        <span>•</span>
                        <button
                          type="button"
                          onClick={handleOpenAttendanceModal}
                          className="text-xs text-success font-semibold hover:underline"
                        >
                          {t("education.groups.clickToLogFirstSession", isEn ? "Click here to log the first session" : "اضغط هنا لتسجيل أول محاضرة")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {groupDetails?.sessions?.map((session) => {
                        const isScheduled = session.status === "SCHEDULED";
                        return (
                          <div
                            key={session.id}
                            className={`rounded-xl p-3 space-y-2 text-xs shadow-xs border ${
                              isScheduled
                                ? "bg-primary/5 border-primary/20"
                                : "bg-muted/40 border-border/60"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-foreground">
                                  {session.topic || (isEn ? "Regular Group Session" : "محاضرة دورية للمجموعة")}
                                </span>
                                {isScheduled ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20">
                                    {isEn ? "Scheduled" : "مجدولة"}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-success/10 text-success border border-success/20">
                                    {isEn ? "Completed" : "مكتملة"}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                {(() => {
                                  const d = new Date(session.sessionDate);
                                  return isNaN(d.getTime()) ? (session.sessionDate || "…") : d.toLocaleDateString(isEn ? "en-US" : "ar-EG");
                                })()}
                              </span>
                            </div>

                            {session.homework && (
                              <div className="text-[11px] text-muted-foreground bg-muted/50 p-2 rounded-lg">
                                <strong>{t("education.groups.homeworkLabel", isEn ? "Homework:" : "الواجب:")}</strong> {session.homework}
                              </div>
                            )}

                            {isScheduled ? (
                              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/60">
                                <span className="text-muted-foreground">
                                  {session.notes || (isEn ? "Upcoming scheduled lecture" : "موعد محاضرة قادمة")}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAttendanceForSession(session)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:bg-primary/90 transition-all shadow-xs"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>{isEn ? "Log Attendance" : "تسجيل الحضور الآن"}</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/60">
                                <span className="text-success font-semibold">
                                  {t("education.groups.present", isEn ? "Present" : "حضور")}: {session.presentCount}
                                </span>
                                <span className="text-destructive font-semibold">
                                  {t("education.groups.absent", isEn ? "Absent" : "غياب")}: {session.absentCount}
                                </span>
                                <span className="text-muted-foreground">
                                  {t("education.groups.totalEnrolledLabel", isEn ? "Total Enrolled" : "إجمالي المقيدين")}: {session.totalCount}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
  );
}
