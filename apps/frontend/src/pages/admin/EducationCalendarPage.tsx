import React from "react";
import { Loader2 } from "lucide-react";
import { SessionModal } from "./education-management/SessionModal";
import { useEducationCalendar } from "./education-calendar/useEducationCalendar";
import { CalendarHeader, CalendarNav } from "./education-calendar/CalendarHeader";
import { CalendarFilters } from "./education-calendar/CalendarFilters";
import { CalendarMonthView } from "./education-calendar/CalendarMonthView";
import { CalendarWeekView } from "./education-calendar/CalendarWeekView";
import { CalendarAgendaView } from "./education-calendar/CalendarAgendaView";
import { CalendarDayModal } from "./education-calendar/CalendarDayModal";
import { CalendarSessionDetailModal } from "./education-calendar/CalendarSessionDetailModal";

const EducationCalendarPage: React.FC = () => {
  const {
    t, isEn, STATUS_CONFIG, months, days,
    sessions, loading, actionLoading,
    viewMode, setViewMode, currentMonth, setCurrentMonth, currentYear, setCurrentYear,
    selectedSession, setSelectedSession, dayOverviewDate, setDayOverviewDate, sessionModal, setSessionModal,
    searchQuery, setSearchQuery, teacherFilter, setTeacherFilter, statusFilter, setStatusFilter, subjectFilter, setSubjectFilter,
    teachers, subjects, enrollments, students, filteredSessions,
    handleConfirmSession, handleCancelSession, handleSaveSession,
    goToday, prevMonth, nextMonth, prevWeek, nextWeek,
    firstDayOfWeek, daysInMonth, today, getSessionsForDay, weekDays, agendaGroups, statusCounts,
    openAddSessionForDate,
  } = useEducationCalendar();

  return (
    <div
      className="w-full h-full min-h-0 flex-1 overflow-y-auto max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 pb-24 sm:pb-12 space-y-4 font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <CalendarHeader setSessionModal={setSessionModal} />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <CalendarNav
          isEn={isEn}
          viewMode={viewMode}
          setViewMode={setViewMode}
          goToday={goToday}
          currentMonth={currentMonth}
          setCurrentMonth={setCurrentMonth}
          currentYear={currentYear}
          setCurrentYear={setCurrentYear}
          months={months}
          weekDays={weekDays}
          prevWeek={prevWeek}
          prevMonth={prevMonth}
          nextWeek={nextWeek}
          nextMonth={nextMonth}
        />

        <div className="border-y border-border/70">
          <CalendarFilters
            isEn={isEn}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            teacherFilter={teacherFilter}
            setTeacherFilter={setTeacherFilter}
            subjectFilter={subjectFilter}
            setSubjectFilter={setSubjectFilter}
            teachers={teachers}
            subjects={subjects}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            STATUS_CONFIG={STATUS_CONFIG}
            statusCounts={statusCounts}
          />
        </div>

        {loading && (
          <div className="p-8 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto" />
            <p className="text-xs text-muted-foreground">{t("education.calendar.loadingSessions", isEn ? "Loading and updating academic sessions..." : "جارٍ تحميل وتحديث الحصص...")}</p>
          </div>
        )}

        {/* 1. Monthly Grid View */}
        {!loading && viewMode === "month" && (
          <CalendarMonthView
            isEn={isEn}
            days={days}
            firstDayOfWeek={firstDayOfWeek}
            daysInMonth={daysInMonth}
            getSessionsForDay={getSessionsForDay}
            today={today}
            currentMonth={currentMonth}
            currentYear={currentYear}
            STATUS_CONFIG={STATUS_CONFIG}
            setDayOverviewDate={setDayOverviewDate}
            openAddSessionForDate={openAddSessionForDate}
            setSelectedSession={setSelectedSession}
          />
        )}

        {/* 2. Weekly Columns View */}
        {!loading && viewMode === "week" && (
          <CalendarWeekView
            isEn={isEn}
            weekDays={weekDays}
            STATUS_CONFIG={STATUS_CONFIG}
            openAddSessionForDate={openAddSessionForDate}
            setSelectedSession={setSelectedSession}
          />
        )}

        {/* 3. Agenda / List View (Mobile-Friendly & Comprehensive) */}
        {!loading && viewMode === "agenda" && (
          <CalendarAgendaView
            isEn={isEn}
            agendaGroups={agendaGroups}
            setSessionModal={setSessionModal}
            openAddSessionForDate={openAddSessionForDate}
            STATUS_CONFIG={STATUS_CONFIG}
            actionLoading={actionLoading}
            handleConfirmSession={handleConfirmSession}
            setSelectedSession={setSelectedSession}
          />
        )}

        {/* Empty state when no sessions in month */}
        {!loading && viewMode !== "agenda" && sessions.length === 0 && (
          <div className="border-t border-border/80 py-8 text-center text-xs text-muted-foreground space-y-1">
            <p>{t("education.calendar.noSessionsMonth", isEn ? "No sessions this month" : "لا توجد حصص في هذا الشهر")}</p>
            <button
              type="button"
              onClick={() => setSessionModal({})}
              className="text-primary hover:underline font-semibold"
            >
              {t("education.calendar.clickToSchedule", isEn ? "Add session" : "إضافة حصة")}
            </button>
          </div>
        )}
      </div>

      {/* 4. Day Overview Modal (Full day sessions list) */}
      {dayOverviewDate && (
        <CalendarDayModal
          isEn={isEn}
          dayOverviewDate={dayOverviewDate}
          setDayOverviewDate={setDayOverviewDate}
          filteredSessions={filteredSessions}
          STATUS_CONFIG={STATUS_CONFIG}
          actionLoading={actionLoading}
          handleConfirmSession={handleConfirmSession}
          setSelectedSession={setSelectedSession}
          openAddSessionForDate={openAddSessionForDate}
        />
      )}

      {/* 5. Selected Session Details & Operational Actions Modal */}
      {selectedSession && (
        <CalendarSessionDetailModal
          isEn={isEn}
          selectedSession={selectedSession}
          setSelectedSession={setSelectedSession}
          STATUS_CONFIG={STATUS_CONFIG}
          actionLoading={actionLoading}
          handleConfirmSession={handleConfirmSession}
          handleCancelSession={handleCancelSession}
          setSessionModal={setSessionModal}
        />
      )}

      {/* 6. Schedule / Edit Session Modal */}
      {sessionModal !== undefined && (
        <SessionModal
          session={sessionModal}
          teachers={teachers}
          subjects={subjects}
          enrollments={enrollments}
          students={students}
          onClose={() => setSessionModal(undefined)}
          onSave={handleSaveSession}
        />
      )}
    </div>
  );
};

export default EducationCalendarPage;
