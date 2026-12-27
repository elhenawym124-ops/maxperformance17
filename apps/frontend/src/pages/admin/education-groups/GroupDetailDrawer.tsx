import React from "react";
import { useTranslation } from "react-i18next";
import { XCircle, Users, UserCheck, DollarSign } from "lucide-react";
import type { EducationGroup, GroupDetails, GroupMember, GroupSessionItem } from "./types";
import { GroupRosterTab } from "./GroupRosterTab";
import { GroupAttendanceTab } from "./GroupAttendanceTab";
import { GroupFinancialsTab } from "./GroupFinancialsTab";

export interface GroupDetailDrawerProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  weekDays: { id: string; label: string }[];
  drawerTab: "members" | "attendance" | "financials";
  setDrawerTab: React.Dispatch<React.SetStateAction<"members" | "attendance" | "financials">>;
  setActiveGroup: React.Dispatch<React.SetStateAction<EducationGroup | null>>;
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
  handleGenerateSessions: (g: EducationGroup) => Promise<void>;
  handleOpenAttendanceModal: () => void;
  handleOpenAttendanceForSession: (session: GroupSessionItem) => void;
  handleDownloadGroupReceipt: (groupId: string) => Promise<void>;
  downloadingReceipt: boolean;
  financialsError: string | null;
  fetchGroupFinancials: (groupId: string) => Promise<void>;
  financialsData: any | null;
}

export function GroupDetailDrawer({
  activeGroup,
  isEn,
  weekDays,
  drawerTab,
  setDrawerTab,
  setActiveGroup,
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
  handleGenerateSessions,
  handleOpenAttendanceModal,
  handleOpenAttendanceForSession,
  handleDownloadGroupReceipt,
  downloadingReceipt,
  financialsError,
  fetchGroupFinancials,
  financialsData,
}: GroupDetailDrawerProps) {
  const { t } = useTranslation();

  return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-end" dir={isEn ? "ltr" : "rtl"}>
          <div className="bg-card border-r border-border h-full w-full max-w-2xl shadow-2xl p-6 overflow-y-auto space-y-6 flex flex-col justify-between font-sans">
            <div className="space-y-5">
              {/* Drawer Top Header */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground font-semibold">
                      {activeGroup.code || "GRP"}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                      {activeGroup.subjectName}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-foreground">{activeGroup.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {t("education.groups.instructor", isEn ? "Instructor" : "المعلم")}: <strong>{activeGroup.teacherName || (isEn ? "Unassigned" : "غير معين")}</strong> • {t("education.groups.schedule", isEn ? "Schedule" : "المواعيد")}:{" "}
                    {Array.isArray(activeGroup.scheduleDays)
                      ? activeGroup.scheduleDays.map((d) => weekDays.find((wd) => wd.id === d)?.label || d).join(" • ")
                      : "…"}{" "}
                    ({activeGroup.startTime} - {activeGroup.endTime})
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveGroup(null)}
                  className="p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Tabs Navigation */}
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab("members")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    drawerTab === "members"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  {t("education.groups.tabMembers", isEn ? "Group Students" : "طلاب الجروب")} ({groupDetails?.members?.length || 0})
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerTab("attendance")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    drawerTab === "attendance"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {t("education.groups.tabAttendance", isEn ? "Sessions & Attendance" : "المحاضرات والحضور")} ({groupDetails?.sessions?.length || 0})
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerTab("financials")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    drawerTab === "financials"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  {t("education.groups.tabFinancials", isEn ? "Settlement Report" : "تقرير الحسابات والتسوية")}
                </button>
              </div>

              {/* Tab 1: Students Roster & Waiting list */}
              {drawerTab === "members" && (
                <GroupRosterTab
                  activeGroup={activeGroup}
                  isEn={isEn}
                  groupDetails={groupDetails}
                  dueMembersCount={dueMembersCount}
                  remindingDue={remindingDue}
                  handleRemindDue={handleRemindDue}
                  collectingAllDue={collectingAllDue}
                  handleCollectAllDue={handleCollectAllDue}
                  setEnrollModalOpen={setEnrollModalOpen}
                  memberSearch={memberSearch}
                  setMemberSearch={setMemberSearch}
                  filteredMembers={filteredMembers}
                  setTransferStudent={setTransferStudent}
                  setTransferModalOpen={setTransferModalOpen}
                  handleCollectMemberFee={handleCollectMemberFee}
                  collectingMemberId={collectingMemberId}
                  handleRemoveMember={handleRemoveMember}
                />
              )}

              {/* Tab 2: Sessions & Bulk Attendance */}
              {drawerTab === "attendance" && (
                <GroupAttendanceTab
                  activeGroup={activeGroup}
                  isEn={isEn}
                  groupDetails={groupDetails}
                  handleGenerateSessions={handleGenerateSessions}
                  handleOpenAttendanceModal={handleOpenAttendanceModal}
                  handleOpenAttendanceForSession={handleOpenAttendanceForSession}
                />
              )}

              {/* Tab 3: Group Financials & Settlement */}
              {drawerTab === "financials" && (
                <GroupFinancialsTab
                  activeGroup={activeGroup}
                  isEn={isEn}
                  handleDownloadGroupReceipt={handleDownloadGroupReceipt}
                  downloadingReceipt={downloadingReceipt}
                  financialsError={financialsError}
                  fetchGroupFinancials={fetchGroupFinancials}
                  financialsData={financialsData}
                />
              )}
            </div>

            {/* Drawer Bottom Close */}
            <div className="pt-4 border-t border-border flex justify-end">
              <button
                type="button"
                onClick={() => setActiveGroup(null)}
                className="px-4 py-2 rounded-xl bg-muted text-foreground text-xs font-semibold hover:bg-muted/80"
              >
                {t("education.common.close", isEn ? "Close Drawer" : "إغلاق النافذة")}
              </button>
            </div>
          </div>
        </div>
  );
}
