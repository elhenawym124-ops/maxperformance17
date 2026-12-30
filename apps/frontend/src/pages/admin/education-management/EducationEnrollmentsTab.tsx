import React from "react";
import { EnrollmentModal } from "./EnrollmentModal";
import type { EducationEnrollmentsTabProps } from "./enrollments/types";
import { useEnrollmentsTab } from "./enrollments/useEnrollmentsTab";
import { EnrollmentsHeader, EnrollmentsToolbar } from "./enrollments/EnrollmentsToolbar";
import { EnrollmentsMobileCards } from "./enrollments/EnrollmentsMobileCards";
import { EnrollmentsTable } from "./enrollments/EnrollmentsTable";
import { RenewEnrollmentModal } from "./enrollments/RenewEnrollmentModal";
import { EnrollmentInstallmentsModal } from "./enrollments/EnrollmentInstallmentsModal";

export type { EducationEnrollmentsTabProps } from "./enrollments/types";

export const EducationEnrollmentsTab: React.FC<EducationEnrollmentsTabProps> = ({
  enrollments,
  students,
  packages,
  teachers,
  groups = [],
  subjects,
  enableSubjects = false,
  enrollmentModal,
  setEnrollmentModal,
  handleSaveEnrollment,
  handleDeleteEnrollment,
  handleSaveStudent,
  onRefresh,
}) => {
  const {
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
  } = useEnrollmentsTab({ enrollments, onRefresh });

  return (
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
      <EnrollmentsHeader enrollmentsCount={enrollments.length} onAddEnrollment={() => setEnrollmentModal({})} />
      <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <EnrollmentsToolbar
        renewalSummary={renewalSummary}
        activationFilter={activationFilter}
        setActivationFilter={setActivationFilter}
        enrollmentsCount={enrollments.length}
        activeCount={activeCount}
        inactiveCount={inactiveCount}
      />

      <EnrollmentsMobileCards
        visibleEnrollments={visibleEnrollments}
        emptyMessage={emptyMessage}
        enableSubjects={enableSubjects}
        onOpenRenew={openRenew}
        onEdit={setEnrollmentModal}
        onOpenInstallments={setSelectedEnrollmentForInstallments}
        onSaveEnrollment={handleSaveEnrollment}
        onDeleteEnrollment={handleDeleteEnrollment}
      />

      <EnrollmentsTable
        visibleEnrollments={visibleEnrollments}
        emptyMessage={emptyMessage}
        enableSubjects={enableSubjects}
        onOpenRenew={openRenew}
        onEdit={setEnrollmentModal}
        onOpenInstallments={setSelectedEnrollmentForInstallments}
        onSaveEnrollment={handleSaveEnrollment}
        onDeleteEnrollment={handleDeleteEnrollment}
      />
      </section>

      {renewTarget && (
        <RenewEnrollmentModal
          renewTarget={renewTarget}
          renewMonths={renewMonths}
          setRenewMonths={setRenewMonths}
          renewAmount={renewAmount}
          setRenewAmount={setRenewAmount}
          renewMethod={renewMethod}
          setRenewMethod={setRenewMethod}
          renewSaving={renewSaving}
          renewPreviewDate={renewPreviewDate}
          onClose={() => setRenewTarget(null)}
          onConfirm={handleRenewEnrollment}
        />
      )}

      {enrollmentModal !== undefined && (
        <EnrollmentModal
          enrollment={enrollmentModal}
          students={students}
          packages={packages}
          teachers={teachers}
          groups={groups}
          subjects={subjects}
          enableSubjects={enableSubjects}
          onClose={() => setEnrollmentModal(undefined)}
          onSave={handleSaveEnrollment}
          onAddNewStudent={handleSaveStudent}
        />
      )}

      {selectedEnrollmentForInstallments && (
        <EnrollmentInstallmentsModal
          enrollment={selectedEnrollmentForInstallments}
          payingInstallment={payingInstallment}
          onClose={() => setSelectedEnrollmentForInstallments(null)}
          onPayInstallment={handlePayInstallment}
        />
      )}
    </div>
  );
};
