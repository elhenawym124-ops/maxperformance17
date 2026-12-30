import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  Plus,
  Search,
  RefreshCw,
  Filter,
  Copy,
  Bell,
  MapPin,
  ArrowRight,
  ArrowLeft,
  BarChart3,
  MessageCircle,
  ScrollText,
  FileSpreadsheet,
  ClipboardList,
  ClipboardCheck,
  Calendar,
  PhoneCall,
  SlidersHorizontal,
} from "lucide-react";
import {
  DemoDayEvent,
  DemoDayAttendee,
  DemoDayStats,
  DemoDayAttendeeFilters,
  RegistrationFollowUpStatus,
  RegistrationKind,
  UnifiedRegistrationsResponse,
  DemoLeadDistributionResponse,
} from "./types";
import { formatEventTypeLabel } from "./helpers";
import { getMetaErrorInfo } from "../../whatsapp/notification-logs/metaErrorCodes";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import {
  fetchDemoDays,
  fetchDemoDayDetail,
  saveDemoDay,
  deleteDemoDay,
  registerAttendee,
  updateAttendeeStatus,
  updateAttendeeDetails,
  convertAttendeeToStudent,
  deleteAttendee,
  fetchEducationLookup,
  broadcastDemoDayReminder,
  broadcastDemoDayLocationLink,
  moveAttendeeToDemoDay,
  fetchDemoDayWhatsappStatus,
  sendDemoDayTestMessage,
  type DemoDayWhatsappStatus,
  exportDemoDayExcel,
  fetchUnifiedRegistrations,
  createDemoDayRequest,
  updateRegistrationFollowUp,
  assignDemoDayRequests,
  deleteDemoDayRequest,
  fetchDemoLeadDistributionSettings,
  assignRegistrationAssignee,
} from "./api";
import { DemoDayEventsList } from "./DemoDayEventsList";
import { DemoDayAttendeesTable } from "./DemoDayAttendeesTable";
import { DemoDayModal } from "./DemoDayModal";
import { DemoDayReportModal } from "./DemoDayReportModal";
import { AddAttendeeModal } from "./AddAttendeeModal";
import { EditAttendeeModal } from "./EditAttendeeModal";
import { ConvertLeadModal } from "./ConvertLeadModal";
import { AttendanceDialog } from "./AttendanceDialog";
import { RegistrationsTrackingView } from "./RegistrationsTrackingView";
import { getUnmarkedCount } from "./helpers";
import { demoDayTiming, phaseBadge, resolveDemoDayPhase, sortByPhase, useNow } from "./lifecycle";
import { useDistributionAccess } from "./distribution-settings/useDistributionAccess";
import { EducationPageHeader } from "../education-management/EducationPageHeader";

const ConfirmationView = lazy(() => import("./confirmation/ConfirmationView"));
const DistributionSettingsView = lazy(() => import("./distribution-settings/DistributionSettingsView"));

// WhatsApp events of the demo-day flow — used by the delivery panel on this page.
const WA_EVENT_LABELS: Record<string, { ar: string; en: string }> = {
  education_demo_day_registered: { ar: "تأكيد التسجيل", en: "Registration" },
  education_demo_day_reminder_24h: { ar: "تذكير 24 ساعة", en: "24h reminder" },
  education_demo_day_reminder_2h: { ar: "تذكير ساعتين", en: "2h reminder" },
  education_demo_day_attended_feedback: { ar: "متابعة الحضور", en: "Attendance follow-up" },
  education_demo_day_no_show: { ar: "متابعة الغياب", en: "No-show follow-up" },
  education_demo_day_updated: { ar: "تغيير الموعد", en: "Schedule change" },
  education_demo_day_location: { ar: "لينك اللوكيشن", en: "Location link" },
};

const WA_STATUS_LABELS: Record<string, { ar: string; en: string; tone: string }> = {
  READ: { ar: "اتقرأت", en: "Read", tone: "text-success" },
  DELIVERED: { ar: "وصلت", en: "Delivered", tone: "text-foreground" },
  SENT: { ar: "اتبعتت", en: "Sent", tone: "text-muted-foreground" },
  FAILED: { ar: "فشلت", en: "Failed", tone: "text-destructive" },
  PENDING: { ar: "قيد الانتظار", en: "Pending", tone: "text-warning" },
};

export default function EducationDemoDayPage({
  initialTab,
}: {
  initialTab?: "EVENTS" | "REGISTRATIONS" | "CONFIRMATION";
} = {}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const now = useNow(60_000);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [events, setEvents] = useState<DemoDayEvent[]>([]);
  const [allDemoDays, setAllDemoDays] = useState<DemoDayEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedEventDetail, setSelectedEventDetail] = useState<(DemoDayEvent & { attendees: DemoDayAttendee[] }) | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);

  // Unified Registrations Tracking state
  const [registrationsData, setRegistrationsData] = useState<UnifiedRegistrationsResponse | null>(null);
  const [loadingRegistrations, setLoadingRegistrations] = useState<boolean>(false);
  const [distributionData, setDistributionData] = useState<DemoLeadDistributionResponse | null>(null);
  const [pendingAssignRequestIds, setPendingAssignRequestIds] = useState<string[]>([]);
  const [distributionDirty, setDistributionDirty] = useState<boolean>(false);
  const distributionAccess = useDistributionAccess();

  // Filters & Tabs
  const urlTabParam = String(searchParams.get("tab") || "").toLowerCase();
  const [viewTab, setViewTab] = useState<"EVENTS" | "ATTENDEES" | "REGISTRATIONS" | "CONFIRMATION" | "DISTRIBUTION_SETTINGS">(
    initialTab === "REGISTRATIONS" || urlTabParam === "registrations"
      ? "REGISTRATIONS"
      : initialTab === "CONFIRMATION" || urlTabParam === "confirmation"
        ? "CONFIRMATION"
        : "EVENTS"
  );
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
  const [editAttendeeModalOpen, setEditAttendeeModalOpen] = useState<boolean>(false);
  const [editingAttendee, setEditingAttendee] = useState<DemoDayAttendee | null>(null);
  const [convertModalOpen, setConvertModalOpen] = useState<boolean>(false);
  const [targetAttendeeForConvert, setTargetAttendeeForConvert] = useState<DemoDayAttendee | null>(null);
  const [attendanceDialogOpen, setAttendanceDialogOpen] = useState<boolean>(false);
  const [broadcasting, setBroadcasting] = useState<boolean>(false);
  const [sendingLocation, setSendingLocation] = useState<boolean>(false);
  const [reminderType, setReminderType] = useState<"24h" | "2h">("24h");
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(downloadUrl);
  };

  // WhatsApp sending state for the selected event (templates + delivery + logs)
  const [waStatus, setWaStatus] = useState<DemoDayWhatsappStatus | null>(null);
  const [waLoading, setWaLoading] = useState<boolean>(false);
  const [waMessagesOpen, setWaMessagesOpen] = useState<boolean>(false);
  const [waTestOpen, setWaTestOpen] = useState<boolean>(false);
  const [waTestPhone, setWaTestPhone] = useState<string>("");
  const [waTestType, setWaTestType] = useState<string>("registered");
  const [waTestSending, setWaTestSending] = useState<boolean>(false);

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

  const handleExportExcel = async (scope: "ALL" | "EVENT") => {
    if (scope === "EVENT") {
      if (!selectedEventDetail) return;
      if (!selectedEventDetail.attendees?.length) {
        toast.error(isEn ? "No attendees to export" : "لا يوجد مسجلين لتصديرهم في هذه الفعالية");
        return;
      }
    } else if (!events.length) {
      toast.error(isEn ? "No Demo Day events to export" : "لا توجد فعاليات ديمو داي لتصديرها");
      return;
    }

    setExportingExcel(true);
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      if (scope === "EVENT" && selectedEventDetail) {
        const blob = await exportDemoDayExcel({ demoDayId: selectedEventDetail.id });
        const cleanTitle = selectedEventDetail.title.replace(/[\\/:*?"<>|]/g, "_");
        triggerBlobDownload(blob, `demo_day_${cleanTitle}_${dateStr}.xlsx`);
      } else {
        const blob = await exportDemoDayExcel({ status: statusFilter, search: debouncedSearch });
        triggerBlobDownload(blob, `demo_day_report_${dateStr}.xlsx`);
      }
      toast.success(isEn ? "Excel file exported successfully!" : "تم تصدير شيت الإكسل بنجاح!");
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Excel export failed" : "فشل تصدير شيت الإكسل"));
    } finally {
      setExportingExcel(false);
    }
  };

  // Both buttons message every family at once, so they ask first and say how many.
  const [pendingBroadcast, setPendingBroadcast] = useState<{ kind: "reminder" | "location"; families: number } | null>(null);
  const askBroadcast = (kind: "reminder" | "location") => {
    const allowed = kind === "location" ? ["CONFIRMED"] : ["REGISTERED", "CONFIRMED"];
    const families = new Set(
      (selectedEventDetail?.attendees || [])
        .filter((a) => allowed.includes(String(a.attendanceStatus)))
        .map((a) => String(a.phone || "").replace(/\D/g, "").slice(-10))
        .filter(Boolean)
    ).size;
    if (families > 0) setPendingBroadcast({ kind, families });
    else if (kind === "location") void handleBroadcastLocation();
    else void handleBroadcastReminder();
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
      const res = await broadcastDemoDayReminder(selectedEventDetail.id, reminderType);
      toast.success(res.message || (isEn ? `Reminders sent to ${res.sent} guardians` : `تم إرسال التذكيرات إلى ${res.sent} ولي أمر`));
      loadWhatsappStatus(selectedEventDetail.id);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to send reminders" : "فشل إرسال التذكيرات"));
    } finally {
      setBroadcasting(false);
    }
  };

  // لينك اللوكيشن للحضور المؤكدين فقط — يدوي من هنا
  const handleBroadcastLocation = async () => {
    if (!selectedEventDetail) return;
    const confirmed =
      selectedEventDetail.attendees?.filter((a) => a.attendanceStatus === "CONFIRMED").length || 0;
    if (!confirmed) {
      toast.error(isEn ? "No confirmed attendees yet" : "مفيش حضور مؤكدين لسه — ابعت التذكير وخلّيهم يأكدوا الأول");
      return;
    }
    setSendingLocation(true);
    try {
      const res = await broadcastDemoDayLocationLink(selectedEventDetail.id);
      toast.success(
        res.message ||
          (isEn ? `Location link sent to ${res.sent} guardians` : `تم إرسال لينك اللوكيشن إلى ${res.sent} ولي أمر`)
      );
      loadWhatsappStatus(selectedEventDetail.id);
    } catch (err) {
      toast.error((err as Error)?.message || (isEn ? "Failed to send location link" : "فشل إرسال لينك اللوكيشن"));
    } finally {
      setSendingLocation(false);
    }
  };

  const loadWhatsappStatus = useCallback(async (demoDayId: string) => {
    setWaLoading(true);
    try {
      setWaStatus(await fetchDemoDayWhatsappStatus(demoDayId));
    } catch {
      setWaStatus(null);
    } finally {
      setWaLoading(false);
    }
  }, []);

  // A real WhatsApp message to a chosen number — proves templates + buttons + sending.
  const handleSendTestMessage = async () => {
    if (!selectedEventDetail) return;
    const phone = waTestPhone.trim();
    if (!phone) {
      toast.error(isEn ? "Enter a phone number first" : "اكتب رقم الموبايل الأول");
      return;
    }
    setWaTestSending(true);
    try {
      const res = await sendDemoDayTestMessage(selectedEventDetail.id, { phone, type: waTestType });
      toast.success(res.message || (isEn ? "Test message sent" : "تم إرسال الرسالة التجريبية"));
      loadWhatsappStatus(selectedEventDetail.id);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Test message failed" : "فشل إرسال الرسالة التجريبية"));
    } finally {
      setWaTestSending(false);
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

  const loadRegistrations = useCallback(async () => {
    setLoadingRegistrations(true);
    try {
      const reg = await fetchUnifiedRegistrations();
      setRegistrationsData(reg);
    } catch {
      /* keep page usable if registrations endpoint fails transiently */
    } finally {
      setLoadingRegistrations(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    loadRegistrations();
  }, [loadData, loadRegistrations]);

  useEffect(() => {
    if (viewTab !== "REGISTRATIONS" || distributionData) return;
    let alive = true;
    fetchDemoLeadDistributionSettings()
      .then((dist) => {
        if (alive) setDistributionData(dist);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [viewTab, distributionData]);

  useEffect(() => {
    if (urlTabParam === "registrations") {
      setViewTab("REGISTRATIONS");
    } else if (urlTabParam === "confirmation") {
      setViewTab("CONFIRMATION");
    } else if (urlTabParam === "distribution-settings" && distributionAccess.allowed) {
      setViewTab("DISTRIBUTION_SETTINGS");
    } else {
      setViewTab((prev) =>
        prev === "CONFIRMATION" || prev === "REGISTRATIONS" || prev === "DISTRIBUTION_SETTINGS"
          ? "EVENTS"
          : prev
      );
    }
  }, [urlTabParam, distributionAccess.allowed]);

  // Load selected event details
  const loadEventDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchDemoDayDetail(id);
      setSelectedEventDetail(detail);
      return detail;
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to load attendees" : "تعذر جلب تفاصيل الحضور"));
      return null;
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

  // WhatsApp delivery state follows the selected event
  useEffect(() => {
    if (selectedEventId) {
      loadWhatsappStatus(selectedEventId);
    } else {
      setWaStatus(null);
    }
    setWaMessagesOpen(false);
    setWaTestOpen(false);
  }, [selectedEventId, loadWhatsappStatus]);

  const waTotals = useMemo(() => {
    const summary = waStatus?.summary || {};
    const rows = Object.values(summary);
    const lastAt = rows.map((row) => row.lastAt).filter(Boolean).sort().slice(-1)[0] || null;
    return {
      confirmations: summary["education_demo_day_registered"]?.sent || 0,
      reminders:
        (summary["education_demo_day_reminder_24h"]?.sent || 0) +
        (summary["education_demo_day_reminder_2h"]?.sent || 0),
      read: rows.reduce((acc, row) => acc + (row.read || 0), 0),
      failed: rows.reduce((acc, row) => acc + (row.failed || 0), 0),
      lastAt,
      hasMessages: rows.some((row) => row.total > 0),
    };
  }, [waStatus]);

  // Only while the newest message is a failure: an old one that later worked is no alarm.
  const waLastFailure = useMemo(() => {
    const newest = waStatus?.recent?.[0];
    if (!newest || String(newest.status || "").toUpperCase() !== "FAILED") return null;
    const reason = newest.failureReason || "";
    return getMetaErrorInfo(/payment method|unsettled/i.test(reason) ? "131042" : null, reason);
  }, [waStatus]);

  const waPendingTemplates = useMemo(
    () =>
      (waStatus?.templates || []).filter(
        (tpl) => String(tpl.metaTemplateStatus || "").toUpperCase() !== "APPROVED"
      ),
    [waStatus]
  );

  const waDisabledSchedule = useMemo(
    () => (waStatus?.schedule || []).filter((row) => row.enabled === false),
    [waStatus]
  );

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
  const selectedPhase = selectedEventDetail ? resolveDemoDayPhase(selectedEventDetail, now) : null;

  const unmarkedEndedEvents = useMemo(() => {
    const source = allDemoDays.length ? allDemoDays : events;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    return source
      .filter((ev) => {
        if (resolveDemoDayPhase(ev, now) !== "ENDED") return false;
        const ts = new Date(ev.scheduledAt).getTime();
        if (!Number.isFinite(ts) || now - ts > thirtyDaysMs) return false;
        return getUnmarkedCount(ev) > 0;
      })
      .sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());
  }, [allDemoDays, events, now]);

  const handleOpenUnmarkedAttendance = useCallback(async () => {
    const target = unmarkedEndedEvents[0];
    if (!target) return;
    setSelectedEventId(target.id);
    setViewTab("ATTENDEES");
    const detail = selectedEventDetail?.id === target.id ? selectedEventDetail : await loadEventDetail(target.id);
    if (detail) {
      setAttendanceDialogOpen(true);
    }
  }, [unmarkedEndedEvents, selectedEventDetail, loadEventDetail]);

  // Event handlers
  const handleSaveEvent = async (data: Partial<DemoDayEvent>) => {
    const saved = await saveDemoDay(data, editingEvent?.id);
    const notified = Number(saved?.changeNotification?.sent || 0);
    let assignedMsg = "";
    if (!editingEvent && saved?.id && pendingAssignRequestIds.length > 0) {
      try {
        const res = await assignDemoDayRequests(saved.id, pendingAssignRequestIds);
        if (res.assignedCount > 0) {
          assignedMsg = isEn
            ? ` — ${res.assignedCount} waiting request(s) assigned`
            : ` — وتم تحويل ${res.assignedCount} طلب انتظار إليها تلقائياً`;
        }
      } catch (assignErr: any) {
        toast.error(assignErr.message || (isEn ? "Event created, but request transfer failed" : "تم إنشاء الفعالية لكن تعذر تحويل الطلبات"));
      } finally {
        setPendingAssignRequestIds([]);
      }
    }
    toast.success(
      editingEvent
        ? (isEn
          ? `Event updated${notified ? ` — ${notified} registered attendees notified` : ""}`
          : `تم تحديث الفعالية${notified ? ` — تم إبلاغ ${notified} من المسجلين بالتغيير` : ""}`)
        : (isEn ? `Event scheduled${assignedMsg}` : `تم جدولة الفعالية بنجاح${assignedMsg}`)
    );
    await Promise.all([loadData(), loadRegistrations()]);
    if (editingEvent && selectedEventId === editingEvent.id) {
      loadEventDetail(editingEvent.id);
    }
  };

  const handleUpdateUnifiedFollowUp = async (
    kind: RegistrationKind,
    id: string,
    followUpStatus: RegistrationFollowUpStatus
  ) => {
    try {
      await updateRegistrationFollowUp(kind, id, followUpStatus);
      toast.success(isEn ? "Follow-up status updated" : "تم تحديث حالة المتابعة");
      await Promise.all([loadRegistrations(), loadData()]);
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to update follow-up status" : "فشل تحديث حالة المتابعة"));
    }
  };

  const handleDeleteWaitlistRequest = async (requestId: string) => {
    try {
      await deleteDemoDayRequest(requestId);
      toast.success(isEn ? "Request deleted" : "تم حذف الطلب");
      await loadRegistrations();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Delete failed" : "فشل حذف الطلب"));
    }
  };

  const handleCreateWaitlistRequest = async (payload: {
    studentName: string;
    phone: string;
    guardianName?: string;
    age?: number | null;
    locationPreference?: "ONLINE" | "OFFLINE" | "ANY";
    branchId?: string;
    notes?: string;
  }) => {
    try {
      const res = await createDemoDayRequest(payload);
      toast.success(
        res.message ||
          (isEn ? "Demo Day request saved" : "تم تسجيل طلب الديمو داي في قائمة الانتظار")
      );
      await loadRegistrations();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to create request" : "فشل تسجيل الطلب"));
      throw err;
    }
  };

  const confirmLeaveDistribution = useCallback(() => {
    if (viewTab !== "DISTRIBUTION_SETTINGS" || !distributionDirty) return true;
    return window.confirm(
      isEn ? "You have unsaved changes. Leave anyway?" : "فيه تغييرات غير محفوظة. تسيب الصفحة؟"
    );
  }, [viewTab, distributionDirty, isEn]);

  const openDistributionSettings = useCallback(() => {
    setViewTab("DISTRIBUTION_SETTINGS");
    const next = new URLSearchParams(searchParams);
    next.set("tab", "distribution-settings");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const handleAssignAssignee = async (kind: RegistrationKind, id: string, assignedToId: string | null) => {
    try {
      await assignRegistrationAssignee(kind, id, assignedToId);
      toast.success(isEn ? "Lead assignee updated" : "تم تحديث مسؤول المتابعة");
      await loadRegistrations();
    } catch (err: any) {
      toast.error(err.message || (isEn ? "Failed to update assignee" : "فشل تحديث مسؤول المتابعة"));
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
    const saved = await registerAttendee(eventId, attendeeData);
    if (saved?.alreadyRegistered) {
      toast.info(isEn ? `${saved.studentName} is already booked in this session` : `${saved.studentName} محجوز بالفعل في الفعالية دي`);
    } else {
      toast.success(isEn ? "Booking saved" : "تم الحجز");
    }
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

  const handleSaveAttendeeDetails = async (attendeeData: Partial<DemoDayAttendee>) => {
    if (!editingAttendee) return;
    await updateAttendeeDetails(editingAttendee.id, attendeeData);
    toast.success(isEn ? "Attendee details updated" : "تم تحديث بيانات الحاضر");
    if (selectedEventId) loadEventDetail(selectedEventId);
    await loadData();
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

  const formatWaTime = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(isEn ? "en-GB" : "ar-EG", { dateStyle: "short", timeStyle: "short" })
      : "";

  const waStatusLabel = (status: string | null) =>
    WA_STATUS_LABELS[String(status || "").toUpperCase()]?.[isEn ? "en" : "ar"] || status || "—";
  const waStatusTone = (status: string | null) =>
    WA_STATUS_LABELS[String(status || "").toUpperCase()]?.tone || "text-muted-foreground";
  const waEventLabel = (eventType: string) =>
    WA_EVENT_LABELS[eventType]?.[isEn ? "en" : "ar"] || eventType.replace("education_demo_day_", "");

  return (
    <div
      className={`w-full h-full min-h-0 flex-1 overflow-y-auto max-w-[1600px] mx-auto p-3.5 sm:p-5 lg:p-6 pb-24 sm:pb-12 space-y-4 sm:space-y-5 font-sans ${isEn ? "ltr" : "rtl"}`}
      dir={isEn ? "ltr" : "rtl"}
    >
      <EducationPageHeader
        tab="demo-day"
        actions={
          viewTab !== "CONFIRMATION" && viewTab !== "DISTRIBUTION_SETTINGS" ? (
          <>
          <button
            type="button"
            onClick={() => navigate("/admin/education/funnel?tab=templates")}
            aria-label={isEn ? "Open demo day WhatsApp templates" : "فتح قوالب رسائل الديمو داي"}
            title={isEn ? "WhatsApp templates & schedule" : "قوالب واتساب وجدول الإرسال"}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold border border-border bg-card text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <MessageCircle className="w-3.5 h-3.5 text-success" />
            <span className="hidden lg:inline">{isEn ? "WhatsApp templates" : "قوالب واتساب"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/education/funnel?tab=logs")}
            aria-label={isEn ? "Open WhatsApp send log" : "فتح سجل إرسال الواتساب"}
            title={isEn ? "WhatsApp send log" : "سجل إرسال رسائل الواتساب"}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold border border-border bg-card text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <ScrollText className="w-3.5 h-3.5 text-primary" />
            <span className="hidden lg:inline">{isEn ? "Send log" : "سجل الإرسال"}</span>
          </button>
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            aria-label={isEn ? "Report of the current view" : "تقرير البيانات المعروضة"}
            title={isEn ? "Report of the current view" : "تقرير البيانات المعروضة"}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold border border-border bg-card text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <BarChart3 className="w-3.5 h-3.5 text-primary" />
            <span className="hidden lg:inline">{isEn ? "Reports" : "التقارير"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              loadData();
              loadRegistrations();
            }}
            title={isEn ? "Refresh data" : "تحديث البيانات"}
            aria-label={isEn ? "Refresh data" : "تحديث البيانات"}
            className="grid place-items-center w-9 h-9 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingRegistrations ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            disabled={exportingExcel || loading || events.length === 0}
            onClick={() => handleExportExcel("ALL")}
            aria-label={isEn ? "Export to Excel" : "تصدير إلى شيت إكسل"}
            className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold border border-border bg-card text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 disabled:opacity-50"
          >
            <FileSpreadsheet className={`w-3.5 h-3.5 text-success ${exportingExcel ? "animate-pulse" : ""}`} />
            <span className="hidden lg:inline">{exportingExcel ? (isEn ? "Exporting…" : "جاري التصدير…") : (isEn ? "Export Excel" : "تصدير إكسل")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingAssignRequestIds([]);
              setEditingEvent(null);
              setEventModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEn ? "Add session" : "إضافة جلسة"}</span>
          </button>
          </>
          ) : null
        }
      />

          <div
            role="tablist"
            aria-label={isEn ? "Demo Day sections" : "أقسام الديمو داي"}
            className="flex max-w-full items-center gap-4 overflow-x-auto whitespace-nowrap border-b border-border/70 scrollbar-none"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === "EVENTS"}
              onClick={() => {
                if (!confirmLeaveDistribution()) return;
                setViewTab("EVENTS");
                if (searchParams.get("tab")) {
                  const next = new URLSearchParams(searchParams);
                  next.delete("tab");
                  setSearchParams(next, { replace: true });
                }
              }}
              className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
                viewTab === "EVENTS"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isEn ? "Sessions" : "الجلسات"}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === "REGISTRATIONS"}
              onClick={() => {
                if (!confirmLeaveDistribution()) return;
                setViewTab("REGISTRATIONS");
                const next = new URLSearchParams(searchParams);
                next.set("tab", "registrations");
                setSearchParams(next, { replace: true });
              }}
              className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
                viewTab === "REGISTRATIONS"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>{isEn ? "Bookings" : "الحجوزات"}</span>
              {(registrationsData?.counts?.demoRequests || 0) > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-warning text-white">
                  {registrationsData?.counts?.demoRequests}
                </span>
              ) : (registrationsData?.counts?.total || 0) > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-muted text-foreground">
                  {registrationsData?.counts?.total}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewTab === "CONFIRMATION"}
              onClick={() => {
                if (!confirmLeaveDistribution()) return;
                setViewTab("CONFIRMATION");
                const next = new URLSearchParams(searchParams);
                next.set("tab", "confirmation");
                setSearchParams(next, { replace: true });
              }}
              className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
                viewTab === "CONFIRMATION"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>{isEn ? "Distribution & Confirmation" : "التوزيع والتأكيد"}</span>
            </button>
            {distributionAccess.allowed ? (
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === "DISTRIBUTION_SETTINGS"}
                onClick={openDistributionSettings}
                className={`-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
                  viewTab === "DISTRIBUTION_SETTINGS"
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isEn ? "Distribution settings" : "إعدادات التوزيع"}</span>
              </button>
            ) : null}
          </div>

      {viewTab === "REGISTRATIONS" ? (
        <RegistrationsTrackingView
          data={registrationsData}
          loading={loadingRegistrations}
          demoDays={allDemoDays}
          branches={branches}
          distributionData={distributionData}
          onUpdateFollowUp={handleUpdateUnifiedFollowUp}
          onPlaced={() => void Promise.all([loadRegistrations(), loadData()])}
          onDeleteRequest={handleDeleteWaitlistRequest}
          onCreateRequest={handleCreateWaitlistRequest}
          onAssignAssignee={handleAssignAssignee}
          onQuickCreateDemoDay={(reqIds) => {
            setPendingAssignRequestIds(reqIds);
            setEditingEvent(null);
            setEventModalOpen(true);
          }}
          onOpenDemoDay={(demoDayId) => {
            setSelectedEventId(demoDayId);
            setViewTab("ATTENDEES");
          }}
          isEn={isEn}
        />
      ) : viewTab === "EVENTS" ? (
        <section className="rounded-xl border border-border/70 bg-card overflow-hidden">
          {/* Telemetry strip — one line of numbers, not five boxes */}
          <div className="flex items-stretch border-b border-border/60">
            {[
              { label: isEn ? "Sessions" : "الجلسات", value: stats.totalEvents },
              { label: isEn ? "Upcoming" : "قادمة", value: stats.upcomingEvents },
              { label: isEn ? "Registrants" : "مسجلين", value: stats.totalAttendees },
              { label: isEn ? "Attended" : "حضروا", value: stats.attendedCount },
              { label: isEn ? "Enrolled" : "مشترك", value: stats.convertedCount },
              { label: isEn ? "Conversion" : "التحويل", value: `${stats.conversionRate}%` },
            ].map((metric, index) => (
              <div
                key={metric.label}
                className={`items-baseline gap-1.5 px-3 py-2.5 whitespace-nowrap border-s border-border/60 first:border-s-0 sm:flex-1 sm:justify-center ${
                  index < 3 ? "flex flex-1 justify-center" : "hidden sm:flex"
                }`}
              >
                <span className="text-[11px] text-muted-foreground">{metric.label}</span>
                <span className="font-mono tabular-nums text-[13px] font-bold text-foreground">{metric.value}</span>
              </div>
            ))}
          </div>

          {/* Toolbar — search plus phase tabs; the native select is gone */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-3.5 py-2.5 border-b border-border/60">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-2.5 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? "Search sessions…" : "بحث في الجلسات…"}
                className="w-full h-9 bg-background border border-border rounded-lg ps-8 pe-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                aria-label={isEn ? "Search sessions" : "بحث في الجلسات"}
              />
            </div>

            <div
              role="group"
              aria-label={isEn ? "Filter by phase" : "تصفية حسب الحالة"}
              className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {[
                { key: "ALL", label: isEn ? "All" : "الكل" },
                { key: "LIVE", label: isEn ? "Live" : "جارية" },
                { key: "SCHEDULED", label: isEn ? "Upcoming" : "قادمة" },
                { key: "ENDED", label: isEn ? "Ended" : "منتهية" },
                { key: "UNSCHEDULED", label: isEn ? "No time" : "بدون موعد" },
                { key: "CANCELLED", label: isEn ? "Cancelled" : "ملغاة" },
              ].map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`shrink-0 h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      active
                        ? "border-primary/40 bg-primary/10 text-primary dark:text-primary"
                        : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {unmarkedEndedEvents.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-warning/30 bg-warning/10 text-xs">
              <span className="font-medium text-foreground truncate">
                {isEn
                  ? `${unmarkedEndedEvents.length} ended session(s) have unmarked attendees`
                  : `حضور ${unmarkedEndedEvents.length} من الفعاليات اللي خلصت لسه ما اتسجلش`}
              </span>
              <button
                type="button"
                onClick={handleOpenUnmarkedAttendance}
                className="shrink-0 inline-flex items-center gap-1.5 min-h-8 px-3 rounded-lg text-xs font-semibold bg-warning/20 text-foreground border border-warning/40 hover:bg-warning/30 active:scale-[0.97] transition-all"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-warning" />
                <span>{isEn ? "Record attendance" : "تسجيل الحضور"}</span>
              </button>
            </div>
          )}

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
        </section>
      ) : viewTab === "CONFIRMATION" ? (
        <Suspense fallback={<div className="h-48 w-full animate-pulse rounded-xl border border-border/70 bg-card" />}>
          <ConfirmationView isEn={isEn} />
        </Suspense>
      ) : viewTab === "DISTRIBUTION_SETTINGS" ? (
        distributionAccess.allowed ? (
          <Suspense fallback={<div className="h-48 w-full animate-pulse rounded-xl border border-border/70 bg-card" />}>
            <DistributionSettingsView isEn={isEn} branches={branches} onDirtyChange={setDistributionDirty} />
          </Suspense>
        ) : null
      ) : (
        <div className="space-y-4">
          {/* Active Event Banner — doubles as the page heading for the customers view */}
          {selectedEventDetail ? (
            <div className="p-3.5 rounded-xl bg-card border border-border/70 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setViewTab("EVENTS")}
                  aria-label={isEn ? "Back to Demo Day events" : "العودة إلى فعاليات الديمو"}
                  title={isEn ? "Back to events" : "العودة إلى فعاليات الديمو"}
                  className="shrink-0 grid place-items-center w-9 h-9 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                >
                  {isEn ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-foreground">
                      {selectedEventDetail.title}
                    </span>
                    <span className="inline-flex items-center rounded-full border border-border/70 px-2 py-0.5 text-[10px] font-medium text-foreground">
                      {formatEventTypeLabel(
                        selectedEventDetail.eventType,
                        selectedEventDetail.price,
                        isEn,
                        selectedEventDetail.agePrices,
                      )}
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
                      {selectedEventDetail.attendees.filter((a) => a.attendanceStatus !== "CANCELLED").length} / {selectedEventDetail.capacity} {isEn ? "seats" : "مقعد"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-1">
                    {selectedEventDetail.description || (isEn ? "Demo Day prospective student leads" : "قائمة الحضور والعملاء المحتملين لهذه الجلسة")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div
                  role="group"
                  aria-label={isEn ? "Reminder type" : "نوع التذكير"}
                  className="inline-flex items-center rounded-xl border border-border bg-background p-0.5"
                >
                  {(["24h", "2h"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setReminderType(option)}
                      aria-pressed={reminderType === option}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        reminderType === option
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option === "24h"
                        ? isEn ? "24h" : "قبل 24 ساعة"
                        : isEn ? "2h" : "قبل ساعتين"}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={broadcasting}
                  onClick={() => askBroadcast("reminder")}
                  aria-label={isEn ? "Broadcast WhatsApp Reminder" : "إرسال تذكير واتساب للمسجلين"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-success/30 bg-success/10 hover:bg-success/20 text-success dark:text-success transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50"
                >
                  <Bell className={`w-3.5 h-3.5 ${broadcasting ? "animate-pulse" : ""}`} />
                  <span>{broadcasting ? (isEn ? "Sending…" : "جاري الإرسال…") : (isEn ? "WhatsApp Reminder" : "إرسال تذكير واتساب")}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingLocation}
                  onClick={() => askBroadcast("location")}
                  aria-label={isEn ? "Send location link to confirmed attendees" : "إرسال لينك اللوكيشن للحضور المؤكدين"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-background hover:bg-muted text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 disabled:opacity-50"
                >
                  <MapPin className={`w-3.5 h-3.5 ${sendingLocation ? "animate-pulse" : ""}`} />
                  <span>{sendingLocation ? (isEn ? "Sending…" : "جاري الإرسال…") : (isEn ? "Location link" : "لينك اللوكيشن للمؤكدين")}</span>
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
                  disabled={exportingExcel}
                  onClick={() => handleExportExcel("EVENT")}
                  aria-label={isEn ? "Export attendees Excel" : "تصدير الحضور إلى شيت إكسل"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-success/30 bg-success/10 hover:bg-success/20 text-success active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 disabled:opacity-50"
                >
                  <FileSpreadsheet className={`w-3.5 h-3.5 ${exportingExcel ? "animate-pulse" : ""}`} />
                  <span>{exportingExcel ? (isEn ? "Exporting…" : "جاري التصدير…") : (isEn ? "Export Excel" : "تصدير إكسل")}</span>
                </button>
                {(selectedPhase === "ENDED" || selectedPhase === "LIVE") && (
                  <button
                    type="button"
                    onClick={() => setAttendanceDialogOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-success/10 text-success border border-success/30 hover:bg-success/20 active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>{isEn ? "Record attendance" : "تسجيل الحضور"}</span>
                  </button>
                )}
                {selectedPhase !== "ENDED" && selectedPhase !== "CANCELLED" && (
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
                )}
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

          {/* WhatsApp delivery — what actually went out for this session */}
          {selectedEventDetail && (
            <section className="rounded-xl border border-border/70 bg-card overflow-hidden">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <MessageCircle className="w-3.5 h-3.5 text-success" />
                  {isEn ? "WhatsApp messages" : "رسائل واتساب"}
                </span>
                {waLoading ? (
                  <span className="text-[11px] text-muted-foreground">{isEn ? "Loading…" : "جاري التحميل…"}</span>
                ) : waStatus ? (
                  <div className="flex items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground flex-wrap">
                    <span>
                      {isEn ? "Confirmed" : "تأكيدات"}{" "}
                      <b className="font-mono tabular-nums text-foreground">{waTotals.confirmations}</b>
                    </span>
                    <span>
                      {isEn ? "Reminders" : "تذكيرات"}{" "}
                      <b className="font-mono tabular-nums text-foreground">{waTotals.reminders}</b>
                    </span>
                    <span>
                      {isEn ? "Read" : "اتقرأت"}{" "}
                      <b className="font-mono tabular-nums text-foreground">{waTotals.read}</b>
                    </span>
                    {waTotals.failed > 0 && (
                      <span className="text-destructive">
                        {isEn ? "Failed" : "فشلت"}{" "}
                        <b className="font-mono tabular-nums">{waTotals.failed}</b>
                      </span>
                    )}
                    {waTotals.lastAt && (
                      <span className="tabular-nums">
                        {isEn ? "Last" : "آخر رسالة"} {formatWaTime(waTotals.lastAt)}
                      </span>
                    )}
                    <span className="tabular-nums">
                      {waStatus.guardiansCount} {isEn ? "guardians" : "ولي أمر"}
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] text-muted-foreground">{isEn ? "No data" : "لا توجد بيانات"}</span>
                )}
                <div className="ms-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate("/admin/education/funnel?tab=funnel")}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded"
                  >
                    {isEn ? "Funnel" : "التقارير"}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/admin/education/funnel?tab=logs")}
                    className="text-[11px] font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded"
                  >
                    {isEn ? "View log" : "عرض السجل"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaTestOpen((open) => !open)}
                    aria-expanded={waTestOpen}
                    className="text-[11px] font-semibold text-success hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded"
                  >
                    {isEn ? "Test message" : "رسالة تجريبية"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWaMessagesOpen((open) => !open)}
                    aria-expanded={waMessagesOpen}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 rounded"
                  >
                    {waMessagesOpen ? (isEn ? "Hide messages" : "إخفاء الرسائل") : isEn ? "Recent messages" : "آخر الرسائل"}
                  </button>
                </div>
              </div>

              {waLastFailure && (
                <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-destructive/30 bg-destructive/5 px-3.5 py-2 text-[11px]">
                  <span className="font-semibold text-destructive">{waLastFailure.title}</span>
                  <span className="text-foreground">{waLastFailure.description}</span>
                  {waLastFailure.actionUrl && (
                    <a href={waLastFailure.actionUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                      {waLastFailure.actionText}
                    </a>
                  )}
                </div>
              )}

              {waTestOpen && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-3.5 py-2.5">
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    value={waTestPhone}
                    onChange={(event) => setWaTestPhone(event.target.value)}
                    placeholder="01xxxxxxxxx"
                    aria-label={isEn ? "Test phone number" : "رقم الموبايل للاختبار"}
                    className="h-8 w-36 rounded-lg border border-border bg-background px-2 text-[11px] font-mono tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <select
                    value={waTestType}
                    onChange={(event) => setWaTestType(event.target.value)}
                    aria-label={isEn ? "Message type" : "نوع الرسالة"}
                    className="h-8 rounded-lg border border-border bg-background px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="registered">{isEn ? "Registration" : "تأكيد التسجيل"}</option>
                    <option value="24h">{isEn ? "24h reminder" : "تذكير 24 ساعة"}</option>
                    <option value="2h">{isEn ? "2h reminder" : "تذكير ساعتين"}</option>
                    <option value="feedback">{isEn ? "Attendance feedback" : "متابعة حضور"}</option>
                    <option value="no_show">{isEn ? "No-show follow-up" : "متابعة غياب"}</option>
                    <option value="updated">{isEn ? "Schedule change" : "تغيير موعد"}</option>
                    <option value="location">{isEn ? "Location link" : "لينك اللوكيشن"}</option>
                  </select>
                  <button
                    type="button"
                    disabled={waTestSending}
                    onClick={handleSendTestMessage}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[11px] font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
                  >
                    {waTestSending ? (isEn ? "Sending…" : "جاري الإرسال…") : isEn ? "Send test" : "إرسال تجريبي"}
                  </button>
                  <span className="text-[10px] text-muted-foreground">
                    {isEn ? "Sends a real WhatsApp message" : "بيبعت رسالة واتساب حقيقية"}
                  </span>
                </div>
              )}

              {(waPendingTemplates.length > 0 || waDisabledSchedule.length > 0) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-warning/30 bg-warning/10 px-3.5 py-2 text-[11px] text-warning">
                  {waPendingTemplates.length > 0 && (
                    <span>
                      {isEn ? "Not approved on Meta:" : "غير معتمد على ميتا:"}{" "}
                      {waPendingTemplates.map((tpl) => waEventLabel(tpl.eventType)).join("، ")}
                    </span>
                  )}
                  {waDisabledSchedule.length > 0 && (
                    <span>
                      {isEn ? "Auto notifications off:" : "إشعارات تلقائية متوقفة:"}{" "}
                      {waDisabledSchedule.map((row) => waEventLabel(row.eventType)).join("، ")}
                    </span>
                  )}
                </div>
              )}

              {waMessagesOpen && (
                <ul className="border-t border-border/60 divide-y divide-border/60">
                  {(waStatus?.recent || []).slice(0, 10).map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 px-3.5 py-2 text-[11px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-foreground">{row.studentName || "—"}</span>
                        <span className="shrink-0 text-muted-foreground">{waEventLabel(row.eventType)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className={waStatusTone(row.status)}>{waStatusLabel(row.status)}</span>
                        {row.at && (
                          <span className="font-mono tabular-nums text-muted-foreground">{formatWaTime(row.at)}</span>
                        )}
                      </span>
                    </li>
                  ))}
                  {!waStatus?.recent?.length && (
                    <li className="px-3.5 py-3 text-[11px] text-muted-foreground">
                      {isEn ? "No WhatsApp messages for this session yet." : "لسه مفيش رسائل واتساب اتبعتت للفعالية دي."}
                    </li>
                  )}
                </ul>
              )}
            </section>
          )}

          {/* Attendees Table */}
          <DemoDayAttendeesTable
            attendees={selectedEventDetail?.attendees || []}
            branches={branches}
            demoDays={allDemoDays}
            onUpdateStatus={handleUpdateAttendeeStatus}
            onEditAttendee={(att) => {
              setEditingAttendee(att);
              setEditAttendeeModalOpen(true);
            }}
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

      <ConfirmDialog
        open={Boolean(pendingBroadcast)}
        title={
          pendingBroadcast?.kind === "location"
            ? isEn ? "Send the location link" : "إرسال لينك اللوكيشن"
            : isEn ? "Send the reminder" : "إرسال التذكير"
        }
        content={
          isEn
            ? `A WhatsApp message will go to ${pendingBroadcast?.families ?? 0} families in ${selectedEventDetail?.title || ""}.`
            : `هتتبعت رسالة واتساب لـ ${pendingBroadcast?.families ?? 0} ولي أمر في ${selectedEventDetail?.title || ""}.`
        }
        confirmLabel={isEn ? "Send" : "إرسال"}
        cancelLabel={isEn ? "Cancel" : "إلغاء"}
        onCancel={() => setPendingBroadcast(null)}
        onConfirm={() => {
          const kind = pendingBroadcast?.kind;
          setPendingBroadcast(null);
          if (kind === "location") void handleBroadcastLocation();
          else if (kind === "reminder") void handleBroadcastReminder();
        }}
      />

      {/* Modals */}
      <DemoDayModal
        isOpen={eventModalOpen}
        onClose={() => {
          setEventModalOpen(false);
          setPendingAssignRequestIds([]);
        }}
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

      <EditAttendeeModal
        isOpen={editAttendeeModalOpen}
        attendee={editingAttendee}
        branches={branches}
        onClose={() => setEditAttendeeModalOpen(false)}
        onSave={handleSaveAttendeeDetails}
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

      <AttendanceDialog
        isOpen={attendanceDialogOpen}
        onClose={() => setAttendanceDialogOpen(false)}
        event={selectedEventDetail}
        onSaved={async () => {
          if (selectedEventId) await loadEventDetail(selectedEventId);
          await loadData();
        }}
        isEn={isEn}
      />

      <DemoDayReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        isEn={isEn}
        view={viewTab === "ATTENDEES" ? "ATTENDEES" : "EVENTS"}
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
