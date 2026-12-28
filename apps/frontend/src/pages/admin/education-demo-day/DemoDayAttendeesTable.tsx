import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import {
  Users,
  MessageSquare,
  UserCheck,
  Trash2,
  CheckCircle2,
  Info,
  ExternalLink,
  X,
  Sparkles,
  ChevronDown,
  CalendarDays,
  Pencil,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { DemoDayEvent, DemoDayAttendee, DemoDayAttendeeFilters } from "./types";
import { registrationDayKey, registrationWeekday } from "./dates";
import { cleanNotes, normalizeAttendanceStatus } from "./helpers";
import { resolveDemoDayPhase } from "./lifecycle";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";

interface DemoDayAttendeesTableProps {
  attendees: DemoDayAttendee[];
  branches?: Array<{ id: string; name: string }>;
  demoDays?: DemoDayEvent[];
  onUpdateStatus: (attendeeId: string, update: { attendanceStatus?: string; conversionStatus?: string; notes?: string; branchId?: string }) => Promise<void>;
  onEditAttendee?: (attendee: DemoDayAttendee) => void;
  onMoveDemoDay?: (attendeeId: string, demoDayId: string) => Promise<void>;
  onConvertLead: (attendee: DemoDayAttendee) => void;
  onDeleteAttendee: (attendeeId: string) => Promise<void>;
  onFilteredChange?: (rows: DemoDayAttendee[], filters: DemoDayAttendeeFilters) => void;
  isEn?: boolean;
}

export function resolveAttendeeAttribution(att: DemoDayAttendee) {
  let channel = att.sourceChannel || null;
  let campaign = att.campaignName || null;
  let adId = att.adRef || null;
  let postId = att.postRef || null;
  let sourceRaw = att.sourceRaw || null;
  let landingUrl = att.landingUrl || null;

  // Fallback to legacy [ATTR: ...] tag inside notes if columns are null
  if ((!channel || !campaign) && att.notes && att.notes.includes("[ATTR:")) {
    try {
      const match = att.notes.match(/\[ATTR:\s*({.*?})\]/);
      if (match && match[1]) {
        const parsed = JSON.parse(match[1]);
        if (!channel && parsed.source) channel = String(parsed.source).toUpperCase();
        if (!campaign && parsed.campaign) campaign = parsed.campaign;
        if (!adId && parsed.adId) adId = parsed.adId;
        if (!postId && parsed.postId) postId = parsed.postId;
      }
    } catch (_) {}
  }

  if (!channel) {
    if (att.leadSource) {
      channel = att.leadSource.toUpperCase();
    } else {
      channel = "OTHER";
    }
  }

  if (!campaign) {
    campaign = channel === "WEBSITE" ? "الموقع ولاندينج بيج" : channel === "WHATSAPP" ? "محادثات الواتساب" : "حملة عامة";
  }

  return {
    channel,
    campaign,
    adId,
    postId,
    sourceRaw,
    landingUrl,
  };
}

export function resolveRegisteredBy(att: DemoDayAttendee) {
  let type = att.registeredByType ? String(att.registeredByType).toUpperCase() : null;
  const name = att.registeredByName || null;
  const userId = att.registeredByUserId || null;

  if (!type) {
    if (att.notes?.includes("تسجيل ذاتي") || att.notes?.includes("الموقع العام") || att.sourceChannel === "WEBSITE") {
      type = "SELF";
    } else {
      type = "SELF";
    }
  }

  return {
    type,
    name,
    userId,
  };
}

const CHANNEL_LABELS: Record<string, [string, string]> = {
  WHATSAPP: ["واتساب", "WhatsApp"],
  FACEBOOK: ["فيسبوك", "Facebook"],
  INSTAGRAM: ["إنستجرام", "Instagram"],
  MESSENGER: ["ماسنجر", "Messenger"],
  WEBSITE: ["الموقع", "Website"],
  PHONE: ["هاتف", "Phone"],
  WALK_IN: ["حضور مباشر", "Walk-in"],
  REFERRAL: ["ترشيح", "Referral"],
};
const channelLabel = (channel: string, isEn: boolean) => CHANNEL_LABELS[channel]?.[isEn ? 1 : 0] || (isEn ? "Other" : "أخرى");

const REGISTRAR_LABELS: Record<string, [string, string]> = {
  SELF: ["العميل نفسه", "Customer"],
  EMPLOYEE: ["موظف", "Employee"],
  IMPORT: ["استيراد", "Import"],
  API: ["الوكيل أو تكامل خارجي", "Agent or integration"],
};
const registrarLabel = (type: string, isEn: boolean) => REGISTRAR_LABELS[type]?.[isEn ? 1 : 0] || type || "-";

const EMPTY_BRANCHES: Array<{ id: string; name: string }> = [];

export function DemoDayAttendeesTable({
  attendees,
  branches = EMPTY_BRANCHES,
  demoDays = [],
  onUpdateStatus,
  onEditAttendee,
  onMoveDemoDay,
  onConvertLead,
  onDeleteAttendee,
  onFilteredChange,
  isEn = false,
}: DemoDayAttendeesTableProps) {
  const [pendingDelete, setPendingDelete] = useState<DemoDayAttendee | null>(null);
  const [selectedDetailAttendee, setSelectedDetailAttendee] = useState<DemoDayAttendee | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [channelFilter, setChannelFilter] = useState<string>("ALL");
  const [regTypeFilter, setRegTypeFilter] = useState<string>("ALL");
  const [attendanceFilter, setAttendanceFilter] = useState<string>("ALL");
  const [leadStatusFilter, setLeadStatusFilter] = useState<string>("ALL");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [dayFilter, setDayFilter] = useState<string>("ALL");

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    channelFilter !== "ALL" ||
    regTypeFilter !== "ALL" ||
    attendanceFilter !== "ALL" ||
    leadStatusFilter !== "ALL" ||
    branchFilter !== "ALL" ||
    dayFilter !== "ALL";

  const resetFilters = () => {
    setSearchQuery("");
    setChannelFilter("ALL");
    setRegTypeFilter("ALL");
    setAttendanceFilter("ALL");
    setLeadStatusFilter("ALL");
    setBranchFilter("ALL");
    setDayFilter("ALL");
  };

  // Registration days present in this event, newest first, for the day filter.
  const registrationDays = useMemo(() => {
    const keys = new Set<string>();
    for (const att of attendees) {
      const key = registrationDayKey(att.createdAt);
      if (key) keys.add(key);
    }
    return Array.from(keys).sort((a, b) => (a < b ? 1 : -1));
  }, [attendees]);

  // A filter with one possible answer is noise, so each lists only what this event has.
  const present = useMemo(() => {
    const branchIds = new Set(attendees.map((att) => att.branchId || att.branch?.id));
    return {
      branches: branches.filter((b) => branchIds.has(b.id)),
      channels: Array.from(new Set(attendees.map((att) => resolveAttendeeAttribution(att).channel))),
      registrars: Array.from(new Set(attendees.map((att) => resolveRegisteredBy(att).type))),
    };
  }, [attendees, branches]);

  const filteredAttendees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/[^\d]/g, "");

    return attendees.filter((att) => {
      const attr = resolveAttendeeAttribution(att);
      const reg = resolveRegisteredBy(att);

      if (channelFilter !== "ALL" && attr.channel !== channelFilter) return false;
      if (regTypeFilter !== "ALL" && reg.type !== regTypeFilter) return false;
      if (attendanceFilter !== "ALL" && normalizeAttendanceStatus(att.attendanceStatus) !== attendanceFilter) return false;
      if (leadStatusFilter !== "ALL" && att.conversionStatus !== leadStatusFilter) return false;
      if (branchFilter !== "ALL" && (att.branchId || att.branch?.id) !== branchFilter) return false;
      if (dayFilter !== "ALL" && registrationDayKey(att.createdAt) !== dayFilter) return false;

      if (q) {
        const haystack = [att.studentName, att.guardianName, att.email, att.studentCode]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const phoneMatch =
          qDigits.length >= 3 &&
          [att.phone, att.phone2].some((p) => p && p.replace(/[^\d]/g, "").includes(qDigits));
        if (!haystack.includes(q) && !phoneMatch) return false;
      }

      return true;
    });
  }, [attendees, searchQuery, channelFilter, regTypeFilter, attendanceFilter, leadStatusFilter, branchFilter, dayFilter]);

  // Expose the currently displayed slice upward so page reports match the visible rows exactly.
  useEffect(() => {
    onFilteredChange?.(filteredAttendees, {
      search: searchQuery.trim(),
      attendance: attendanceFilter === "ALL" ? "" : attendanceFilter,
      lead: leadStatusFilter === "ALL" ? "" : leadStatusFilter,
      channel: channelFilter === "ALL" ? "" : channelFilter,
      registrar: regTypeFilter === "ALL" ? "" : regTypeFilter,
      branchName: branchFilter === "ALL" ? "" : branches.find((b) => b.id === branchFilter)?.name || "",
      day: dayFilter === "ALL" ? "" : dayFilter,
    });
  }, [filteredAttendees, searchQuery, attendanceFilter, leadStatusFilter, channelFilter, regTypeFilter, branchFilter, branches, dayFilter, onFilteredChange]);

  if (!attendees.length) {
    return (
      <div className="p-8 sm:p-12 text-center rounded-xl border border-dashed border-border bg-card/50 space-y-2.5">
        <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
          <Users className="w-5 h-5" />
        </div>
        <p className="text-xs text-muted-foreground font-medium">
          {isEn ? "No attendees registered for this Demo Day yet" : "لا يوجد مسجلين في هذا اليوم التجريبي حتى الآن"}
        </p>
      </div>
    );
  }

  const openWhatsApp = (phone: string, studentName: string) => {
    let clean = phone.replace(/[^\d]/g, "");
    if (clean.startsWith("01")) clean = "20" + clean.slice(1);
    const msg = encodeURIComponent(
      isEn
        ? `Hello, regarding the Demo Day reservation for student ${studentName}…`
        : `أهلاً بك، بخصوص حجز اليوم التجريبي (الديمو داي) للطالب ${studentName}…`
    );
    window.open(`https://wa.me/${clean}?text=${msg}`, "_blank");
  };

  const attendanceSelectCls = (att: DemoDayAttendee) => {
    const status = normalizeAttendanceStatus(att.attendanceStatus);
    return `text-[11px] font-semibold px-2 py-1 rounded-lg w-full min-w-[7.5rem] focus:outline-none cursor-pointer transition-colors ${
      status === "ATTENDED"
        ? "bg-success/10 text-success dark:text-success"
        : status === "CONFIRMED"
        ? "bg-primary/10 text-primary dark:text-primary"
        : status === "ABSENT" || status === "CANCELLED"
        ? "bg-destructive/10 text-destructive dark:text-destructive"
        : "bg-muted text-muted-foreground"
    }`;
  };

  const leadSelectCls = (att: DemoDayAttendee) =>
    `text-[11px] font-semibold px-2 py-1 rounded-lg w-full min-w-[8rem] focus:outline-none cursor-pointer transition-colors ${
      att.conversionStatus === "CONVERTED"
        ? "bg-success/10 text-success dark:text-success font-bold"
        : att.conversionStatus === "NOT_INTERESTED"
        ? "bg-muted text-muted-foreground"
        : "bg-primary/10 text-primary dark:text-primary"
    }`;

  const renderChannelBadge = (channel: string) => (
    <span className="inline-flex items-center rounded border border-border/70 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
      {channelLabel(channel, isEn)}
    </span>
  );

  const registrarText = (reg: { type: string; name?: string | null }) => reg.name || registrarLabel(reg.type, isEn);
  const renderRegisteredByBadge = (reg: { type: string; name?: string | null }) => (
    <span className="text-[11px] text-muted-foreground">{registrarText(reg)}</span>
  );

  const whatsappBtn = (att: DemoDayAttendee, size: string) => (
    <button
      type="button"
      onClick={() => openWhatsApp(att.phone, att.studentName)}
      title={isEn ? "Chat on WhatsApp" : "مراسلة عبر واتساب"}
      aria-label={isEn ? `Chat with ${att.studentName} on WhatsApp` : `مراسلة ${att.studentName} عبر واتساب`}
      className={`p-1 rounded-lg text-success dark:text-success hover:bg-success/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${size}`}
    >
      <MessageSquare className="w-3.5 h-3.5" />
    </button>
  );

  // «مصدر الحجز» → محادثة العميل على قناتها، أو ملف العميل لو مفيش محادثة بعد
  const conversationHref = (att: DemoDayAttendee) => {
    if (att.conversationId) {
      const channel = String(att.conversationChannel || att.sourceChannel || "").toUpperCase();
      if (channel === "WHATSAPP") return `/whatsapp-chat/${att.conversationId}`;
      if (channel === "INSTAGRAM") return `/instagram-inbox?conversation=${att.conversationId}`;
      if (channel === "TIKTOK") return `/tiktok-inbox?conversation=${att.conversationId}`;
      return `/facebook-inbox?conversation=${att.conversationId}`;
    }
    return att.customerId ? `/customers/${att.customerId}` : null;
  };

  const conversationLabel = (att: DemoDayAttendee) =>
    att.conversationId
      ? isEn ? "Open conversation" : "فتح المحادثة"
      : isEn ? "Open customer file" : "فتح ملف العميل";

  // تغيير الديمو من الإجراءات: نقل العميل لفعالية ديمو داي أخرى
  const demoDayMenu = (att: DemoDayAttendee, full = false) => {
    const now = Date.now();
    const targets = demoDays.filter(
      (day) => day.id !== att.demoDayId && ["SCHEDULED", "LIVE"].includes(resolveDemoDayPhase(day, now))
    );
    const current = demoDays.find((day) => day.id === att.demoDayId);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={!onMoveDemoDay || demoDays.length < 2}
            title={isEn ? "Change Demo Day" : "تغيير الديمو"}
            aria-label={isEn ? `Change demo day of ${att.studentName}` : `تغيير ديمو ${att.studentName}`}
            className={`inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold bg-primary/5 text-primary border border-primary/20 hover:bg-primary/10 active:scale-[0.97] transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed ${
              full ? "w-full px-2 py-1.5" : "px-2 py-1"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>{isEn ? "Change demo" : "تغيير الديمو"}</span>
            <ChevronDown className="w-3 h-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-[10px] text-muted-foreground font-normal truncate">
            {isEn ? "Current" : "الحالي"}: {current?.title || "—"}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {targets.length === 0 ? (
            <DropdownMenuItem disabled>
              {isEn ? "No other demo days" : "لا يوجد ديمو آخر"}
            </DropdownMenuItem>
          ) : (
            targets.map((day) => (
              <DropdownMenuItem key={day.id} onClick={() => void onMoveDemoDay?.(att.id, day.id)}>
                <CalendarDays className="w-3.5 h-3.5 text-primary" />
                <span className="truncate">{day.title}</span>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  // بطاقة «مصدر الحجز» المشتركة بين الجدول والموبايل
  const bookingSourceContent = (att: DemoDayAttendee, attr: ReturnType<typeof resolveAttendeeAttribution>) => {
    const href = conversationHref(att);
    const body = (
      <>
        <div className="flex items-center gap-1.5 flex-wrap">
          {renderChannelBadge(attr.channel)}
          {attr.sourceRaw && attr.sourceRaw !== attr.channel && (
            <span
              className="font-mono text-[9px] text-muted-foreground bg-muted px-1 py-0.5 rounded truncate max-w-[90px]"
              title={attr.sourceRaw}
            >
              {attr.sourceRaw}
            </span>
          )}
        </div>
        <div className="text-[11px] font-medium text-foreground truncate max-w-[170px]" title={attr.campaign}>
          {attr.campaign}
        </div>
        {attr.adId && (
          <div className="font-mono text-[9px] text-muted-foreground flex items-center gap-1">
            <span>{isEn ? "Ad ID:" : "إعلان:"}</span>
            <span className="font-semibold text-primary">{attr.adId}</span>
          </div>
        )}
      </>
    );

    if (!href) return <div className="space-y-1">{body}</div>;

    return (
      <a
        href={href}
        target={att.conversationId ? "_blank" : undefined}
        rel={att.conversationId ? "noopener noreferrer" : undefined}
        title={conversationLabel(att)}
        className="group block space-y-1 -m-1 p-1 rounded-lg hover:bg-primary/5 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-colors"
      >
        {body}
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary group-hover:underline">
          <MessageSquare className="w-2.5 h-2.5" />
          <span>{conversationLabel(att)}</span>
          <ExternalLink className="w-2.5 h-2.5" />
        </span>
      </a>
    );
  };

  const convertBtn = (att: DemoDayAttendee, withLabel: boolean) =>
    !withLabel ? (
      <button
        type="button"
        onClick={() => onConvertLead(att)}
        title={isEn ? "Convert lead to official student" : "تحويل العميل المحتمل إلى طالب رسمي"}
        aria-label={isEn ? `Convert ${att.studentName} to official student` : `تحويل ${att.studentName} إلى طالب رسمي`}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary hover:bg-primary/90 active:scale-[0.97] text-primary-foreground shadow-2xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
      >
        <UserCheck className="w-3.5 h-3.5" />
        <span>{isEn ? "Convert" : "تحويل لطالب"}</span>
      </button>
    ) : (
      <span className="inline-flex items-center gap-1 text-[11px] text-success dark:text-success font-semibold px-2 py-0.5">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {isEn ? "Enrolled" : "مشترك"}
      </span>
    );

  const deleteBtn = (att: DemoDayAttendee, size: string) => (
    <button
      type="button"
      onClick={() => setPendingDelete(att)}
      title={isEn ? "Delete attendee" : "حذف الحاضر"}
      aria-label={isEn ? `Delete attendee ${att.studentName}` : `حذف الحاضر ${att.studentName}`}
      className={`p-1 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive ${size}`}
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  );

  const editBtn = (att: DemoDayAttendee) =>
    onEditAttendee ? (
      <button
        type="button"
        onClick={() => onEditAttendee(att)}
        title={isEn ? "Edit attendee details" : "تعديل بيانات الحاضر"}
        aria-label={isEn ? `Edit details of ${att.studentName}` : `تعديل بيانات ${att.studentName}`}
        className="p-1 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    ) : null;

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationFilterBar
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: isEn ? "Name, phone or guardian" : "اسم، هاتف أو ولي أمر",
          }}
          activeCount={
            [attendanceFilter, leadStatusFilter, branchFilter, channelFilter, regTypeFilter, dayFilter].filter((f) => f !== "ALL").length
          }
          onReset={resetFilters}
          trailing={
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
              {filteredAttendees.length}/{attendees.length}
            </span>
          }
        >
          <select
            value={attendanceFilter}
            onChange={(e) => setAttendanceFilter(e.target.value)}
            aria-label={isEn ? "Filter by attendance status" : "تصفية حسب حالة الحضور"}
            className={EDUCATION_FILTER_FIELD}
          >
            <option value="ALL">{isEn ? "All Attendance" : "كل الحضور"}</option>
            <option value="REGISTERED">{isEn ? "Registered" : "مسجل"}</option>
            <option value="CONFIRMED">{isEn ? "Confirmed" : "مؤكد"}</option>
            <option value="ATTENDED">{isEn ? "Attended" : "حضر"}</option>
            <option value="ABSENT">{isEn ? "Absent" : "غائب"}</option>
            <option value="CANCELLED">{isEn ? "Cancelled" : "ملغي"}</option>
          </select>
          <select
            value={leadStatusFilter}
            onChange={(e) => setLeadStatusFilter(e.target.value)}
            aria-label={isEn ? "Filter by lead status" : "تصفية حسب حالة العميل المحتمل"}
            className={EDUCATION_FILTER_FIELD}
          >
            <option value="ALL">{isEn ? "All leads" : "كل العملاء"}</option>
            <option value="PENDING">{isEn ? "Lead" : "عميل محتمل"}</option>
            <option value="FOLLOW_UP">{isEn ? "Follow-Up" : "مهتم"}</option>
            <option value="CONVERTED">{isEn ? "Converted" : "مشترك"}</option>
            <option value="NOT_INTERESTED">{isEn ? "Not Interested" : "غير مهتم"}</option>
          </select>
          {present.branches.length > 1 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label={isEn ? "Filter by branch" : "تصفية حسب الفرع"}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="ALL">{isEn ? "All Branches" : "كل الفروع"}</option>
              {present.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {present.channels.length > 1 && (
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              aria-label={isEn ? "Filter by channel" : "تصفية حسب القناة"}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="ALL">{isEn ? "All Channels" : "كل القنوات"}</option>
              {present.channels.map((channel) => (
                <option key={channel} value={channel}>
                  {channelLabel(channel, isEn)}
                </option>
              ))}
            </select>
          )}
          {present.registrars.length > 1 && (
            <select
              value={regTypeFilter}
              onChange={(e) => setRegTypeFilter(e.target.value)}
              aria-label={isEn ? "Filter by registrant" : "تصفية حسب من سجّل"}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="ALL">{isEn ? "All Registrars" : "كل المسجّلين"}</option>
              {present.registrars.map((type) => (
                <option key={type} value={type}>
                  {registrarLabel(type, isEn)}
                </option>
              ))}
            </select>
          )}
          {registrationDays.length > 1 && (
            <select
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              aria-label={isEn ? "Filter by registration day" : "تصفية حسب يوم التسجيل"}
              className={EDUCATION_FILTER_FIELD}
            >
              <option value="ALL">{isEn ? "All days" : "كل الأيام"}</option>
              {registrationDays.map((key) => (
                <option key={key} value={key}>
                  {registrationWeekday(key, isEn)} · {key}
                </option>
              ))}
            </select>
          )}
        </EducationFilterBar>
      </div>

      {filteredAttendees.length === 0 ? (
        <div className="p-8 text-center rounded-xl border border-dashed border-border bg-card/50 space-y-2">
          <p className="text-xs text-muted-foreground font-medium">
            {isEn ? "No attendees match the chosen filters." : "لا يوجد مسجلين يطابقون شروط التصفية المختارة."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
            >
              <X className="w-3 h-3" />
              <span>{isEn ? "Clear filters" : "مسح كل الفلاتر"}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Table from xl; narrower screens get the cards */}
          <div className="hidden xl:block w-full overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right divide-y divide-border/60">
                <thead className="bg-muted/40 text-muted-foreground text-[11px] font-semibold">
                  <tr>
                    <th className="py-3 px-3.5 whitespace-nowrap w-[36%]">{isEn ? "Student / Guardian" : "الطالب / ولي الأمر"}</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">{isEn ? "Booking Source" : "مصدر الحجز"}</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">{isEn ? "Attendance" : "حالة الحضور"}</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">{isEn ? "Lead Status" : "حالة العميل المحتمل"}</th>
                    <th className="py-3 px-3.5 text-center whitespace-nowrap">{isEn ? "Actions" : "الإجراءات"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-foreground">
                  {filteredAttendees.map((att) => {
                    const isConverted = att.conversionStatus === "CONVERTED";
                    const attr = resolveAttendeeAttribution(att);
                    const reg = resolveRegisteredBy(att);
                    const regDay = registrationDayKey(att.createdAt);

                    return (
                      <tr key={att.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-3.5">
                          <div className="space-y-0.5">
                            <div className="font-bold text-foreground flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedDetailAttendee(att)}
                                className="hover:text-primary hover:underline transition-colors text-right font-bold flex items-center gap-1"
                                title={isEn ? "View reservation details" : "عرض تفاصيل الحجز والإسناد"}
                              >
                                <span>{att.studentName}</span>
                                <Info className="w-3 h-3 text-muted-foreground opacity-70" />
                              </button>
                              {isConverted && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-success/10 text-success dark:text-success">
                                  {isEn ? "Student" : "طالب مقيد"}
                                </span>
                              )}
                            </div>
                            {att.guardianName && (
                              <div className="text-[11px] text-muted-foreground">
                                {isEn ? "Guardian:" : "ولي الأمر:"} {att.guardianName}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                              <span dir="ltr" className="font-mono tabular-nums text-foreground">{att.phone || "—"}</span>
                              {att.phone ? whatsappBtn(att, "") : null}
                              {att.age ? <span>{att.age} {isEn ? "yrs" : "سنة"}</span> : null}
                              {att.grade ? <span>{att.grade}</span> : null}
                              {regDay ? (
                                <span dir="ltr" title={isEn ? "Registration day" : "يوم التسجيل"} className="font-mono tabular-nums">{regDay}</span>
                              ) : null}
                            </div>
                            {cleanNotes(att.notes) && (
                              <div className="text-[11px] leading-relaxed text-foreground whitespace-pre-line break-words">{cleanNotes(att.notes)}</div>
                            )}
                          </div>
                        </td>
                        {/* Source and who booked it; opens the customer conversation */}
                        <td className="py-3 px-3.5">
                          {bookingSourceContent(att, attr)}
                          <div className="mt-1">{renderRegisteredByBadge(reg)}</div>
                        </td>

                        <td className="py-3 px-3.5">
                          <select
                            value={normalizeAttendanceStatus(att.attendanceStatus)}
                            onChange={(e) => onUpdateStatus(att.id, { attendanceStatus: e.target.value })}
                            aria-label={isEn ? `Attendance status of ${att.studentName}` : `حالة حضور ${att.studentName}`}
                            className={attendanceSelectCls(att)}
                          >
                            <option value="REGISTERED">{isEn ? "Registered" : "مسجل"}</option>
                            <option value="CONFIRMED">{isEn ? "Confirmed" : "مؤكد"}</option>
                            <option value="ATTENDED">{isEn ? "Attended" : "حضر"}</option>
                            <option value="ABSENT">{isEn ? "Absent" : "غائب"}</option>
                            <option value="CANCELLED">{isEn ? "Cancelled" : "ملغي"}</option>
                          </select>
                        </td>
                        <td className="py-3 px-3.5">
                          <select
                            value={att.conversionStatus}
                            onChange={(e) => onUpdateStatus(att.id, { conversionStatus: e.target.value })}
                            aria-label={isEn ? `Lead status of ${att.studentName}` : `حالة العميل المحتمل ${att.studentName}`}
                            className={leadSelectCls(att)}
                          >
                            <option value="PENDING">{isEn ? "Lead" : "عميل محتمل"}</option>
                            <option value="FOLLOW_UP">{isEn ? "Follow-Up" : "مهتم"}</option>
                            <option value="CONVERTED">{isEn ? "Converted" : "مشترك"}</option>
                            <option value="NOT_INTERESTED">{isEn ? "Not Interested" : "غير مهتم"}</option>
                          </select>
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {demoDayMenu(att)}
                            {convertBtn(att, isConverted)}
                            {editBtn(att)}
                            {deleteBtn(att, "")}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:hidden rounded-xl border border-border/80 bg-card shadow-2xs divide-y divide-border/40">
            {filteredAttendees.map((att) => {
              const isConverted = att.conversionStatus === "CONVERTED";
              const attr = resolveAttendeeAttribution(att);
              const reg = resolveRegisteredBy(att);
              const regDay = registrationDayKey(att.createdAt);

              return (
                <div key={att.id} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailAttendee(att)}
                          className="hover:text-primary transition-colors text-right font-bold truncate flex items-center gap-1"
                        >
                          <span className="truncate">{att.studentName}</span>
                          <Info className="w-3 h-3 text-muted-foreground" />
                        </button>
                        {isConverted && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-success/10 text-success dark:text-success">
                            {isEn ? "Student" : "طالب مقيد"}
                          </span>
                        )}
                      </div>
                      {att.guardianName && (
                        <div className="text-[11px] text-muted-foreground truncate">
                          {isEn ? "Guardian:" : "ولي الأمر:"} {att.guardianName}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {whatsappBtn(att, "")}
                      {editBtn(att)}
                      {deleteBtn(att, "")}
                    </div>
                  </div>

                  {/* Booking Source & Registrar line */}
                  <div className="flex items-center justify-between gap-2 flex-wrap p-2 rounded-lg bg-muted/30 border border-border/60">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {renderChannelBadge(attr.channel)}
                      <span className="text-[11px] font-medium text-foreground truncate max-w-[130px]" title={attr.campaign}>
                        {attr.campaign}
                      </span>
                      {attr.adId && (
                        <span className="font-mono text-[9px] text-primary bg-primary/10 px-1 py-0.2 rounded font-bold">
                          #{attr.adId}
                        </span>
                      )}
                      {conversationHref(att) && (
                        <a
                          href={conversationHref(att) as string}
                          target={att.conversationId ? "_blank" : undefined}
                          rel={att.conversationId ? "noopener noreferrer" : undefined}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                        >
                          <MessageSquare className="w-2.5 h-2.5" />
                          <span>{conversationLabel(att)}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                    <div className="shrink-0">
                      {renderRegisteredByBadge(reg)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 tabular-nums text-[11px] flex-wrap">
                    <span className="text-foreground font-medium">{att.phone}</span>
                    {att.age && <span className="text-muted-foreground">{att.age} {isEn ? "yrs" : "سنة"}</span>}
                    {att.grade && <span className="text-muted-foreground truncate">{att.grade}</span>}
                    {regDay && (
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <CalendarDays className="w-2.5 h-2.5" />
                        <span dir="ltr" className="font-mono">
                          {regDay}
                        </span>
                      </span>
                    )}
                  </div>

                  {cleanNotes(att.notes) && (
                    <div className="text-xs leading-relaxed text-foreground whitespace-pre-line break-words">{cleanNotes(att.notes)}</div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={normalizeAttendanceStatus(att.attendanceStatus)}
                      onChange={(e) => onUpdateStatus(att.id, { attendanceStatus: e.target.value })}
                      aria-label={isEn ? `Attendance status of ${att.studentName}` : `حالة حضور ${att.studentName}`}
                      className={attendanceSelectCls(att)}
                    >
                      <option value="REGISTERED">{isEn ? "Registered" : "مسجل"}</option>
                      <option value="CONFIRMED">{isEn ? "Confirmed" : "مؤكد"}</option>
                      <option value="ATTENDED">{isEn ? "Attended" : "حضر"}</option>
                      <option value="ABSENT">{isEn ? "Absent" : "غائب"}</option>
                      <option value="CANCELLED">{isEn ? "Cancelled" : "ملغي"}</option>
                    </select>
                    <select
                      value={att.conversionStatus}
                      onChange={(e) => onUpdateStatus(att.id, { conversionStatus: e.target.value })}
                      aria-label={isEn ? `Lead status of ${att.studentName}` : `حالة العميل المحتمل ${att.studentName}`}
                      className={leadSelectCls(att)}
                    >
                      <option value="PENDING">{isEn ? "Lead" : "عميل محتمل"}</option>
                      <option value="FOLLOW_UP">{isEn ? "Follow-Up" : "مهتم"}</option>
                      <option value="CONVERTED">{isEn ? "Converted" : "مشترك"}</option>
                      <option value="NOT_INTERESTED">{isEn ? "Not Interested" : "غير مهتم"}</option>
                    </select>
                  </div>

                  {demoDayMenu(att, true)}

                  {!isConverted && (
                    <button
                      type="button"
                      onClick={() => onConvertLead(att)}
                      className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-primary hover:bg-primary/90 active:scale-[0.98] text-primary-foreground shadow-2xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {isEn ? "Convert to Student" : "تحويل لطالب"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Reservation Details Modal (Requirement 6) */}
      {selectedDetailAttendee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-border/80">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
                  <Info className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {isEn ? "Reservation & Attribution Details" : "تفاصيل الحجز ومصدر الإسناد"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {selectedDetailAttendee.studentName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailAttendee(null)}
                aria-label={isEn ? "Close" : "إغلاق"}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {/* Attribution & Registrar Highlight Box */}
              <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
                <span className="text-[11px] font-bold text-primary flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isEn ? "Booking Attribution Summary" : "ملخص إسناد الحجز والتسجيل"}</span>
                </span>

                {(() => {
                  const attr = resolveAttendeeAttribution(selectedDetailAttendee);
                  const reg = resolveRegisteredBy(selectedDetailAttendee);
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1">
                        <span className="text-[10px] text-muted-foreground font-medium block">
                          {isEn ? "Registered By" : "الجهة المسجلة (سجّله):"}
                        </span>
                        <div>{renderRegisteredByBadge(reg)}</div>
                        {reg.name && (
                          <div className="text-[11px] font-semibold text-foreground">
                            {reg.name} {reg.userId ? `(ID: ${reg.userId})` : ""}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <span className="text-[10px] text-muted-foreground font-medium block">
                          {isEn ? "Source Channel" : "قناة الوصول والحجز:"}
                        </span>
                        <div>{renderChannelBadge(attr.channel)}</div>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <span className="text-[10px] text-muted-foreground font-medium block">
                          {isEn ? "Campaign Name" : "اسم الحملة الإعلانية:"}
                        </span>
                        <div className="font-semibold text-foreground text-xs bg-card p-2 rounded-lg border border-border/80">
                          {attr.campaign}
                        </div>
                      </div>

                      {attr.adId && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground font-medium block">
                            {isEn ? "Ad Identifier (Ad ID / Ref):" : "معرّف الإعلان (Ad ID):"}
                          </span>
                          <span className="font-mono text-xs font-bold text-primary bg-background px-2 py-1 rounded border border-border inline-block">
                            {attr.adId}
                          </span>
                        </div>
                      )}

                      {attr.postId && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground font-medium block">
                            {isEn ? "Post Identifier (Post ID / Ref):" : "معرّف المنشور (Post ID):"}
                          </span>
                          <span className="font-mono text-xs font-bold text-foreground bg-background px-2 py-1 rounded border border-border inline-block">
                            {attr.postId}
                          </span>
                        </div>
                      )}

                      {attr.sourceRaw && (
                        <div className="space-y-0.5 sm:col-span-2">
                          <span className="text-[10px] text-muted-foreground font-medium block">
                            {isEn ? "Raw Source Text:" : "النص الخام للمصدر (من الرابط):"}
                          </span>
                          <div className="font-mono text-[11px] text-foreground bg-background p-2 rounded border border-border break-all">
                            {attr.sourceRaw}
                          </div>
                        </div>
                      )}

                      {attr.landingUrl && (
                        <div className="space-y-0.5 sm:col-span-2">
                          <span className="text-[10px] text-muted-foreground font-medium block">
                            {isEn ? "Landing Page / Referer URL:" : "صفحة الوصول (Landing / Referer):"}
                          </span>
                          <a
                            href={attr.landingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-[10px] text-primary hover:underline break-all inline-flex items-center gap-1"
                          >
                            <span className="truncate max-w-sm">{attr.landingUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Student & Guardian Personal Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-card border border-border/80">
                <div>
                  <span className="text-[10px] text-muted-foreground block">{isEn ? "Phone:" : "الهاتف:"}</span>
                  <div className="font-mono font-medium text-foreground">{selectedDetailAttendee.phone}</div>
                </div>

                {selectedDetailAttendee.phone2 && (
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{isEn ? "Alt Phone:" : "هاتف بديل:"}</span>
                    <div className="font-mono font-medium text-foreground">{selectedDetailAttendee.phone2}</div>
                  </div>
                )}

                {selectedDetailAttendee.email && (
                  <div>
                    <span className="text-[10px] text-muted-foreground block">{isEn ? "Email:" : "البريد الإلكتروني:"}</span>
                    <div className="text-foreground">{selectedDetailAttendee.email}</div>
                  </div>
                )}

                <div>
                  <span className="text-[10px] text-muted-foreground block">{isEn ? "Age / Grade:" : "السن والمرحلة:"}</span>
                  <div className="text-foreground">
                    {selectedDetailAttendee.age ? `${selectedDetailAttendee.age} سنة` : "-"} / {selectedDetailAttendee.grade || "-"}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] text-muted-foreground block">{isEn ? "Registration Date:" : "تاريخ التسجيل:"}</span>
                  <div className="text-foreground tabular-nums">
                    {new Date(selectedDetailAttendee.createdAt).toLocaleString("ar-EG")}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] text-muted-foreground block">{isEn ? "Student Code:" : "كود الطالب:"}</span>
                  <div className="font-mono font-bold text-primary">
                    {selectedDetailAttendee.studentCode || "-"}
                  </div>
                </div>
              </div>

              {cleanNotes(selectedDetailAttendee.notes) && (
                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground font-semibold block">
                    {isEn ? "Notes:" : "الملاحظات:"}
                  </span>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-border/60 text-[11px] text-foreground whitespace-pre-wrap">
                    {cleanNotes(selectedDetailAttendee.notes)}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end p-3.5 border-t border-border/80 bg-muted/20">
              {onEditAttendee && (
                <button
                  type="button"
                  onClick={() => {
                    const att = selectedDetailAttendee;
                    setSelectedDetailAttendee(null);
                    onEditAttendee(att);
                  }}
                  className="me-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {isEn ? "Edit Details" : "تعديل البيانات"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDetailAttendee(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors"
              >
                {isEn ? "Close" : "إغلاق"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={isEn ? "Delete attendee?" : "حذف الحاضر؟"}
        content={
          isEn
            ? `Remove ${pendingDelete?.studentName || ""} from this Demo Day attendance list?`
            : `سيتم حذف ${pendingDelete?.studentName || ""} من قائمة حضور هذا اليوم التجريبي.`
        }
        confirmLabel={isEn ? "Delete" : "حذف"}
        cancelLabel={isEn ? "Cancel" : "إلغاء"}
        confirmColor="error"
        onConfirm={() => {
          if (pendingDelete) {
            void onDeleteAttendee(pendingDelete.id);
            toast.success(isEn ? "Attendee removed" : "تم حذف الحاضر");
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}

export default DemoDayAttendeesTable;
