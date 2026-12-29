import React from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Clock, Download, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuthSimple";
import { PolarisAttendanceView } from "./PolarisAttendanceView";
import {
  useAttendanceController,
  formatAttendanceDate,
  AttendanceStatsCards,
  AttendanceAutoCloseBanner,
  AttendanceFilters,
  AttendanceTable,
  ManualAttendanceDialog,
  AutoCloseReviewDialog,
  AttendanceDeleteDialog,
  AttendanceNotesDialog,
  AttendanceMapDialog,
  AttendanceExceptionRequestsSection,
  AttendanceMissingPunchesSection,
  MonthlyClosingDialog,
} from "./attendance/index";

const AttendanceBoard: React.FC = () => {
  const {
    loading,
    todayStats,
    records,
    attendanceTimezone,
    pagination,
    setPagination,
    autoCloseSummary,
    selectedDate,
    setSelectedDate,
    endDate,
    setEndDate,
    useDateRange,
    setUseDateRange,
    statusFilter,
    setStatusFilter,
    employeeId,
    setEmployeeId,
    autoClosedOnly,
    setAutoClosedOnly,
    autoCloseReviewStatus,
    setAutoCloseReviewStatus,
    employees,
    showManualDialog,
    setShowManualDialog,
    showMonthlyClosingDialog,
    setShowMonthlyClosingDialog,
    showMapModal,
    setShowMapModal,
    selectedLocation,
    manualForm,
    setManualForm,
    manualOverrides,
    setManualOverrides,
    isEditMode,
    showNotesDialog,
    setShowNotesDialog,
    selectedNotes,
    setSelectedNotes,
    showAutoCloseReviewDialog,
    setShowAutoCloseReviewDialog,
    selectedAutoCloseRecord,
    autoCloseReviewForm,
    setAutoCloseReviewForm,
    deleteDialogOpen,
    setDeleteDialogOpen,
    confirmDelete,
    executeDelete,
    openAutoCloseReview,
    submitAutoCloseReview,
    handleCheckIn,
    handleCheckOut,
    handleManualAttendance,
    resetManualForm,
    handleEditClick,
    openLocationInMap,
    handleExport,
    fetchAttendance,
    fetchTodayStats,
  } = useAttendanceController();

  const [searchParams] = useSearchParams();
  const urlLayout = searchParams.get("layout");
  const sessionLayout =
    typeof window !== "undefined"
      ? sessionStorage.getItem("maxp_session_layout")
      : null;
  const isPolaris = urlLayout !== "legacy" && sessionLayout !== "legacy";

  if (isPolaris) {
    return (
      <>
        <PolarisAttendanceView
          loading={loading}
          todayStats={todayStats}
          records={records}
          attendanceTimezone={attendanceTimezone}
          pagination={pagination}
          setPagination={setPagination}
          autoCloseSummary={autoCloseSummary}
          selectedDate={selectedDate}
          setSelectedDate={setSelectedDate}
          endDate={endDate}
          setEndDate={setEndDate}
          useDateRange={useDateRange}
          setUseDateRange={setUseDateRange}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          employeeId={employeeId}
          setEmployeeId={setEmployeeId}
          autoClosedOnly={autoClosedOnly}
          setAutoClosedOnly={setAutoClosedOnly}
          autoCloseReviewStatus={autoCloseReviewStatus}
          setAutoCloseReviewStatus={setAutoCloseReviewStatus}
          employees={employees}
          onOpenManualDialog={() => {
            resetManualForm();
            setShowManualDialog(true);
          }}
          onOpenMonthlyClosing={() => setShowMonthlyClosingDialog(true)}
          handleExport={handleExport}
          fetchAttendance={fetchAttendance}
          fetchTodayStats={fetchTodayStats}
          handleCheckIn={handleCheckIn}
          handleCheckOut={handleCheckOut}
          handleEditClick={handleEditClick}
          confirmDelete={confirmDelete}
          openAutoCloseReview={openAutoCloseReview}
          setSelectedNotes={setSelectedNotes}
          setShowNotesDialog={setShowNotesDialog}
          openLocationInMap={openLocationInMap}
        />

        <ManualAttendanceDialog
          open={showManualDialog}
          onOpenChange={setShowManualDialog}
          isEditMode={isEditMode}
          manualForm={manualForm}
          setManualForm={setManualForm}
          manualOverrides={manualOverrides}
          setManualOverrides={setManualOverrides}
          employees={employees}
          attendanceTimezone={attendanceTimezone}
          onSubmit={handleManualAttendance}
          onReset={resetManualForm}
        />
        <AutoCloseReviewDialog
          open={showAutoCloseReviewDialog}
          onOpenChange={setShowAutoCloseReviewDialog}
          selectedAutoCloseRecord={selectedAutoCloseRecord}
          attendanceTimezone={attendanceTimezone}
          autoCloseReviewForm={autoCloseReviewForm}
          setAutoCloseReviewForm={setAutoCloseReviewForm}
          onSubmitReview={submitAutoCloseReview}
          onOpenEdit={handleEditClick}
        />
        <AttendanceDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          onConfirmDelete={executeDelete}
        />
        <AttendanceNotesDialog
          open={showNotesDialog}
          onOpenChange={setShowNotesDialog}
          notes={selectedNotes}
        />
        <AttendanceMapDialog
          open={showMapModal}
          onOpenChange={setShowMapModal}
          selectedLocation={selectedLocation}
        />
        <MonthlyClosingDialog
          open={showMonthlyClosingDialog}
          onOpenChange={setShowMonthlyClosingDialog}
          onSuccess={() => {
            fetchAttendance();
            fetchTodayStats();
          }}
        />
      </>
    );
  }

  return (
    <div className="space-y-6 w-full pb-8" dir="rtl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border/70">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">الحضور والانصراف</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 tabular-nums">
            {formatAttendanceDate(
              selectedDate,
              {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              },
              "-",
              attendanceTimezone,
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              resetManualForm();
              setShowManualDialog(true);
            }}
            className="gap-1.5 text-xs font-semibold shadow-xs"
          >
            <Clock className="h-4 w-4" /> تسجيل يدوي
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowMonthlyClosingDialog(true)}
            className="gap-1.5 text-xs font-semibold"
          >
            <Lock className="h-4 w-4" /> تقفيل الشهر
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleExport}
            className="gap-1.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" /> تصدير
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <AttendanceStatsCards todayStats={todayStats} />

      {/* Auto-Close Review Summary Banner */}
      <AttendanceAutoCloseBanner
        autoCloseSummary={autoCloseSummary}
        autoClosedOnly={autoClosedOnly}
        setAutoClosedOnly={setAutoClosedOnly}
        autoCloseReviewStatus={autoCloseReviewStatus}
        setAutoCloseReviewStatus={setAutoCloseReviewStatus}
        setPagination={setPagination}
      />

      {/* طلبات استثناء البصمة */}
      <AttendanceExceptionRequestsSection
        onDecisionSuccess={() => {
          fetchAttendance();
          fetchTodayStats();
        }}
      />

      {/* تقرير ومطابقة البصمات المفقودة من أجهزة الشركة */}
      <AttendanceMissingPunchesSection
        attendanceTimezone={attendanceTimezone}
        onResolveSuccess={() => {
          fetchAttendance();
          fetchTodayStats();
        }}
      />

      {/* Search & Filter Controls */}
      <AttendanceFilters
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        endDate={endDate}
        setEndDate={setEndDate}
        useDateRange={useDateRange}
        setUseDateRange={setUseDateRange}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        employeeId={employeeId}
        setEmployeeId={setEmployeeId}
        employees={employees}
        autoClosedOnly={autoClosedOnly}
        setAutoClosedOnly={setAutoClosedOnly}
        autoCloseReviewStatus={autoCloseReviewStatus}
        setAutoCloseReviewStatus={setAutoCloseReviewStatus}
        setPagination={setPagination}
      />

      {/* Main Attendance Table */}
      <AttendanceTable
        loading={loading}
        records={records}
        attendanceTimezone={attendanceTimezone}
        pagination={pagination}
        setPagination={setPagination}
        handleCheckIn={handleCheckIn}
        handleCheckOut={handleCheckOut}
        handleEditClick={handleEditClick}
        confirmDelete={confirmDelete}
        openAutoCloseReview={openAutoCloseReview}
        setSelectedNotes={setSelectedNotes}
        setShowNotesDialog={setShowNotesDialog}
        openLocationInMap={openLocationInMap}
      />

      {/* Manual / Edit Attendance Dialog */}
      <ManualAttendanceDialog
        open={showManualDialog}
        onOpenChange={setShowManualDialog}
        isEditMode={isEditMode}
        manualForm={manualForm}
        setManualForm={setManualForm}
        manualOverrides={manualOverrides}
        setManualOverrides={setManualOverrides}
        employees={employees}
        attendanceTimezone={attendanceTimezone}
        onSubmit={handleManualAttendance}
        onReset={resetManualForm}
      />

      {/* Auto-Close Review Dialog */}
      <AutoCloseReviewDialog
        open={showAutoCloseReviewDialog}
        onOpenChange={setShowAutoCloseReviewDialog}
        selectedAutoCloseRecord={selectedAutoCloseRecord}
        attendanceTimezone={attendanceTimezone}
        autoCloseReviewForm={autoCloseReviewForm}
        setAutoCloseReviewForm={setAutoCloseReviewForm}
        onSubmitReview={submitAutoCloseReview}
        onOpenEdit={handleEditClick}
      />

      {/* Delete Confirmation Dialog */}
      <AttendanceDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirmDelete={executeDelete}
      />

      {/* Notes Dialog */}
      <AttendanceNotesDialog
        open={showNotesDialog}
        onOpenChange={setShowNotesDialog}
        notes={selectedNotes}
      />

      {/* Map Dialog */}
      <AttendanceMapDialog
        open={showMapModal}
        onOpenChange={setShowMapModal}
        selectedLocation={selectedLocation}
      />
      <MonthlyClosingDialog
        open={showMonthlyClosingDialog}
        onOpenChange={setShowMonthlyClosingDialog}
        onSuccess={() => {
          fetchAttendance();
          fetchTodayStats();
        }}
      />
    </div>
  );
};

/**
 * الموظف العادي لا يملك صلاحية لوحة الحضور الإدارية (كل الطلبات ترجع 403)
 * → نوجّهه لصفحة حضوره الذاتية بدل شاشة معطّلة بأزرار لا تعمل.
 */
export const Attendance: React.FC = () => {
  const { user } = useAuth();
  const adminRoles = ["SUPER_ADMIN", "COMPANY_ADMIN", "OWNER", "MANAGER"];
  const canManageAttendance = !user?.role || adminRoles.includes(user.role);
  if (!canManageAttendance) {
    return <Navigate to="/my-attendance" replace />;
  }
  return <AttendanceBoard />;
};

export default Attendance;
