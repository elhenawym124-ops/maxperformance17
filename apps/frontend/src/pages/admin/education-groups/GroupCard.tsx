import { useTranslation } from "react-i18next";
import {
  Calendar,
  Trash2,
  Edit,
  BookOpen,
  GraduationCap,
  Clock,
  MapPin,
  Users,
  UserCheck,
  DollarSign,
} from "lucide-react";
import type { EducationGroup } from "./types";

export interface GroupCardProps {
  group: EducationGroup;
  isEn: boolean;
  weekDays: { id: string; label: string }[];
  enableSubjects: boolean;
  handleGenerateSessions: (g: EducationGroup) => Promise<void>;
  handleStartEditGroup: (g: EducationGroup) => void;
  handleDeleteGroup: (id: string, name: string) => Promise<void>;
  handleOpenGroupDetails: (group: EducationGroup, tab?: "members" | "attendance" | "financials") => void;
}

export function GroupCard({
  group,
  isEn,
  weekDays,
  enableSubjects,
  handleGenerateSessions,
  handleStartEditGroup,
  handleDeleteGroup,
  handleOpenGroupDetails,
}: GroupCardProps) {
  const { t } = useTranslation();
            const fillPercentage = group.capacity > 0 ? Math.round(((group.activeMembers || 0) / group.capacity) * 100) : 0;
            const isFull = fillPercentage >= 100;

  return (
              <div
                key={group.id}
                className="bg-card border border-border/80 hover:border-primary/40 rounded-xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 relative group"
              >
                {/* Header */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-muted text-muted-foreground font-semibold">
                          {group.code || "GRP"}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            group.status === "OPEN"
                              ? "bg-success/10 text-success border border-success/20"
                              : group.status === "FULL"
                              ? "bg-warning/10 text-warning border border-warning/20"
                              : "bg-primary/10 text-primary border border-primary/20"
                          }`}
                        >
                          {group.status === "OPEN"
                            ? t("education.groups.statusOpen", isEn ? "Open" : "مفتوح للتسجيل")
                            : group.status === "FULL"
                            ? t("education.groups.statusFull", isEn ? "Full" : "مكتمل")
                            : t(`education.statuses.${group.status}`, group.status)}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-foreground leading-snug">{group.name}</h3>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleGenerateSessions(group)}
                        className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                        aria-label={isEn ? "Generate Sessions" : "إنشاء الحصص"}
                        title={isEn ? "Generate Sessions" : "إنشاء الحصص المجدولة للمجموعة"}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditGroup(group)}
                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg transition-colors"
                        aria-label={t("education.common.edit", isEn ? "Edit Group" : "تعديل المجموعة")} title={t("education.common.edit", isEn ? "Edit Group" : "تعديل المجموعة")}
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGroup(group.id, group.name)}
                        className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        aria-label={t("education.common.delete", isEn ? "Delete Group" : "حذف المجموعة")} title={t("education.common.delete", isEn ? "Delete Group" : "حذف المجموعة")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Subject & Teacher Info */}
                  <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                    {enableSubjects && (
                      <span className="inline-flex items-center gap-1 bg-primary/5 text-primary px-2 py-0.5 rounded-md font-medium">
                        <BookOpen className="w-3 h-3" />
                        {group.subjectName || (isEn ? "Subject" : "مادة")}
                      </span>
                    )}
                    {group.teacherName && (
                      <span className="inline-flex items-center gap-1 bg-muted px-2 py-0.5 rounded-md text-foreground font-medium">
                        <GraduationCap className="w-3 h-3 text-muted-foreground" />
                        {group.teacherName}
                      </span>
                    )}
                    {group.level && (
                      <span className="text-[11px] text-muted-foreground">({group.level})</span>
                    )}
                  </div>
                </div>

                {/* Schedule & Days */}
                <div className="bg-muted/40 rounded-xl p-3 space-y-2 text-xs">
                  {group.scheduleSlots && group.scheduleSlots.length > 0 ? (
                    <div className="space-y-1.5">
                      <span className="text-[10px] text-muted-foreground font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3 text-primary" />
                        {isEn ? "Schedule Timings:" : "مواعيد وتوقيتات الحصص:"}
                      </span>
                      {group.scheduleSlots.map((slot, sIdx) => (
                        <div key={sIdx} className="flex items-center justify-between text-[11px] border-b border-border/40 pb-1 last:border-0 last:pb-0">
                          <span className="font-semibold text-foreground flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-primary/70" />
                            {weekDays.find((wd) => wd.id === slot.dayOfWeek)?.label || slot.dayOfWeek}
                          </span>
                          <span className="font-mono text-foreground font-semibold" dir="ltr">
                            <span dir="ltr">{slot.startTime} - {slot.endTime}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Calendar className="w-3.5 h-3.5 text-primary" />
                          {t("education.groups.daysLabel", isEn ? "Days:" : "الأيام:")}
                        </span>
                        <span className="font-semibold text-foreground">
                          {Array.isArray(group.scheduleDays) && group.scheduleDays.length > 0
                            ? group.scheduleDays
                                .map((d) => weekDays.find((wd) => wd.id === d)?.label || d)
                                .join(" • ")
                            : (isEn ? "Not set" : "لم يتم تحديد الأيام")}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Clock className="w-3.5 h-3.5 text-primary" />
                          {t("education.groups.timeLabel", isEn ? "Time:" : "الموعد:")}
                        </span>
                        <span className="font-mono text-foreground font-semibold" dir="ltr">
                          <span dir="ltr">{group.startTime || "17:00"} - {group.endTime || "18:30"}</span>
                        </span>
                      </div>
                    </>
                  )}

                  {group.room && (
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        {t("education.groups.roomLabel", isEn ? "Room / Link:" : "المكان / القاعة:")}
                      </span>
                      <span className="text-foreground">{group.room}</span>
                    </div>
                  )}
                </div>

                {/* Capacity & Pricing */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {t("education.groups.enrolledCountLabel", isEn ? "Enrolled students:" : "الطلاب المسجلين:")}{" "}
                      <strong className="text-foreground">
                        {group.activeMembers || 0} / {group.capacity}
                      </strong>
                    </span>
                    <span className="font-bold text-primary font-mono">{fillPercentage}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isFull ? "bg-warning" : "bg-primary"
                      }`}
                      style={{ width: `${Math.min(fillPercentage, 100)}%` }}
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/80">
                  <button
                    type="button"
                    onClick={() => handleOpenGroupDetails(group, "members")}
                    className="flex flex-col items-center justify-center p-2 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-semibold gap-1 transition-colors"
                  >
                    <Users className="w-4 h-4 text-primary" />
                    <span>{t("education.groups.studentsBtn", isEn ? "Students" : "الطلاب")} ({group.activeMembers || 0})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenGroupDetails(group, "attendance")}
                    className="flex flex-col items-center justify-center p-2 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-semibold gap-1 transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-success" />
                    <span>{t("education.groups.attendanceBtn", isEn ? "Attendance" : "تسجيل الحضور")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenGroupDetails(group, "financials")}
                    className="flex flex-col items-center justify-center p-2 rounded-xl bg-muted/60 hover:bg-muted text-foreground text-xs font-semibold gap-1 transition-colors"
                  >
                    <DollarSign className="w-4 h-4 text-warning" />
                    <span>{t("education.groups.financialsBtn", isEn ? "Financials" : "الحسابات")}</span>
                  </button>
                </div>
              </div>
  );
}
