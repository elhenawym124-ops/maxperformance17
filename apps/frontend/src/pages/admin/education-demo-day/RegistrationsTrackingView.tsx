import React, { useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckSquare,
  Clock,
  Layers,
  MapPin,
  MessageCircle,
  Play,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import type {
  DemoDayEvent,
  DemoLeadDistributionResponse,
  DemoLeadDistributionSettings,
  DemoLeadDistributionStrategy,
  RegistrationFollowUpStatus,
  RegistrationKind,
  UnifiedRegistrationItem,
  UnifiedRegistrationsResponse,
} from "./types";
import { resolveDemoDayPhase } from "./lifecycle";

interface RegistrationsTrackingViewProps {
  data: UnifiedRegistrationsResponse | null;
  loading: boolean;
  demoDays: DemoDayEvent[];
  branches: Array<{ id: string; name: string }>;
  distributionData?: DemoLeadDistributionResponse | null;
  onUpdateFollowUp: (
    kind: RegistrationKind,
    id: string,
    status: RegistrationFollowUpStatus
  ) => Promise<void>;
  onAssignRequests: (demoDayId: string, requestIds: string[]) => Promise<void>;
  onDeleteRequest: (requestId: string) => Promise<void>;
  onCreateRequest: (payload: {
    studentName: string;
    phone: string;
    guardianName?: string;
    age?: number | null;
    locationPreference?: "ONLINE" | "OFFLINE" | "ANY";
    branchId?: string;
    notes?: string;
  }) => Promise<void>;
  onSaveDistributionSettings?: (patch: Partial<DemoLeadDistributionSettings>) => Promise<void>;
  onRunDistribution?: () => Promise<void>;
  onAssignAssignee?: (kind: RegistrationKind, id: string, assignedToId: string | null) => Promise<void>;
  onQuickCreateDemoDay: (requestIdsToAssign: string[]) => void;
  onOpenDemoDay?: (demoDayId: string) => void;
  isEn?: boolean;
}

const FOLLOW_UP_OPTIONS: Array<{
  value: RegistrationFollowUpStatus;
  labelAr: string;
  labelEn: string;
  badgeCls: string;
}> = [
  {
    value: "NEW",
    labelAr: "جديد",
    labelEn: "New",
    badgeCls: "bg-info/15 text-info border-info/30",
  },
  {
    value: "PHONE_CONFIRMED",
    labelAr: "تم التأكيد هاتفياً",
    labelEn: "Phone Confirmed",
    badgeCls: "bg-primary/15 text-primary border-primary/30",
  },
  {
    value: "ATTENDED",
    labelAr: "حضر",
    labelEn: "Attended",
    badgeCls: "bg-success/15 text-success border-success/30",
  },
  {
    value: "NO_SHOW",
    labelAr: "لم يحضر",
    labelEn: "No Show",
    badgeCls: "bg-destructive/15 text-destructive border-destructive/30",
  },
  {
    value: "CANCELLED",
    labelAr: "ملغي",
    labelEn: "Cancelled",
    badgeCls: "bg-muted text-muted-foreground border-border",
  },
];

function statusBadgeCls(status: RegistrationFollowUpStatus): string {
  return (
    FOLLOW_UP_OPTIONS.find((opt) => opt.value === status)?.badgeCls ||
    "bg-muted text-muted-foreground border-border"
  );
}

function formatShortDate(value?: string | null, isEn = false): string {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString(isEn ? "en-GB" : "ar-EG", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function openWhatsAppChat(phone: string, studentName: string, programName: string, isEn: boolean) {
  let clean = String(phone || "").replace(/[^\d]/g, "");
  if (clean.startsWith("01")) clean = "20" + clean.slice(1);
  if (!clean) return;
  const text = isEn
    ? `Hello, following up regarding ${studentName}'s registration for ${programName}.`
    : `أهلاً بحضرتك، بنتواصل معك بخصوص تسجيل ${studentName} في ${programName}.`;
  window.open(`https://wa.me/${clean}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

export function RegistrationsTrackingView({
  data,
  loading,
  demoDays,
  branches,
  distributionData = null,
  onUpdateFollowUp,
  onAssignRequests,
  onDeleteRequest,
  onCreateRequest,
  onSaveDistributionSettings,
  onRunDistribution,
  onAssignAssignee,
  onQuickCreateDemoDay,
  onOpenDemoDay,
  isEn = false,
}: RegistrationsTrackingViewProps) {
  const [kindFilter, setKindFilter] = useState<"ALL" | RegistrationKind>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RegistrationFollowUpStatus>("ALL");
  const [programFilter, setProgramFilter] = useState<string>("ALL");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [assignTargetEventId, setAssignTargetEventId] = useState<string>("");
  const [assigning, setAssigning] = useState<boolean>(false);
  const [updatingRowKey, setUpdatingRowKey] = useState<string | null>(null);
  const [updatingAssigneeKey, setUpdatingAssigneeKey] = useState<string | null>(null);

  // Auto lead distribution modal state
  const [distModalOpen, setDistModalOpen] = useState<boolean>(false);
  const [distEnabled, setDistEnabled] = useState<boolean>(false);
  const [distStrategy, setDistStrategy] = useState<DemoLeadDistributionStrategy>("ROUND_ROBIN");
  const [distUserIds, setDistUserIds] = useState<string[]>([]);
  const [distBranchUsers, setDistBranchUsers] = useState<Record<string, string[]>>({});
  const [distNotify, setDistNotify] = useState<boolean>(true);
  const [distSyncCustomer, setDistSyncCustomer] = useState<boolean>(true);
  const [savingDist, setSavingDist] = useState<boolean>(false);
  const [runningDist, setRunningDist] = useState<boolean>(false);

  // Quick add waitlist request modal state
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [reqStudentName, setReqStudentName] = useState<string>("");
  const [reqPhone, setReqPhone] = useState<string>("");
  const [reqGuardianName, setReqGuardianName] = useState<string>("");
  const [reqAge, setReqAge] = useState<string>("");
  const [reqLocationPref, setReqLocationPref] = useState<"ANY" | "OFFLINE" | "ONLINE">("ANY");
  const [reqBranchId, setReqBranchId] = useState<string>("");
  const [reqNotes, setReqNotes] = useState<string>("");
  const [creatingReq, setCreatingReq] = useState<boolean>(false);

  const counts = data?.counts || {
    total: 0,
    allRecords: 0,
    demoRequests: 0,
    demoBookings: 0,
    enrollments: 0,
    byStatus: { NEW: 0, PHONE_CONFIRMED: 0, ATTENDED: 0, NO_SHOW: 0, CANCELLED: 0 },
    upcomingDemoDaysCount: 0,
    assignedRequestsCount: 0,
  };

  const upcomingDemoDays = useMemo(() => {
    const now = new Date();
    return (demoDays || []).filter((evt) => {
      const phase = resolveDemoDayPhase(evt, now);
      return phase === "SCHEDULED" || phase === "LIVE";
    });
  }, [demoDays]);

  const allItems = data?.items || [];

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return allItems.filter((item) => {
      if (kindFilter !== "ALL" && item.kind !== kindFilter) return false;
      if (statusFilter !== "ALL" && item.followUpStatus !== statusFilter) return false;
      if (programFilter !== "ALL") {
        const needle = programFilter.toLowerCase();
        const hit =
          (item.programGroup || "").toLowerCase() === needle ||
          (item.programName || "").toLowerCase().includes(needle) ||
          (item.subjectName || "").toLowerCase().includes(needle);
        if (!hit) return false;
      }
      if (assigneeFilter !== "ALL") {
        if (assigneeFilter === "UNASSIGNED") {
          if (item.assignedToId) return false;
        } else if (item.assignedToId !== assigneeFilter) {
          return false;
        }
      }
      if (q) {
        const hay = [
          item.studentName,
          item.guardianName,
          item.phone,
          item.programName,
          item.branchName,
          item.notes,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const phoneDigits = String(item.phone || "").replace(/\D/g, "");
        if (!hay.includes(q) && !(qDigits && phoneDigits.includes(qDigits))) return false;
      }
      return true;
    });
  }, [allItems, kindFilter, statusFilter, programFilter, assigneeFilter, search]);

  const staffList = distributionData?.staff || [];
  const distConfig = distributionData?.config;

  const openDistributionModal = () => {
    setDistEnabled(Boolean(distConfig?.enabled));
    setDistStrategy(distConfig?.strategy || "ROUND_ROBIN");
    setDistUserIds(distConfig?.assigneeUserIds || []);
    setDistBranchUsers(distConfig?.branchAssignees || {});
    setDistNotify(distConfig?.notifyAssignee !== false);
    setDistSyncCustomer(distConfig?.syncCustomerOwner !== false);
    setDistModalOpen(true);
  };

  const toggleDistUser = (userId: string) => {
    setDistUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const toggleDistBranchUser = (branchId: string, userId: string) => {
    setDistBranchUsers((prev) => {
      const current = prev[branchId] || [];
      const nextList = current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId];
      const next = { ...prev };
      if (nextList.length) next[branchId] = nextList;
      else delete next[branchId];
      return next;
    });
  };

  const handleSaveDistribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveDistributionSettings) return;
    setSavingDist(true);
    try {
      await onSaveDistributionSettings({
        enabled: distEnabled,
        strategy: distStrategy,
        assigneeUserIds: distUserIds,
        branchAssignees: distBranchUsers,
        notifyAssignee: distNotify,
        syncCustomerOwner: distSyncCustomer,
      });
      setDistModalOpen(false);
    } finally {
      setSavingDist(false);
    }
  };

  const handleRunDistributionNow = async () => {
    if (!onRunDistribution) return;
    setRunningDist(true);
    try {
      await onRunDistribution();
    } finally {
      setRunningDist(false);
    }
  };

  const handleAssigneeChange = async (item: UnifiedRegistrationItem, nextUserId: string) => {
    if (!onAssignAssignee) return;
    setUpdatingAssigneeKey(item.rowKey);
    try {
      await onAssignAssignee(item.kind, item.id, nextUserId || null);
    } finally {
      setUpdatingAssigneeKey(null);
    }
  };

  const openWaitingRequestIds = useMemo(
    () =>
      allItems
        .filter((item) => item.kind === "DEMO_REQUEST" && item.followUpStatus !== "CANCELLED")
        .map((item) => item.id),
    [allItems]
  );

  const activeSelectedIds = useMemo(
    () => selectedRequestIds.filter((id) => openWaitingRequestIds.includes(id)),
    [selectedRequestIds, openWaitingRequestIds]
  );

  const toggleSelectRequest = (id: string) => {
    setSelectedRequestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisibleRequests = () => {
    const visibleReqIds = filteredItems
      .filter((item) => item.kind === "DEMO_REQUEST" && item.followUpStatus !== "CANCELLED")
      .map((item) => item.id);
    if (!visibleReqIds.length) return;
    const allChecked = visibleReqIds.every((id) => activeSelectedIds.includes(id));
    if (allChecked) {
      setSelectedRequestIds((prev) => prev.filter((id) => !visibleReqIds.includes(id)));
    } else {
      setSelectedRequestIds((prev) => Array.from(new Set([...prev, ...visibleReqIds])));
    }
  };

  const handleStatusChange = async (
    item: UnifiedRegistrationItem,
    nextStatus: RegistrationFollowUpStatus
  ) => {
    setUpdatingRowKey(item.rowKey);
    try {
      await onUpdateFollowUp(item.kind, item.id, nextStatus);
    } finally {
      setUpdatingRowKey(null);
    }
  };

  const handleAssignBatch = async (targetDemoDayId: string, ids: string[]) => {
    if (!targetDemoDayId || !ids.length) return;
    setAssigning(true);
    try {
      await onAssignRequests(targetDemoDayId, ids);
      setSelectedRequestIds((prev) => prev.filter((id) => !ids.includes(id)));
    } finally {
      setAssigning(false);
    }
  };

  const handleSubmitNewRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqStudentName.trim() || !reqPhone.trim()) return;
    setCreatingReq(true);
    try {
      await onCreateRequest({
        studentName: reqStudentName.trim(),
        phone: reqPhone.trim(),
        guardianName: reqGuardianName.trim() || undefined,
        age: reqAge.trim() ? Number(reqAge) : null,
        locationPreference: reqLocationPref,
        branchId: reqBranchId || undefined,
        notes: reqNotes.trim() || undefined,
      });
      setReqStudentName("");
      setReqPhone("");
      setReqGuardianName("");
      setReqAge("");
      setReqLocationPref("ANY");
      setReqBranchId("");
      setReqNotes("");
      setAddModalOpen(false);
    } finally {
      setCreatingReq(false);
    }
  };

  const kindLabel = (kind: RegistrationKind) => {
    if (kind === "DEMO_REQUEST") {
      return isEn ? "Demo Waitlist" : "طلب ديمو داي (انتظار)";
    }
    if (kind === "DEMO_BOOKING") {
      return isEn ? "Demo Booking" : "حجز ديمو داي";
    }
    return isEn ? "Package / Camp" : "تسجيل باقة / معسكر";
  };

  const kindBadgeCls = (kind: RegistrationKind) => {
    if (kind === "DEMO_REQUEST") return "bg-warning/15 text-warning border-warning/30";
    if (kind === "DEMO_BOOKING") return "bg-primary/15 text-primary border-primary/30";
    return "bg-success/15 text-success border-success/30";
  };

  const locationLabel = (item: UnifiedRegistrationItem) => {
    if (item.locationType === "ONLINE") return isEn ? "Online" : "أونلاين";
    if (item.branchName) return item.branchName;
    if (item.locationType === "OFFLINE") return isEn ? "In-center" : "حضوري";
    return isEn ? "Flexible" : "حضوري أو أونلاين";
  };

  return (
    <div className="space-y-4">
      {/* Actionable banner when waitlist requests accumulate or 0 upcoming Demo Days exist */}
      {(counts.demoRequests > 0 || counts.upcomingDemoDaysCount === 0) && (
        <div className="rounded-xl border border-warning/35 bg-warning/10 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="shrink-0 w-9 h-9 rounded-lg bg-warning/20 text-warning grid place-items-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <div className="text-xs sm:text-sm font-bold text-foreground">
                {counts.demoRequests > 0
                  ? isEn
                    ? `${counts.demoRequests} Demo Day waitlist request(s) ready to schedule`
                    : `لديك ${counts.demoRequests} طلب ديمو داي في قائمة الانتظار بانتظار تحديد موعد`
                  : isEn
                  ? "No upcoming Demo Day scheduled right now"
                  : "لا توجد فعاليات ديمو داي قادمة حالياً"}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {isEn
                  ? "Incoming parent requests are captured automatically. Create a quick Demo Day session right here and transfer waiting requests in one click."
                  : "أي عميل يطلب ديمو داي الآن يُسجّل طلبه تلقائياً هنا. يمكنك إنشاء فعالية ديمو داي سريعة فوراً وتحويل الطلبات المنتظرة إليها بنقرة واحدة."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() =>
                onQuickCreateDemoDay(
                  activeSelectedIds.length > 0 ? activeSelectedIds : openWaitingRequestIds
                )
              }
              className="inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>
                {activeSelectedIds.length > 0
                  ? isEn
                    ? `Quick Demo Day + assign (${activeSelectedIds.length})`
                    : `إنشاء ديمو داي سريع وتحويل (${activeSelectedIds.length})`
                  : counts.demoRequests > 0
                  ? isEn
                    ? `Quick Demo Day + assign all (${counts.demoRequests})`
                    : `إنشاء ديمو داي سريع وتحويل (${counts.demoRequests})`
                  : isEn
                  ? "Quick create Demo Day"
                  : "إنشاء ديمو داي سريع"}
              </span>
            </button>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-border/70 bg-card overflow-hidden">
        {/* KPI Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-x divide-y sm:divide-y-0 border-b border-border/60">
          {[
            { label: isEn ? "Total Active" : "إجمالي المسجلين", value: counts.total, tone: "text-foreground" },
            { label: isEn ? "Waitlist" : "طلبات انتظار", value: counts.demoRequests, tone: "text-warning" },
            { label: isEn ? "Demo Bookings" : "حجوزات ديمو", value: counts.demoBookings, tone: "text-primary" },
            { label: isEn ? "Packages / Camps" : "تسجيلات الباقات", value: counts.enrollments, tone: "text-success" },
            { label: isEn ? "New" : "جديد", value: counts.byStatus.NEW || 0, tone: "text-info" },
            { label: isEn ? "Phone Confirmed" : "تأكيد هاتفي", value: counts.byStatus.PHONE_CONFIRMED || 0, tone: "text-primary" },
            { label: isEn ? "Attended" : "حضر", value: counts.byStatus.ATTENDED || 0, tone: "text-success" },
            { label: isEn ? "No Show" : "لم يحضر", value: counts.byStatus.NO_SHOW || 0, tone: "text-destructive" },
          ].map((metric) => (
            <div key={metric.label} className="px-3 py-2.5 flex flex-col items-center justify-center gap-0.5 text-center border-border/60">
              <span className="text-[10px] text-muted-foreground">{metric.label}</span>
              <span className={`font-mono tabular-nums text-sm font-bold ${metric.tone}`}>
                {metric.value}
              </span>
            </div>
          ))}
        </div>

        {/* Filters Toolbar */}
        <div className="p-3.5 border-b border-border/60 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-2.5 text-muted-foreground" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isEn ? "Search student, parent, phone…" : "بحث بالاسم أو الهاتف أو الباقة…"}
                  aria-label={isEn ? "Search registrations" : "بحث في التسجيلات"}
                  className="w-full h-9 bg-background border border-border rounded-lg ps-8 pe-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Program / Camp / Event Dropdown */}
              <select
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
                aria-label={isEn ? "Filter by program or camp" : "تصفية حسب البرنامج أو المعسكر"}
                className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary max-w-[230px]"
              >
                <option value="ALL">
                  {isEn ? "All programs & camps" : "كل البرامج والفعاليات (الكل)"}
                </option>
                {(data?.programs || []).map((prog) => (
                  <option key={`${prog.kind}:${prog.name}`} value={prog.name}>
                    {prog.name} ({prog.count})
                  </option>
                ))}
              </select>

              {staffList.length > 0 && (
                <select
                  value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}
                  aria-label={isEn ? "Filter by assignee" : "تصفية حسب مسؤول المتابعة"}
                  className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary max-w-[200px]"
                >
                  <option value="ALL">{isEn ? "All assignees" : "كل المسؤولين"}</option>
                  <option value="UNASSIGNED">{isEn ? "Unassigned only" : "غير معيّن فقط"}</option>
                  {staffList.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.name} ({rep.activeLoad})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {onSaveDistributionSettings && (
                <button
                  type="button"
                  onClick={openDistributionModal}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                    distConfig?.enabled
                      ? "border-success/40 bg-success/10 text-success hover:bg-success/20"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>
                    {distConfig?.enabled
                      ? isEn
                        ? "Auto-Distribute: ON"
                        : "التوزيع التلقائي: مفعّل"
                      : isEn
                      ? "Auto Lead Distribution"
                      : "التوزيع التلقائي للـ Leads"}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold border border-border bg-background text-foreground hover:bg-muted transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 text-warning" />
                <span>{isEn ? "Add Waitlist Request" : "إضافة طلب انتظار"}</span>
              </button>
              <button
                type="button"
                onClick={() => onQuickCreateDemoDay(activeSelectedIds)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isEn ? "Quick Demo Day" : "فعالية ديمو داي سريعة"}</span>
              </button>
            </div>
          </div>

          {/* Kind + Status Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 flex-wrap" role="group" aria-label={isEn ? "Filter by type" : "تصفية حسب النوع"}>
              {(
                [
                  { key: "ALL", label: isEn ? `All (${counts.allRecords})` : `الكل (${counts.allRecords})` },
                  { key: "DEMO_REQUEST", label: isEn ? `Waitlist (${counts.demoRequests})` : `طلبات انتظار (${counts.demoRequests})` },
                  { key: "DEMO_BOOKING", label: isEn ? `Demo Day (${counts.demoBookings})` : `حجوزات الديمو (${counts.demoBookings})` },
                  { key: "ENROLLMENT", label: isEn ? `Packages / Camps (${counts.enrollments})` : `الباقات والمعسكرات (${counts.enrollments})` },
                ] as const
              ).map((tab) => {
                const active = kindFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setKindFilter(tab.key)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 flex-wrap" role="group" aria-label={isEn ? "Filter by follow-up status" : "تصفية حسب حالة المتابعة"}>
              <button
                type="button"
                aria-pressed={statusFilter === "ALL"}
                onClick={() => setStatusFilter("ALL")}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                  statusFilter === "ALL"
                    ? "border-border bg-muted text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-muted"
                }`}
              >
                {isEn ? "All statuses" : "كل الحالات"}
              </button>
              {FOLLOW_UP_OPTIONS.filter((opt) => opt.value !== "CANCELLED").map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(opt.value)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? opt.badgeCls
                        : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {isEn ? opt.labelEn : opt.labelAr}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Batch Assignment Bar for selected waitlist requests */}
          {activeSelectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <CheckSquare className="w-4 h-4 text-primary" />
                <span>
                  {isEn
                    ? `${activeSelectedIds.length} waiting request(s) selected`
                    : `تم تحديد ${activeSelectedIds.length} طلب انتظار`}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {upcomingDemoDays.length > 0 && (
                  <>
                    <select
                      value={assignTargetEventId}
                      onChange={(e) => setAssignTargetEventId(e.target.value)}
                      aria-label={isEn ? "Target Demo Day" : "فعالية الديمو داي المستهدفة"}
                      className="h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="">
                        {isEn ? "Choose an existing Demo Day…" : "اختر فعالية ديمو داي قائمة…"}
                      </option>
                      {upcomingDemoDays.map((evt) => (
                        <option key={evt.id} value={evt.id}>
                          {evt.title} ({formatShortDate(evt.scheduledAt, isEn)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!assignTargetEventId || assigning}
                      onClick={() => handleAssignBatch(assignTargetEventId, activeSelectedIds)}
                      className="h-8 px-3 rounded-lg text-xs font-bold bg-success text-white hover:bg-success/90 disabled:opacity-50"
                    >
                      {assigning
                        ? isEn
                          ? "Assigning…"
                          : "جاري التحويل…"
                        : isEn
                        ? "Assign to Event"
                        : "تحويل للفعالية"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onQuickCreateDemoDay(activeSelectedIds)}
                  className="h-8 px-3 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {isEn ? "Create New Event & Assign" : "إنشاء فعالية جديدة وتحويل المحدد"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Table Content */}
        {loading && !data ? (
          <div className="p-10 text-center text-xs text-muted-foreground">
            {isEn ? "Loading registrations…" : "جاري تحميل سجل التسجيلات…"}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
              <Users className="w-5 h-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground">
              {isEn
                ? "No registrations match the current filters."
                : "لا توجد تسجيلات مطابقة للفلتر الحالي."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
                <tr>
                  <th className="py-2.5 px-3 text-start w-8">
                    <input
                      type="checkbox"
                      aria-label={isEn ? "Select all waiting requests" : "تحديد كل طلبات الانتظار"}
                      checked={
                        filteredItems.some((i) => i.kind === "DEMO_REQUEST" && i.followUpStatus !== "CANCELLED") &&
                        filteredItems
                          .filter((i) => i.kind === "DEMO_REQUEST" && i.followUpStatus !== "CANCELLED")
                          .every((i) => activeSelectedIds.includes(i.id))
                      }
                      onChange={toggleSelectAllVisibleRequests}
                      className="rounded border-border"
                    />
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Student & Parent" : "الطالب وولي الأمر"}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Type & Program" : "النوع والبرنامج / الباقة"}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Branch / Mode" : "الفرع / الحضور"}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Assignee" : "مسؤول المتابعة"}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Follow-up Status" : "حالة المتابعة"}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{isEn ? "Registered At" : "تاريخ التسجيل"}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{isEn ? "Actions" : "إجراءات"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredItems.map((item) => {
                  const isRequest = item.kind === "DEMO_REQUEST";
                  const isChecked = isRequest && activeSelectedIds.includes(item.id);
                  return (
                    <tr key={item.rowKey} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        {isRequest && item.followUpStatus !== "CANCELLED" ? (
                          <input
                            type="checkbox"
                            aria-label={`${isEn ? "Select" : "تحديد"} ${item.studentName}`}
                            checked={isChecked}
                            onChange={() => toggleSelectRequest(item.id)}
                            className="mt-1 rounded border-border"
                          />
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                          <span>{item.studentName || "—"}</span>
                          {item.age ? (
                            <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono text-muted-foreground">
                              {item.age} {isEn ? "yrs" : "سنة"}
                            </span>
                          ) : null}
                        </div>
                        {item.guardianName && item.guardianName !== item.studentName && (
                          <div className="text-[11px] text-muted-foreground">{item.guardianName}</div>
                        )}
                        {item.phone && (
                          <div className="text-[11px] font-mono tabular-nums text-muted-foreground" dir="ltr">
                            {item.phone}
                          </div>
                        )}
                        {item.notes && (
                          <div className="text-[10px] text-muted-foreground line-clamp-1 mt-0.5">
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${kindBadgeCls(
                            item.kind
                          )}`}
                        >
                          {item.kind === "DEMO_REQUEST" ? (
                            <Clock className="w-3 h-3" />
                          ) : item.kind === "ENROLLMENT" ? (
                            <Layers className="w-3 h-3" />
                          ) : (
                            <Users className="w-3 h-3" />
                          )}
                          {kindLabel(item.kind)}
                        </span>
                        <div className="font-semibold text-foreground">
                          {item.demoDayId && onOpenDemoDay ? (
                            <button
                              type="button"
                              onClick={() => onOpenDemoDay(item.demoDayId!)}
                              className="hover:underline text-start text-primary"
                            >
                              {item.programName}
                            </button>
                          ) : (
                            item.programName
                          )}
                        </div>
                        {item.kind === "ENROLLMENT" && item.finalAmount != null && (
                          <div className="text-[10px] text-muted-foreground font-mono tabular-nums">
                            {isEn ? "Paid" : "مدفوع"}: {Number(item.amountPaid || 0).toLocaleString()} /{" "}
                            {Number(item.finalAmount || 0).toLocaleString()} {isEn ? "EGP" : "ج.م"}
                          </div>
                        )}
                        {item.scheduledAt && (
                          <div className="text-[10px] text-muted-foreground tabular-nums">
                            {formatShortDate(item.scheduledAt, isEn)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <span className="inline-flex items-center gap-1 text-[11px] text-foreground">
                          {item.locationType === "ONLINE" ? (
                            <Video className="w-3.5 h-3.5 text-info" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                          )}
                          {locationLabel(item)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        {item.kind === "ENROLLMENT" ? (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        ) : onAssignAssignee && staffList.length > 0 ? (
                          <select
                            aria-label={`${isEn ? "Assignee for" : "مسؤول متابعة"} ${item.studentName}`}
                            value={item.assignedToId || ""}
                            disabled={updatingAssigneeKey === item.rowKey}
                            onChange={(e) => handleAssigneeChange(item, e.target.value)}
                            className="h-8 max-w-[150px] rounded-lg border border-border bg-background px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            <option value="">{isEn ? "Unassigned" : "غير معيّن"}</option>
                            {staffList.map((rep) => (
                              <option key={rep.id} value={rep.id}>
                                {rep.name}
                              </option>
                            ))}
                          </select>
                        ) : item.assignedToName ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary border border-primary/20">
                            <UserCheck className="w-3 h-3" />
                            {item.assignedToName}
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {isEn ? "Unassigned" : "غير معيّن"}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <select
                          aria-label={`${isEn ? "Follow-up status for" : "حالة متابعة"} ${item.studentName}`}
                          value={item.followUpStatus}
                          disabled={updatingRowKey === item.rowKey}
                          onChange={(e) =>
                            handleStatusChange(item, e.target.value as RegistrationFollowUpStatus)
                          }
                          className={`h-8 rounded-lg border px-2 text-[11px] font-semibold focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer ${statusBadgeCls(
                            item.followUpStatus
                          )}`}
                        >
                          {FOLLOW_UP_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value} className="bg-card text-foreground">
                              {isEn ? opt.labelEn : opt.labelAr}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 align-top text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatShortDate(item.createdAt, isEn)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-end">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {item.phone && (
                            <button
                              type="button"
                              onClick={() =>
                                openWhatsAppChat(item.phone, item.studentName, item.programName, isEn)
                              }
                              title={isEn ? "Contact on WhatsApp" : "تواصل عبر واتساب"}
                              aria-label={isEn ? "Contact on WhatsApp" : "تواصل عبر واتساب"}
                              className="grid place-items-center w-8 h-8 rounded-lg border border-success/30 bg-success/10 text-success hover:bg-success/20 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isRequest && item.followUpStatus !== "CANCELLED" && (
                            <button
                              type="button"
                              onClick={() => onQuickCreateDemoDay([item.id])}
                              title={isEn ? "Schedule Demo Day for this request" : "إنشاء ديمو داي لهذا الطلب"}
                              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-semibold transition-colors"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">{isEn ? "Schedule" : "جدولة"}</span>
                            </button>
                          )}
                          {isRequest && (
                            <button
                              type="button"
                              onClick={() => onDeleteRequest(item.id)}
                              title={isEn ? "Delete request" : "حذف الطلب"}
                              aria-label={isEn ? "Delete request" : "حذف الطلب"}
                              className="grid place-items-center w-8 h-8 rounded-lg border border-border text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Manual Add Demo Day Waitlist Request Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAddModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitNewRequest}
            onClick={(e) => e.stopPropagation()}
            dir={isEn ? "ltr" : "rtl"}
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-xl p-4 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
              <h3 className="text-sm font-bold text-foreground">
                {isEn ? "Add Demo Day Waitlist Request" : "إضافة طلب ديمو داي (قائمة انتظار)"}
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Child Name *" : "اسم الطفل *"}
                </label>
                <input
                  required
                  value={reqStudentName}
                  onChange={(e) => setReqStudentName(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                  placeholder={isEn ? "e.g. Adam Ahmed" : "مثال: آدم أحمد"}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Parent Phone *" : "رقم ولي الأمر *"}
                </label>
                <input
                  required
                  dir="ltr"
                  value={reqPhone}
                  onChange={(e) => setReqPhone(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-mono"
                  placeholder="01xxxxxxxxx"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Parent Name" : "اسم ولي الأمر"}
                </label>
                <input
                  value={reqGuardianName}
                  onChange={(e) => setReqGuardianName(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Child Age" : "سن الطفل"}
                </label>
                <input
                  type="number"
                  min={3}
                  max={99}
                  value={reqAge}
                  onChange={(e) => setReqAge(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Attendance Mode" : "تفضيل الحضور"}
                </label>
                <select
                  value={reqLocationPref}
                  onChange={(e) => setReqLocationPref(e.target.value as "ANY" | "OFFLINE" | "ONLINE")}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="ANY">{isEn ? "In-center or Online" : "حضوري أو أونلاين"}</option>
                  <option value="OFFLINE">{isEn ? "In-center (Branch)" : "حضوري داخل المركز"}</option>
                  <option value="ONLINE">{isEn ? "Online" : "أونلاين"}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  {isEn ? "Preferred Branch" : "الفرع المفضل"}
                </label>
                <select
                  value={reqBranchId}
                  onChange={(e) => setReqBranchId(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="">{isEn ? "Not specified" : "غير محدد"}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">
                {isEn ? "Notes" : "ملاحظات (أيام مفضلة مثلاً)"}
              </label>
              <textarea
                rows={2}
                value={reqNotes}
                onChange={(e) => setReqNotes(e.target.value)}
                className="w-full rounded-lg border border-border bg-background p-2 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="h-9 px-3 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:bg-muted"
              >
                {isEn ? "Cancel" : "إلغاء"}
              </button>
              <button
                type="submit"
                disabled={creatingReq}
                className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-50"
              >
                {creatingReq
                  ? isEn
                    ? "Saving…"
                    : "جاري الحفظ…"
                  : isEn
                  ? "Save Request"
                  : "حفظ الطلب"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Auto Lead Distribution Settings Modal */}
      {distModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDistModalOpen(false)}
        >
          <form
            onSubmit={handleSaveDistribution}
            onClick={(e) => e.stopPropagation()}
            dir={isEn ? "ltr" : "rtl"}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card shadow-xl p-4 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  {isEn ? "Demo Day Auto Lead Distribution" : "إعدادات التوزيع التلقائي للـ Leads في الديمو داي"}
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  {isEn
                    ? "Automatically assign incoming Demo Day bookings and waitlist requests across your team or branches."
                    : "توزيع الحجوزات وطلبات الانتظار الواردة تلقائياً على فريق المبيعات أو حسب الفرع مع إشعار فوري للمسؤول وربط الـ CRM."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDistModalOpen(false)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 p-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={distEnabled}
                  onChange={(e) => setDistEnabled(e.target.checked)}
                  className="rounded border-border"
                />
                <span>{isEn ? "Enable automatic lead distribution" : "تفعيل التوزيع التلقائي للـ Leads الجدد"}</span>
              </label>

              {onRunDistribution && (
                <button
                  type="button"
                  disabled={runningDist || (distUserIds.length === 0 && Object.keys(distBranchUsers).length === 0)}
                  onClick={handleRunDistributionNow}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>
                    {runningDist
                      ? isEn
                        ? "Distributing…"
                        : "جاري التوزيع…"
                      : isEn
                      ? `Distribute Unassigned (${distributionData?.unassignedCount ?? 0})`
                      : `توزيع غير المعيّنين الآن (${distributionData?.unassignedCount ?? 0})`}
                  </span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  {isEn ? "Distribution Strategy" : "آلية التوزيع"}
                </label>
                <select
                  value={distStrategy}
                  onChange={(e) => setDistStrategy(e.target.value as DemoLeadDistributionStrategy)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                >
                  <option value="ROUND_ROBIN">{isEn ? "Round Robin (Balanced turn)" : "توزيع دوري بالتناوب (Round Robin)"}</option>
                  <option value="LEAST_LOAD">{isEn ? "Least Active Load" : "الأقل حملاً (Least Load)"}</option>
                  <option value="BRANCH_ROUND_ROBIN">{isEn ? "Branch-based + Round Robin" : "حسب الفرع مع التناوب (Branch Round Robin)"}</option>
                </select>
              </div>

              <div className="flex flex-col justify-end gap-1.5 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={distNotify}
                    onChange={(e) => setDistNotify(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span>{isEn ? "Notify assigned staff immediately" : "إشعار الموظف فوراً عند الإسناد"}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={distSyncCustomer}
                    onChange={(e) => setDistSyncCustomer(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span>{isEn ? "Sync CRM Customer Owner" : "تحديث مسؤول العميل في الـ CRM تلقائياً"}</span>
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  {isEn ? `Default Sales / Follow-up Pool (${distUserIds.length} selected)` : `قائمة الفريق الافتراضية (${distUserIds.length} محدد)`}
                </label>
                {staffList.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDistUserIds(distUserIds.length === staffList.length ? [] : staffList.map((s) => s.id))
                    }
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    {distUserIds.length === staffList.length
                      ? isEn
                        ? "Clear all"
                        : "إلغاء الكل"
                      : isEn
                      ? "Select all"
                      : "تحديد الكل"}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto rounded-xl border border-border/70 p-2.5 bg-background">
                {staffList.length === 0 ? (
                  <div className="col-span-2 text-xs text-muted-foreground py-3 text-center">
                    {isEn ? "No active staff members found." : "لا يوجد موظفون نشطون في الشركة حالياً."}
                  </div>
                ) : (
                  staffList.map((rep) => (
                    <label
                      key={rep.id}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/50 cursor-pointer text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={distUserIds.includes(rep.id)}
                          onChange={() => toggleDistUser(rep.id)}
                          className="rounded border-border"
                        />
                        <span className="truncate font-medium text-foreground">{rep.name}</span>
                      </span>
                      <span className="shrink-0 text-[10px] font-mono text-muted-foreground">
                        {rep.activeLoad} {isEn ? "active" : "نشط"}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            {distStrategy === "BRANCH_ROUND_ROBIN" && branches.length > 0 && (
              <div className="space-y-2 border-t border-border/70 pt-3">
                <div className="text-xs font-semibold text-foreground">
                  {isEn ? "Per-Branch Assignee Pools (falls back to default pool if empty)" : "تخصيص الفريق لكل فرع (يعود للقائمة الافتراضية إذا ترك فارغاً)"}
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {branches.map((br) => {
                    const selectedForBranch = distBranchUsers[br.id] || [];
                    return (
                      <div key={br.id} className="rounded-xl border border-border/70 p-2.5 space-y-1.5">
                        <div className="text-xs font-bold text-foreground">
                          {br.name} ({selectedForBranch.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {staffList.map((rep) => {
                            const checked = selectedForBranch.includes(rep.id);
                            return (
                              <label
                                key={`${br.id}:${rep.id}`}
                                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                                  checked
                                    ? "border-primary/40 bg-primary/10 text-primary font-semibold"
                                    : "border-border bg-background text-muted-foreground"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDistBranchUser(br.id, rep.id)}
                                  className="rounded border-border"
                                />
                                <span>{rep.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
              <button
                type="button"
                onClick={() => setDistModalOpen(false)}
                className="h-9 px-3 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:bg-muted"
              >
                {isEn ? "Cancel" : "إلغاء"}
              </button>
              <button
                type="submit"
                disabled={savingDist}
                className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 disabled:opacity-50"
              >
                {savingDist
                  ? isEn
                    ? "Saving…"
                    : "جاري الحفظ…"
                  : isEn
                  ? "Save & Approve"
                  : "حفظ واعتماد"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
