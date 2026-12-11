import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  Presentation,
  Calendar,
  Users,
  TrendingUp,
  Plus,
  Search,
  RefreshCw,
  Filter,
  CheckCircle2,
  Clock,
  Layers,
  ExternalLink,
  Copy,
  Bell,
  Download,
  ArrowRight,
  ArrowLeft,
  BarChart3,
} from "lucide-react";
import { DemoDayEvent, DemoDayAttendee, DemoDayStats, DemoDayAttendeeFilters } from "./types";
import {
  fetchDemoDays,
  fetchDemoDayDetail,
  saveDemoDay,
  deleteDemoDay,
  registerAttendee,
  updateAttendeeStatus,
  convertAttendeeToStudent,
  deleteAttendee,
  fetchEducationLookup,
  broadcastDemoDayReminder,
  exportDemoDayAttendeesCsv,
  moveAttendeeToDemoDay,
} from "./api";
import { DemoDayEventsList } from "./DemoDayEventsList";
import { DemoDayAttendeesTable } from "./DemoDayAttendeesTable";
import { DemoDayModal } from "./DemoDayModal";
import { DemoDayReportModal } from "./DemoDayReportModal";
import { AddAttendeeModal } from "./AddAttendeeModal";
import { ConvertLeadModal } from "./ConvertLeadModal";
import { demoDayTiming, phaseBadge, resolveDemoDayPhase, sortByPhase, useNow } from "./lifecycle";

export default function EducationDemoDayPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const now = useNow(60_000);

  const [events, setEvents] = useState<DemoDayEvent[]>([]);
  const [allDemoDays, setAllDemoDays] = useState<DemoDayEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedEventDetail, setSelectedEventDetail] = useState<(DemoDayEvent & { attendees: DemoDayAttendee[] }) | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  // Filters & Tabs
  const [viewTab, setViewTab] = useState<"EVENTS" | "ATTENDEES">("EVENTS");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  // Lookups
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [packages, setPackages] = useState<{ id: string; name: string; price: number; hoursCount: number }[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);

  // Modals state
  const [eventModalOpen, setEventModalOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<DemoDayEvent | null>(null);
  const [addAttendeeModalOpen, setAddAttendeeModalOpen] = useState<boolean>(false);
  const [targetEventForAttendee, setTargetEventForAttendee] = useState<DemoDayEvent | null>(null);
  const [convertModalOpen, setConvertModalOpen] = useState<boolean>(false);
  const [targetAttendeeForConvert, setTargetAttendeeForConvert] = useState<DemoDayAttendee | null>(null);
  const [broadcasting, setBroadcasting] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);

  // Reports reflect exactly what the current filters display
  const [reportOpen, setReportOpen] = useState<boolean>(false);
  const [reportAttendees, setReportAttendees] = useState<DemoDayAttendee[]>([]);
  const [reportAttendeeFilters, setReportAttendeeFilters] = useState<DemoDayAttendeeFilters | null>(null);

  const handleAttendeeFilteredChange = useCallback((rows: DemoDayAttendee[], filters: DemoDayAttendeeFilters) => {
    setReportAttendees(rows);
    setReportAttendeeFilters(filters);
  }, []);

  const eventsFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (statusFilter !== "ALL") {
      const statusLabels: Record<string, string> = {
        SCHEDULED: isEn ? "Upcoming" : "قادمة",
        LIVE: isEn ? "Live now" : "جارية الآن",
        ENDED: isEn ? "Ended" : "منتهية",
        UNSCHEDULED: isEn ? "No time set" : "بدون موعد",
        CANCELLED: isEn ? "Cancelled" : "ملغاة",
      };
      parts.push(`${isEn ? "Phase" : "الحالة"}: ${statusLabels[statusFilter] || statusFilter}`);
    }
    if (debouncedSearch) parts.push(`${isEn ? "Search" : "بحث"}: ${debouncedSearch}`);
    return parts;
  }, [statusFilter, debouncedSearch, isEn]);

  const handleExportAttendees = async () => {
    if (!selectedEventDetail) return;
    if (!selectedEventDetail.attendees?.length) {
      toast.error(isEn ? "No attendees to export" : "لا يوجد مسجلين لتصديرهم في هذه الفعالية");
      return;
    }
    setExporting(true);
    try {
      const blob = await exportDemoDayAttendeesCsv(selectedEventDetail.id);
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      const cleanTitle = selectedEventDetail.title.replace(/[\\/:*?"<>|]/g, "_");
      a.download = `demo_day_${cleanTitle}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      toast.success(isEn ? "Attendees list exported successfully!" : "تم تصدير قائمة المسجلين ومصادر الإسناد بنجاح!");
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Export failed" : "فشل تصدير البيانات"));
    } finally {
      setExporting(false);
    }
  };

  const handleBroadcastReminder = async () => {
    if (!selectedEventDetail) return;
    const count =
      selectedEventDetail.attendees?.filter(
        (a) => a.attendanceStatus === "REGISTERED" || a.attendanceStatus === "CONFIRMED"
      ).length || 0;
    if (!count) {
      toast.error(isEn ? "No registered attendees to remind" : "لا يوجد مسجلين مؤهلين للتذكير في هذه الجلسة");
      return;
    }
    setBroadcasting(true);
    try {
      const res = await broadcastDemoDayReminder(selectedEventDetail.id, "24h");
      toast.success(res.message || (isEn ? `Reminders sent to ${res.sent} attendees` : `تم إرسال التذكيرات إلى ${res.sent} حاضر`));
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to send reminders" : "فشل إرسال التذكيرات"));
    } finally {
      setBroadcasting(false);
    }
  };

  // Debounce search so typing does not fire an API call per keystroke
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [eventsData, allEventsData, lookups] = await Promise.all([
        // Phase filtering is client-side: the stored status never advances, so
        // "مجدول" on the server still returns sessions that already ended.
        fetchDemoDays({ search: debouncedSearch }),
        fetchDemoDays({}).catch(() => []),
        fetchEducationLookup().catch(() => ({ subjects: [], teachers: [], packages: [], groups: [], branches: [] })),
      ]);
      setEvents(eventsData);
      setAllDemoDays(allEventsData || []);
      setSubjects(lookups.subjects || []);
      setTeachers(lookups.teachers || []);
      setPackages(lookups.packages || []);
      setGroups(lookups.groups || []);
      setBranches(lookups.branches || []);

      if (eventsData.length) {
        setSelectedEventId((prev) => prev ?? eventsData[0].id);
      }
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to load Demo Day data" : "فشل تحميل بيانات الديمو داي"));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, isEn]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load selected event details
  const loadEventDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchDemoDayDetail(id);
      setSelectedEventDetail(detail);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to load attendees" : "تعذر جلب تفاصيل الحضور"));
    } finally {
      setLoadingDetail(false);
    }
  }, [isEn]);

  useEffect(() => {
    if (selectedEventId) {
      loadEventDetail(selectedEventId);
    } else {
      setSelectedEventDetail(null);
    }
  }, [selectedEventId, loadEventDetail]);

  // The list respects the filters; the KPI strip always reports the whole tenant.
  const visibleEvents = useMemo(
    () =>
      sortByPhase(
        events.filter((event) => statusFilter === "ALL" || resolveDemoDayPhase(event, now) === statusFilter),
        now
      ),
    [events, statusFilter, now]
  );

  // Telemetry KPIs
  const stats: DemoDayStats = useMemo(() => {
    const source = allDemoDays.length ? allDemoDays : events;
    const upcomingEvents = source.filter((e) => resolveDemoDayPhase(e, now) === "SCHEDULED").length;
    const totalAttendees = source.reduce((acc, e) => acc + (e.totalAttendees || 0), 0);
    const attendedCount = source.reduce((acc, e) => acc + (e.attendedCount || 0), 0);
    const convertedCount = source.reduce((acc, e) => acc + (e.convertedCount || 0), 0);
    const conversionRate = totalAttendees > 0 ? Math.round((convertedCount / totalAttendees) * 100) : 0;

    return {
      totalEvents: source.length,
      upcomingEvents,
      totalAttendees,
      attendedCount,
      convertedCount,
      conversionRate,
    };
  }, [events, allDemoDays, now]);

  const selectedTiming = selectedEventDetail ? demoDayTiming(selectedEventDetail, now, isEn) : null;
  const selectedBadge = selectedTiming ? phaseBadge(selectedTiming.phase, isEn) : null;

  // Event handlers
  const handleSaveEvent = async (data: Partial<DemoDayEvent>) => {
    const saved = await saveDemoDay(data, editingEvent?.id);
    const notified = Number(saved?.changeNotification?.sent || 0);
    toast.success(
      editingEvent
        ? (isEn
          ? `Event updated${notified ? ` — ${notified} registered attendees notified` : ""}`
          : `تم تحديث الفعالية${notified ? ` — تم إبلاغ ${notified} من المسجلين بالتغيير` : ""}`)
        : (isEn ? "Event scheduled" : "تم جدولة الفعالية بنجاح")
    );
    await loadData();
    if (editingEvent && selectedEventId === editingEvent.id) {
      loadEventDetail(editingEvent.id);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await deleteDemoDay(id);
      toast.success(isEn ? "Event deleted" : "تم حذف الفعالية");
      if (selectedEventId === id) setSelectedEventId(null);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Delete failed" : "فشل الحذف"));
    }
  };

  const handleRegisterAttendee = async (attendeeData: any) => {
    const eventId = targetEventForAttendee?.id || selectedEventId;
    if (!eventId) return;
    await registerAttendee(eventId, attendeeData);
    toast.success(isEn ? "Attendee registered and captured as Lead!" : "تم تسجيل الحاضر وقيده كعميل محتمل (Lead) في الـ CRM!");
    await loadData();
    if (selectedEventId === eventId) {
      loadEventDetail(eventId);
    }
  };

  const handleUpdateAttendeeStatus = async (attendeeId: string, update: any) => {
    try {
      await updateAttendeeStatus(attendeeId, update);
      toast.success(isEn ? "Status updated" : "تم تحديث الحالة");
      if (selectedEventId) loadEventDetail(selectedEventId);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to update status" : "فشل تحديث الحالة"));
    }
  };

  const handleMoveAttendee = async (attendeeId: string, demoDayId: string) => {
    try {
      const moved = await moveAttendeeToDemoDay(attendeeId, demoDayId);
      const target = allDemoDays.find((d) => d.id === demoDayId);
      const notified = Boolean(moved?.notified);
      toast.success(
        isEn
          ? `Moved to ${target?.title || "the selected Demo Day"}${notified ? " — guardian notified on WhatsApp" : ""}`
          : `تم نقل العميل إلى ${target?.title || "الفعالية المختارة"}${notified ? " — وتم إبلاغ ولي الأمر على واتساب" : ""}`
      );
      if (selectedEventId) loadEventDetail(selectedEventId);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to move the attendee" : "فشل نقل العميل إلى الفعالية الجديدة"));
    }
  };

  const handleConvertLead = async (convertData: any) => {
    if (!targetAttendeeForConvert) return;
    try {
      await convertAttendeeToStudent(targetAttendeeForConvert.id, convertData);
      toast.success(isEn ? "Lead successfully converted to official enrolled student!" : "تم تحويل العميل المحتمل إلى طالب رسمي وباقة بنجاح!");
      if (selectedEventId) loadEventDetail(selectedEventId);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Conversion failed" : "فشل التحويل"));
    }
  };

  const handleDeleteAttendee = async (attendeeId: string) => {
    try {
      await deleteAttendee(attendeeId);
      toast.success(isEn ? "Attendee deleted" : "تم حذف الحاضر");
      if (selectedEventId) loadEventDetail(selectedEventId);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Delete failed" : "فشل الحذف"));
    }
  };

  const copyPublicLink = (eventId: string) => {
    const url = `${window.location.origin}/education/demo/${eventId}`;
    navigator.clipboard.writeText(url);
    toast.success(isEn ? "Public registration link copied!" : "تم نسخ رابط التسجيل الخارجي للمشاركة بالإعلانات!");
  };

  return (
    <div
      className={`w-full h-full min-h-0 flex-1 overflow-y-auto max-w-[1600px] mx-auto p-3.5 sm:p-5 lg:p-6 pb-24 sm:pb-12 space-y-4 sm:space-y-5 font-sans ${isEn ? "ltr" : "rtl"}`}
      dir={isEn ? "ltr" : "rtl"}
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-border/80">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary dark:text-primary border border-primary/20">
            <Presentation className="w-3.5 h-3.5" />
            {isEn ? "Demo Day & Open Sessions" : "الديمو داي والفعاليات التجريبية"}
          </span>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {isEn ? "Demo Day & Lead Conversion" : "إدارة فعاليات الديمو داي وتحويل العملاء المحتملين"}
          </h1>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            aria-label={isEn ? "Show report for the current view" : "عرض تقرير للبيانات المعروضة"}
            title={isEn ? "Report of the current view" : "تقرير البيانات المعروضة"}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-border bg-card text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <BarChart3 className="w-3.5 h-3.5 text-primary" />
            <span>{isEn ? "Reports" : "التقارير"}</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            title={isEn ? "Refresh data" : "تحديث البيانات"}
            aria-label={isEn ? "Refresh data" : "تحديث البيانات"}
            className="p-2 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setEventModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEn ? "New Demo Day" : "جدولة ديمو داي"}</span>
          </button>
        </div>
      </div>

      {/* KPI Telemetry Bar — three numbers on phones, full strip from lg */}
      <div className="grid grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
        <div className="p-2.5 sm:p-3.5 rounded-xl bg-card border border-border/80 shadow-2xs space-y-0.5 sm:space-y-1">
          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1 truncate">
            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">{isEn ? "Events" : "الفعاليات"}</span>
          </span>
          <div className="text-base sm:text-xl font-bold text-foreground font-mono tabular-nums">
            {stats.totalEvents}
          </div>
        </div>

        <div className="p-2.5 sm:p-3.5 rounded-xl bg-card border border-border/80 shadow-2xs space-y-0.5 sm:space-y-1">
          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1 truncate">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">{isEn ? "Upcoming" : "القادمة"}</span>
          </span>
          <div className="text-base sm:text-xl font-bold text-foreground font-mono tabular-nums">
            {stats.upcomingEvents}
          </div>
        </div>

        <div className="p-2.5 sm:p-3.5 rounded-xl bg-card border border-border/80 shadow-2xs space-y-0.5 sm:space-y-1">
          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1 truncate">
            <Users className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">{isEn ? "Registrants" : "المسجلين"}</span>
          </span>
          <div className="text-base sm:text-xl font-bold text-foreground font-mono tabular-nums">
            {stats.totalAttendees}
          </div>
        </div>

        <div className="hidden lg:block p-3.5 rounded-xl bg-card border border-border/80 shadow-2xs space-y-1">
          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-success" />
            {isEn ? "Attended Session" : "حضروا الجلسة"}
          </span>
          <div className="text-xl font-bold text-foreground font-mono tabular-nums">
            {stats.attendedCount}
          </div>
        </div>

        <div className="hidden lg:block p-3.5 rounded-xl bg-card border border-border/80 shadow-2xs space-y-1">
          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-success dark:text-success" />
            {isEn ? "Conversion Rate" : "نسبة التحويل لاشتراكات"}
          </span>
          <div className="text-xl font-bold text-success dark:text-success font-mono tabular-nums flex items-baseline gap-1">
            <span>{stats.conversionRate}%</span>
            <span className="text-[11px] text-muted-foreground font-normal">
              ({stats.convertedCount} {isEn ? "enrolled" : "مشترك"})
            </span>
          </div>
        </div>
      </div>

      {/* Events Toolbar — the attendees view is opened from an event card and carries its own back navigation */}
      {viewTab === "EVENTS" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Calendar className="w-3.5 h-3.5 text-primary" />
            <span>{isEn ? "Demo schedule" : "جدول فعاليات الديمو"}</span>
            <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
              ({visibleEvents.length}
              {statusFilter !== "ALL" || debouncedSearch ? ` / ${stats.totalEvents}` : ""})
            </span>
          </div>

          {/* Search & Filter */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-60">
              <Search className="w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-3 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? "Search events…" : "بحث في الفعاليات…"}
                className="w-full bg-background border border-input rounded-xl ps-8 pe-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                aria-label={isEn ? "Search events" : "بحث في الفعاليات"}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={isEn ? "Filter by phase" : "تصفية حسب حالة الجلسة"}
              className="bg-background border border-input rounded-xl px-2.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-medium"
            >
              <option value="ALL">{isEn ? "All sessions" : "كل الجلسات"}</option>
              <option value="SCHEDULED">{isEn ? "Upcoming" : "قادمة"}</option>
              <option value="LIVE">{isEn ? "Live now" : "جارية الآن"}</option>
              <option value="ENDED">{isEn ? "Ended" : "منتهية"}</option>
              <option value="UNSCHEDULED">{isEn ? "No time set" : "بدون موعد"}</option>
              <option value="CANCELLED">{isEn ? "Cancelled" : "ملغاة"}</option>
            </select>
          </div>
        </div>
      )}

      {/* Tab Content */}
      {viewTab === "EVENTS" ? (
        <div className="space-y-4">
          <DemoDayEventsList
            events={visibleEvents}
            // Selection only carries meaning inside the attendees view
            selectedEventId={null}
            onSelectEvent={(id) => {
              setSelectedEventId(id);
              setViewTab("ATTENDEES");
            }}
            onEditEvent={(evt) => {
              setEditingEvent(evt);
              setEventModalOpen(true);
            }}
            onDeleteEvent={handleDeleteEvent}
            onAddAttendee={(evt) => {
              setTargetEventForAttendee(evt);
              setAddAttendeeModalOpen(true);
            }}
            hasFilters={statusFilter !== "ALL" || Boolean(debouncedSearch)}
            onCreateEvent={() => {
              setEditingEvent(null);
              setEventModalOpen(true);
            }}
            onClearFilters={() => {
              setStatusFilter("ALL");
              setSearchQuery("");
            }}
            isEn={isEn}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Event Banner — doubles as the page heading for the customers view */}
          {selectedEventDetail ? (
            <div className="p-4 rounded-xl bg-card border border-border/80 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setViewTab("EVENTS")}
                  aria-label={isEn ? "Back to Demo Day events" : "العودة إلى فعاليات الديمو"}
                  title={isEn ? "Back to events" : "العودة إلى فعاليات الديمو"}
                  className="shrink-0 p-2 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                >
                  {isEn ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-foreground">
                      {selectedEventDetail.title}
                    </span>
                    {selectedBadge && (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${selectedBadge.cls}`}>
                        {selectedBadge.label}
                      </span>
                    )}
                    {selectedTiming?.text && (
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          selectedTiming.urgent ? "text-warning dark:text-warning" : "text-muted-foreground"
                        }`}
                      >
                        {selectedTiming.text}
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {selectedEventDetail.attendees.length} / {selectedEventDetail.capacity} {isEn ? "seats" : "مقعد"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-1">
                    {selectedEventDetail.description || (isEn ? "Demo Day prospective student leads" : "قائمة الحضور والعملاء المحتملين لهذه الجلسة")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={broadcasting}
                  onClick={handleBroadcastReminder}
                  aria-label={isEn ? "Broadcast WhatsApp Reminder" : "إرسال تذكير واتساب للمسجلين"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-success/30 bg-success/10 hover:bg-success/20 text-success dark:text-success transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50"
                >
                  <Bell className={`w-3.5 h-3.5 ${broadcasting ? "animate-pulse" : ""}`} />
                  <span>{broadcasting ? (isEn ? "Sending…" : "جاري الإرسال…") : (isEn ? "WhatsApp Reminder" : "إرسال تذكير واتساب")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyPublicLink(selectedEventDetail.id)}
                  aria-label={isEn ? "Copy public registration link" : "نسخ رابط التسجيل الخارجي"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isEn ? "Copy Public Form Link" : "نسخ رابط التسجيل الخارجي"}</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportAttendees}
                  aria-label={isEn ? "Export attendees CSV" : "تصدير المسجلين كملف Excel/CSV"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 disabled:opacity-50"
                >
                  <Download className={`w-3.5 h-3.5 ${exporting ? "animate-spin" : ""}`} />
                  <span>{exporting ? (isEn ? "Exporting…" : "جاري التصدير…") : (isEn ? "Export CSV" : "تصدير الحضور (CSV)")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetEventForAttendee(selectedEventDetail);
                    setAddAttendeeModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isEn ? "Register Attendee" : "إضافة حاضر"}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-muted/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{isEn ? "Select an event to view attendees" : "يرجى اختيار فعالية لعرض قائمة المسجلين والحضور"}</span>
              <button
                type="button"
                onClick={() => setViewTab("EVENTS")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
              >
                {isEn ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                <span>{isEn ? "Back to events" : "العودة إلى فعاليات الديمو"}</span>
              </button>
            </div>
          )}

          {/* Attendees Table */}
          <DemoDayAttendeesTable
            attendees={selectedEventDetail?.attendees || []}
            branches={branches}
            demoDays={allDemoDays}
            onUpdateStatus={handleUpdateAttendeeStatus}
            onMoveDemoDay={handleMoveAttendee}
            onFilteredChange={handleAttendeeFilteredChange}
            onConvertLead={(att) => {
              setTargetAttendeeForConvert(att);
              setConvertModalOpen(true);
            }}
            onDeleteAttendee={handleDeleteAttendee}
            isEn={isEn}
          />
        </div>
      )}

      {/* Modals */}
      <DemoDayModal
        isOpen={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        onSave={handleSaveEvent}
        event={editingEvent}
        subjects={subjects}
        teachers={teachers}
        isEn={isEn}
      />

      <AddAttendeeModal
        isOpen={addAttendeeModalOpen}
        onClose={() => setAddAttendeeModalOpen(false)}
        onRegister={handleRegisterAttendee}
        demoDayTitle={targetEventForAttendee?.title || selectedEventDetail?.title || ""}
        branches={branches}
        isEn={isEn}
      />

      <ConvertLeadModal
        isOpen={convertModalOpen}
        onClose={() => setConvertModalOpen(false)}
        onConvert={handleConvertLead}
        attendee={targetAttendeeForConvert}
        packages={packages}
        teachers={teachers}
        groups={groups}
        branches={branches}
        isEn={isEn}
      />

      <DemoDayReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        isEn={isEn}
        view={viewTab}
        events={visibleEvents}
        eventsFilterSummary={eventsFilterSummary}
        attendees={viewTab === "ATTENDEES" ? reportAttendees : []}
        attendeeFilters={viewTab === "ATTENDEES" ? reportAttendeeFilters : null}
        attendeesTotal={selectedEventDetail?.attendees.length || 0}
        eventTitle={selectedEventDetail?.title || null}
      />
    </div>
  );
}
