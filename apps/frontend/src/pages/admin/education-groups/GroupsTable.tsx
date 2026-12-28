import { useTranslation } from "react-i18next";
import { Calendar, Trash2, Edit } from "lucide-react";
import type { EducationGroup } from "./types";

export interface GroupsTableProps {
  filteredGroups: EducationGroup[];
  isEn: boolean;
  enableSubjects: boolean;
  weekDays: { id: string; label: string }[];
  handleOpenGroupDetails: (group: EducationGroup, tab?: "members" | "attendance" | "financials") => void;
  handleGenerateSessions: (g: EducationGroup) => Promise<void>;
  handleStartEditGroup: (g: EducationGroup) => void;
  handleDeleteGroup: (id: string, name: string) => Promise<void>;
}

export function GroupsTable({
  filteredGroups,
  isEn,
  enableSubjects,
  weekDays,
  handleOpenGroupDetails,
  handleGenerateSessions,
  handleStartEditGroup,
  handleDeleteGroup,
}: GroupsTableProps) {
  const { t } = useTranslation();

  return (
    <>
        /* Table View */
        <div className="bg-card border border-border/80 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-xs ${isEn ? "text-left" : "text-right"}`}>
              <thead className="bg-muted/70 text-muted-foreground font-semibold border-b border-border">
                <tr>
                  <th className="py-3 px-4">{t("education.groups.colGroup", isEn ? "Code / Group Name" : "كود / اسم المجموعة")}</th>
                  {enableSubjects && <th className="py-3 px-4">{t("education.groups.colSubject", isEn ? "Subject" : "المادة")}</th>}
                  <th className="py-3 px-4">{t("education.groups.colTeacher", isEn ? "Instructor" : "المدرس")}</th>
                  <th className="py-3 px-4">{t("education.groups.colSchedule", isEn ? "Schedule" : "المواعيد الثابتة")}</th>
                  <th className="py-3 px-4">{t("education.groups.colOccupancy", isEn ? "Occupancy" : "الإشغال")}</th>
                  <th className="py-3 px-4">{t("education.groups.colStatus", isEn ? "Status" : "الحالة")}</th>
                  <th className="py-3 px-4 text-center">{t("education.groups.colActions", isEn ? "Actions" : "الإجراءات")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredGroups.map((g) => (
                  <tr key={g.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-foreground">{g.name}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">{g.code || "…"}</div>
                    </td>
                    {enableSubjects && <td className="py-3 px-4 font-medium text-foreground">{g.subjectName || "…"}</td>}
                    <td className="py-3 px-4 text-muted-foreground">{g.teacherName || (isEn ? "Unassigned" : "غير معين")}</td>
                    <td className="py-3 px-4">
                      {g.scheduleSlots && g.scheduleSlots.length > 0 ? (
                        <div className="space-y-0.5">
                          {g.scheduleSlots.map((slot, idx) => (
                            <div key={idx} className="flex items-center gap-1.5 text-[11px]">
                              <span className="font-semibold text-foreground">
                                {weekDays.find((wd) => wd.id === slot.dayOfWeek)?.label || slot.dayOfWeek}:
                              </span>
                              <span className="font-mono text-muted-foreground font-medium" dir="ltr">
                                {slot.startTime} - {slot.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <>
                          <div className="text-foreground">
                            {Array.isArray(g.scheduleDays)
                              ? g.scheduleDays.map((d) => weekDays.find((wd) => wd.id === d)?.label || d).join(" • ")
                              : "…"}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono" dir="ltr">
                            {g.startTime} - {g.endTime}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-foreground">
                        {g.activeMembers || 0} / {g.capacity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          g.status === "OPEN"
                            ? "bg-success/10 text-success"
                            : g.status === "FULL"
                            ? "bg-warning/10 text-warning"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        {g.status === "OPEN"
                          ? (isEn ? "Open" : "مفتوح")
                          : g.status === "FULL"
                          ? (isEn ? "Full" : "مكتمل")
                          : t(`education.statuses.${g.status}`, g.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenGroupDetails(g, "members")}
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-medium hover:bg-primary/20 transition-colors"
                        >
                          {t("education.groups.manageGroup", isEn ? "Manage Group" : "إدارة المجموعة")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGenerateSessions(g)}
                          className="p-1.5 text-muted-foreground hover:text-primary rounded-lg"
                          aria-label={isEn ? "Generate Sessions" : "إنشاء الحصص"}
                          title={isEn ? "Generate Sessions" : "إنشاء الحصص المجدولة للمجموعة"}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditGroup(g)}
                          className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(g.id, g.name)}
                          className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
    </>
  );
}
