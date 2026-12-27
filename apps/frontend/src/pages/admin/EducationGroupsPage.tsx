import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Users, Plus } from "lucide-react";
import { getWeekDays, WEEK_DAYS } from "./education-groups/helpers";
import { useEducationGroups } from "./education-groups/useEducationGroups";
import { GroupsToolbar } from "./education-groups/GroupsToolbar";
import { GroupsCollectionBoard } from "./education-groups/GroupsCollectionBoard";
import { GroupCard } from "./education-groups/GroupCard";
import { GroupsTable } from "./education-groups/GroupsTable";
import { GroupDetailDrawer } from "./education-groups/GroupDetailDrawer";
import { GroupModal } from "./education-groups/GroupModal";
import { GroupEnrollModal } from "./education-groups/GroupEnrollModal";
import { GroupTransferModal } from "./education-groups/GroupTransferModal";
import { BulkAttendanceModal } from "./education-groups/BulkAttendanceModal";

export type {
  GroupScheduleSlot,
  BranchClassroom,
  BranchWithClassrooms,
  EducationGroup,
  GroupMember,
  GroupSessionItem,
} from "./education-groups/types";
export { getWeekDays, WEEK_DAYS };

export default function EducationGroupsPage({
  embedded = false,
  enableSubjects: propEnableSubjects,
}: {
  embedded?: boolean;
  enableSubjects?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const weekDays = useMemo(() => getWeekDays(isEn), [isEn]);
  const page = useEducationGroups({ isEn, propEnableSubjects });

  return (
    <div
      className={embedded ? "font-sans" : "w-full h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden font-sans"}
      dir={isEn ? "ltr" : "rtl"}
    >
    <div className="w-full max-w-[1600px] mx-auto p-3.5 sm:p-5 lg:p-6 pb-24 sm:pb-12 space-y-4 sm:space-y-5">
      <GroupsToolbar
        embedded={embedded}
        isEn={isEn}
        stats={page.stats}
        showCollectionBoard={page.showCollectionBoard}
        setShowCollectionBoard={page.setShowCollectionBoard}
        fetchData={page.fetchData}
        loading={page.loading}
        handleStartNewGroup={page.handleStartNewGroup}
        enableSubjects={page.enableSubjects}
        search={page.search}
        setSearch={page.setSearch}
        subjects={page.subjects}
        selectedSubject={page.selectedSubject}
        setSelectedSubject={page.setSelectedSubject}
        teachers={page.teachers}
        selectedTeacher={page.selectedTeacher}
        setSelectedTeacher={page.setSelectedTeacher}
        selectedStatus={page.selectedStatus}
        setSelectedStatus={page.setSelectedStatus}
        viewMode={page.viewMode}
        setViewMode={page.setViewMode}
      />

      <GroupsCollectionBoard
        isEn={isEn}
        showCollectionBoard={page.showCollectionBoard}
        collectionBoard={page.collectionBoard}
        boardLoading={page.boardLoading}
      />

      {/* Main Content */}
      {page.loading ? (
        <div className="flex flex-col items-center justify-center min-h-[300px] gap-3 text-muted-foreground">
          <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-xs">{t("education.groups.loadingGroups", isEn ? "Loading study groups..." : "جاري تحميل المجموعات الدراسية...")}</span>
        </div>
      ) : page.filteredGroups.length === 0 ? (
        <div className="bg-card border border-border/80 rounded-xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">
              {t("education.groups.noGroups", isEn ? "No matching study groups found" : "لا توجد مجموعات دراسية مطابقة")}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {t("education.groups.noGroupsDesc", isEn ? "No groups found matching your search, or you haven't created any study groups yet." : "لم يتم العثور على مجموعات أو أنك لم تقم بإنشاء أي مجموعة دراسية بعد.")}
            </p>
          </div>
          <button
            type="button"
            onClick={page.handleStartNewGroup}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary/90"
          >
            <Plus className="w-4 h-4" />
            {t("education.groups.createFirstGroup", isEn ? "Create First Study Group" : "إنشاء أول مجموعة دراسية")}
          </button>
        </div>
      ) : page.viewMode === "grid" ? (
        /* Grid Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {page.filteredGroups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              isEn={isEn}
              weekDays={weekDays}
              enableSubjects={page.enableSubjects}
              handleGenerateSessions={page.handleGenerateSessions}
              handleStartEditGroup={page.handleStartEditGroup}
              handleDeleteGroup={page.handleDeleteGroup}
              handleOpenGroupDetails={page.handleOpenGroupDetails}
            />
          ))}
        </div>
      ) : (
        <GroupsTable
          filteredGroups={page.filteredGroups}
          isEn={isEn}
          enableSubjects={page.enableSubjects}
          weekDays={weekDays}
          handleOpenGroupDetails={page.handleOpenGroupDetails}
          handleGenerateSessions={page.handleGenerateSessions}
          handleStartEditGroup={page.handleStartEditGroup}
          handleDeleteGroup={page.handleDeleteGroup}
        />
      )}

      {page.activeGroup && (
        <GroupDetailDrawer
          activeGroup={page.activeGroup}
          isEn={isEn}
          weekDays={weekDays}
          drawerTab={page.drawerTab}
          setDrawerTab={page.setDrawerTab}
          setActiveGroup={page.setActiveGroup}
          groupDetails={page.groupDetails}
          dueMembersCount={page.dueMembersCount}
          remindingDue={page.remindingDue}
          handleRemindDue={page.handleRemindDue}
          collectingAllDue={page.collectingAllDue}
          handleCollectAllDue={page.handleCollectAllDue}
          setEnrollModalOpen={page.setEnrollModalOpen}
          memberSearch={page.memberSearch}
          setMemberSearch={page.setMemberSearch}
          filteredMembers={page.filteredMembers}
          setTransferStudent={page.setTransferStudent}
          setTransferModalOpen={page.setTransferModalOpen}
          handleCollectMemberFee={page.handleCollectMemberFee}
          collectingMemberId={page.collectingMemberId}
          handleRemoveMember={page.handleRemoveMember}
          handleGenerateSessions={page.handleGenerateSessions}
          handleOpenAttendanceModal={page.handleOpenAttendanceModal}
          handleOpenAttendanceForSession={page.handleOpenAttendanceForSession}
          handleDownloadGroupReceipt={page.handleDownloadGroupReceipt}
          downloadingReceipt={page.downloadingReceipt}
          financialsError={page.financialsError}
          fetchGroupFinancials={page.fetchGroupFinancials}
          financialsData={page.financialsData}
        />
      )}

      {page.groupModalOpen && page.editingGroup && (
        <GroupModal
          editingGroup={page.editingGroup}
          setEditingGroup={page.setEditingGroup}
          setGroupModalOpen={page.setGroupModalOpen}
          enableSubjects={page.enableSubjects}
          subjects={page.subjects}
          teachers={page.teachers}
          branches={page.branches}
          handleSaveGroup={page.handleSaveGroup}
          handlePickAvailabilitySlot={page.handlePickAvailabilitySlot}
          weekDays={weekDays}
          isEn={isEn}
        />
      )}

      {page.enrollModalOpen && page.activeGroup && (
        <GroupEnrollModal
          activeGroup={page.activeGroup}
          isEn={isEn}
          setEnrollModalOpen={page.setEnrollModalOpen}
          handleEnrollStudent={page.handleEnrollStudent}
          enrollStudentFilter={page.enrollStudentFilter}
          setEnrollStudentFilter={page.setEnrollStudentFilter}
          enrollStudentId={page.enrollStudentId}
          setEnrollStudentId={page.setEnrollStudentId}
          eligibleStudents={page.eligibleStudents}
          enrollPaymentStatus={page.enrollPaymentStatus}
          setEnrollPaymentStatus={page.setEnrollPaymentStatus}
          enrollAmountPaid={page.enrollAmountPaid}
          setEnrollAmountPaid={page.setEnrollAmountPaid}
        />
      )}

      {page.transferModalOpen && page.transferStudent && page.activeGroup && (
        <GroupTransferModal
          activeGroup={page.activeGroup}
          transferStudent={page.transferStudent}
          isEn={isEn}
          setTransferModalOpen={page.setTransferModalOpen}
          handleTransferMember={page.handleTransferMember}
          targetGroupId={page.targetGroupId}
          setTargetGroupId={page.setTargetGroupId}
          groups={page.groups}
        />
      )}

      {page.attendanceModalOpen && page.activeGroup && (
        <BulkAttendanceModal
          activeGroup={page.activeGroup}
          isEn={isEn}
          setAttendanceModalOpen={page.setAttendanceModalOpen}
          handleSaveAttendance={page.handleSaveAttendance}
          sessionDate={page.sessionDate}
          setSessionDate={page.setSessionDate}
          sessionTopic={page.sessionTopic}
          setSessionTopic={page.setSessionTopic}
          sessionHomework={page.sessionHomework}
          setSessionHomework={page.setSessionHomework}
          attendanceRecords={page.attendanceRecords}
          setAttendanceRecords={page.setAttendanceRecords}
          groupDetails={page.groupDetails}
          notifyWhatsApp={page.notifyWhatsApp}
          setNotifyWhatsApp={page.setNotifyWhatsApp}
        />
      )}
      </div>
    </div>
  );
}
