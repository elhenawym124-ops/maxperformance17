import React, { useEffect, useMemo, useRef } from "react";
import { X, Printer, Download, Calendar, CalendarDays, Users } from "lucide-react";
import type { DemoDayEvent, DemoDayAttendee, DemoDayAttendeeFilters } from "./types";
import { registrationDayKey, registrationWeekday, shiftDayKey } from "./dates";

type ReportView = "EVENTS" | "ATTENDEES";

interface DemoDayReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  isEn?: boolean;
  view: ReportView;
  events: DemoDayEvent[];
  eventsFilterSummary?: string[];
  attendees: DemoDayAttendee[];
  attendeeFilters?: DemoDayAttendeeFilters | null;
  attendeesTotal?: number;
  eventTitle?: string | null;
}

type Label = { ar: string; en: string };

const EVENT_STATUS: Record<string, Label> = {
  SCHEDULED: { ar: "مجدول", en: "Scheduled" },
  IN_PROGRESS: { ar: "جاري الآن", en: "In progress" },
  COMPLETED: { ar: "مكتمل", en: "Completed" },
  CANCELLED: { ar: "ملغي", en: "Cancelled" },
};

const ATTENDANCE: Record<string, Label> = {
  REGISTERED: { ar: "مسجل", en: "Registered" },
  CONFIRMED: { ar: "مؤكد", en: "Confirmed" },
  ATTENDED: { ar: "حضر", en: "Attended" },
  ABSENT: { ar: "غائب", en: "Absent" },
  CANCELLED: { ar: "ملغي", en: "Cancelled" },
};

const LEAD: Record<string, Label> = {
  PENDING: { ar: "جديد", en: "New" },
  FOLLOW_UP: { ar: "قيد المتابعة", en: "Follow-up" },
  CONVERTED: { ar: "مشترك", en: "Converted" },
  NOT_INTERESTED: { ar: "غير مهتم", en: "Not interested" },
};

const CHANNEL: Record<string, Label> = {
  WHATSAPP: { ar: "واتساب", en: "WhatsApp" },
  FACEBOOK: { ar: "فيسبوك", en: "Facebook" },
  INSTAGRAM: { ar: "إنستجرام", en: "Instagram" },
  MESSENGER: { ar: "ماسنجر", en: "Messenger" },
  WEBSITE: { ar: "الموقع", en: "Website" },
  PHONE: { ar: "هاتف", en: "Phone" },
  WALK_IN: { ar: "حضور مباشر", en: "Walk-in" },
  REFERRAL: { ar: "ترشيح", en: "Referral" },
  OTHER: { ar: "أخرى", en: "Other" },
};

const REGISTRAR: Record<string, Label> = {
  SELF: { ar: "العميل نفسه", en: "Self" },
  EMPLOYEE: { ar: "موظف", en: "Employee" },
  IMPORT: { ar: "استيراد", en: "Import" },
  API: { ar: "API", en: "API" },
};

const LOCATION: Record<string, Label> = {
  ONLINE: { ar: "أونلاين", en: "Online" },
  OFFLINE: { ar: "حضوري", en: "On-site" },
};

const UNKNOWN: Label = { ar: "غير محدد", en: "Unspecified" };

const labelOf = (map: Record<string, Label>, key: string | null | undefined, isEn: boolean) => {
  if (!key) return isEn ? UNKNOWN.en : UNKNOWN.ar;
  const found = map[key];
  if (!found) return key;
  return isEn ? found.en : found.ar;
};

type DailyRow = { key: string; count: number; attended: number; converted: number };

// Daily registration rollup: how many leads each day brought, and what they turned into.
const buildDailyRows = (rows: DemoDayAttendee[]): DailyRow[] => {
  const byDay = new Map<string, DailyRow>();
  for (const row of rows) {
    const key = registrationDayKey(row.createdAt);
    if (!key) continue;
    const entry = byDay.get(key) || { key, count: 0, attended: 0, converted: 0 };
    entry.count += 1;
    if (row.attendanceStatus === "ATTENDED") entry.attended += 1;
    if (row.conversionStatus === "CONVERTED") entry.converted += 1;
    byDay.set(key, entry);
  }
  if (!byDay.size) return [];

  const keys = Array.from(byDay.keys()).sort();
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return [];
  const span = Math.round(
    (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400000
  );

  const filled: DailyRow[] =
    span >= 0 && span <= 31
      ? Array.from({ length: span + 1 }, (_, index) => {
          const key = shiftDayKey(first, index);
          return byDay.get(key) || { key, count: 0, attended: 0, converted: 0 };
        })
      : Array.from(byDay.values());

  return filled.sort((a, b) => (a.key < b.key ? 1 : -1));
};

const groupCount = (values: Array<string | null | undefined>) => {
  const map = new Map<string, number>();
  for (const value of values) {
    const key = value && value.trim() ? value : "";
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({ key, count }));
};

const pad = (n: number) => String(n).padStart(2, "0");

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const fmtTime = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return timeFormatter.format(d);
};

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function DemoDayReportModal({
  isOpen,
  onClose,
  isEn = false,
  view,
  events,
  eventsFilterSummary = [],
  attendees,
  attendeeFilters = null,
  attendeesTotal = 0,
  eventTitle,
}: DemoDayReportModalProps) {
  const t = (ar: string, en: string) => (isEn ? en : ar);

  const isEvents = view === "EVENTS";

  const filterSummary = useMemo(() => {
    if (isEvents) return eventsFilterSummary;
    if (!attendeeFilters) return [];
    const parts: string[] = [];
    if (attendeeFilters.search) parts.push(`${t("بحث", "Search")}: ${attendeeFilters.search}`);
    if (attendeeFilters.day) parts.push(`${t("يوم التسجيل", "Registration day")}: ${attendeeFilters.day}`);
    if (attendeeFilters.attendance) parts.push(`${t("الحضور", "Attendance")}: ${labelOf(ATTENDANCE, attendeeFilters.attendance, isEn)}`);
    if (attendeeFilters.lead) parts.push(`${t("حالة المتابعة", "Follow-up status")}: ${labelOf(LEAD, attendeeFilters.lead, isEn)}`);
    if (attendeeFilters.channel) parts.push(`${t("القناة", "Channel")}: ${labelOf(CHANNEL, attendeeFilters.channel, isEn)}`);
    if (attendeeFilters.branchName) parts.push(`${t("الفرع", "Branch")}: ${attendeeFilters.branchName}`);
    if (attendeeFilters.registrar) parts.push(`${t("سجّله", "Registered by")}: ${labelOf(REGISTRAR, attendeeFilters.registrar, isEn)}`);
    return parts;
  }, [isEvents, eventsFilterSummary, attendeeFilters, isEn]);

  const title = isEvents
    ? t("تقرير جدول فعاليات الديمو داي", "Demo Day Events Report")
    : t("تقرير العملاء المسجلين في الديمو داي", "Demo Day Leads Report");

  const generatedAt = fmtDateTime(new Date().toISOString());

  const scopeLine = isEvents
    ? t(`جدول الفعاليات المعروض · ${events.length} فعالية`, `Displayed events · ${events.length}`)
    : t(
        `${eventTitle || "فعالية غير محددة"} · ${attendees.length}${attendeesTotal > attendees.length ? ` من ${attendeesTotal}` : ""} عميل`,
        `${eventTitle || "No event selected"} · ${attendees.length}${attendeesTotal > attendees.length ? ` of ${attendeesTotal}` : ""} leads`
      );

  const kpis = useMemo(() => {
    if (isEvents) {
      const now = Date.now();
      const upcoming = events.filter((e) => {
        const at = new Date(e.scheduledAt).getTime();
        return !isNaN(at) && at >= now && e.status !== "CANCELLED";
      }).length;
      const registered = events.reduce((acc, e) => acc + (e.totalAttendees || 0), 0);
      const attended = events.reduce((acc, e) => acc + (e.attendedCount || 0), 0);
      const converted = events.reduce((acc, e) => acc + (e.convertedCount || 0), 0);
      return [
        { label: t("الفعاليات", "Events"), value: events.length },
        { label: t("القادمة", "Upcoming"), value: upcoming },
        { label: t("إجمالي المسجلين", "Registered"), value: registered },
        { label: t("حضروا", "Attended"), value: attended },
        { label: t("محوّلون", "Converted"), value: converted },
        {
          label: t("نسبة التحويل", "Conversion rate"),
          value: `${registered ? Math.round((converted / registered) * 100) : 0}%`,
        },
      ];
    }

    const attended = attendees.filter((a) => a.attendanceStatus === "ATTENDED").length;
    const pending = attendees.filter((a) => a.attendanceStatus === "REGISTERED" || a.attendanceStatus === "CONFIRMED").length;
    const absent = attendees.filter((a) => a.attendanceStatus === "ABSENT" || a.attendanceStatus === "CANCELLED").length;
    const converted = attendees.filter((a) => a.conversionStatus === "CONVERTED").length;
    return [
      { label: t("المعروض", "Displayed"), value: attendees.length },
      { label: t("حضروا", "Attended"), value: attended },
      { label: t("لم يحضروا بعد", "Not shown yet"), value: pending },
      { label: t("غائب / ملغي", "Absent / cancelled"), value: absent },
      { label: t("محوّلون", "Converted"), value: converted },
      {
        label: t("نسبة التحويل", "Conversion rate"),
        value: `${attendees.length ? Math.round((converted / attendees.length) * 100) : 0}%`,
      },
    ];
  }, [isEvents, events, attendees, isEn]);

  const daily = useMemo(() => (isEvents ? [] : buildDailyRows(attendees)), [isEvents, attendees]);

  const bestDay = useMemo(
    () => daily.reduce<DailyRow | null>((best, row) => (!best || row.count > best.count ? row : best), null),
    [daily]
  );

  const sections = useMemo(() => {
    const build = (titleAr: string, titleEn: string, raws: Array<string | null | undefined>, map: Record<string, Label>) => ({
      title: t(titleAr, titleEn),
      rows: groupCount(raws).map((row) => ({
        label: labelOf(map, row.key, isEn),
        count: row.count,
      })),
    });

    if (isEvents) {
      return [
        build("حسب حالة الفعالية", "By event status", events.map((e) => e.status), EVENT_STATUS),
        build("حسب نوع الحضور", "By location type", events.map((e) => e.locationType), LOCATION),
        build("حسب الفرع", "By branch", events.map((e) => e.branchName || null), {}),
      ];
    }

    return [
      build("حسب حالة الحضور", "By attendance", attendees.map((a) => a.attendanceStatus), ATTENDANCE),
      build("حسب حالة المتابعة", "By follow-up status", attendees.map((a) => a.conversionStatus), LEAD),
      build("حسب القناة", "By channel", attendees.map((a) => a.sourceChannel || "OTHER"), CHANNEL),
      build("حسب الفرع", "By branch", attendees.map((a) => a.branchName || a.branch?.name || null), {}),
      build(
        "سجّل بواسطة",
        "Registered by",
        attendees.map((a) => a.registeredByName || labelOf(REGISTRAR, a.registeredByType || "SELF", isEn)),
        {}
      ),
    ];
  }, [isEvents, events, attendees, isEn]);

  const columns = useMemo(() => {
    if (isEvents) {
      return [
        { key: "title", label: t("الفعالية", "Event") },
        { key: "scheduledAt", label: t("الموعد", "Schedule") },
        { key: "status", label: t("الحالة", "Status") },
        { key: "capacity", label: t("السعة", "Capacity") },
        { key: "registered", label: t("المسجلين", "Registered") },
        { key: "attended", label: t("الحضور", "Attended") },
        { key: "converted", label: t("المحوّلين", "Converted") },
        { key: "attendanceRate", label: t("معدل الحضور", "Attendance rate") },
      ];
    }
    return [
      { key: "studentName", label: t("العميل", "Lead") },
      { key: "regDay", label: t("يوم التسجيل", "Registration day") },
      { key: "phone", label: t("الهاتف", "Phone") },
      { key: "branch", label: t("الفرع", "Branch") },
      { key: "channel", label: t("القناة", "Channel") },
      { key: "registeredBy", label: t("سجّله", "Registered by") },
      { key: "attendance", label: t("الحضور", "Attendance") },
      { key: "lead", label: t("حالة المتابعة", "Follow-up status") },
      { key: "createdAt", label: t("الوقت", "Time") },
    ];
  }, [isEvents, isEn]);

  const data = useMemo(() => {
    if (isEvents) {
      return events.map((e) => {
        const registered = e.totalAttendees || 0;
        const attended = e.attendedCount || 0;
        return {
          title: e.title,
          scheduledAt: fmtDateTime(e.scheduledAt),
          status: labelOf(EVENT_STATUS, e.status, isEn),
          capacity: e.capacity || 0,
          registered,
          attended,
          converted: e.convertedCount || 0,
          attendanceRate: `${registered ? Math.round((attended / registered) * 100) : 0}%`,
        };
      });
    }
    const ts = (value?: string | null) => {
      const parsed = value ? new Date(value).getTime() : NaN;
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    return [...attendees]
      .sort((a, b) => ts(b.createdAt) - ts(a.createdAt))
      .map((a) => ({
        studentName: a.studentName,
        regDay: registrationDayKey(a.createdAt) || "—",
        phone: a.phone,
        branch: a.branchName || a.branch?.name || "—",
        channel: labelOf(CHANNEL, a.sourceChannel || "OTHER", isEn),
        registeredBy: a.registeredByName || labelOf(REGISTRAR, a.registeredByType || "SELF", isEn),
        attendance: labelOf(ATTENDANCE, a.attendanceStatus, isEn),
        lead: labelOf(LEAD, a.conversionStatus, isEn),
        createdAt: fmtTime(a.createdAt),
      }));
  }, [isEvents, events, attendees, isEn]);

  // Details are grouped by registration day so each day carries its own count.
  const detailGroups = useMemo(() => {
    if (isEvents) return [{ key: "", rows: data }];
    const groups: Array<{ key: string; rows: any[] }> = [];
    for (const row of data as Array<{ regDay: string }>) {
      const last = groups[groups.length - 1];
      const key = row.regDay || "—";
      if (last && last.key === key) last.rows.push(row);
      else groups.push({ key, rows: [row] });
    }
    return groups;
  }, [isEvents, data]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const downloadCsv = () => {
    const header = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
    const lines = data.map((row: any) =>
      columns.map((c) => `"${String(row[c.key] ?? "").replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob(["\uFEFF" + [header, ...lines].join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `demo-day-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const printReport = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const kpiHtml = kpis
      .map(
        (k) =>
          `<div class="kpi"><span class="kpi-label">${escapeHtml(k.label)}</span><span class="kpi-value">${escapeHtml(k.value)}</span></div>`
      )
      .join("");

    const sectionsHtml = sections
      .map((section) => {
        const rowsHtml = section.rows
          .map((row) => {
            const pct = data.length ? Math.round((row.count / data.length) * 100) : 0;
            return `<tr><td>${escapeHtml(row.label)}</td><td class="num">${row.count}</td><td class="num">${pct}%</td></tr>`;
          })
          .join("");
        return `<div class="card"><h3>${escapeHtml(section.title)}</h3><table><tbody>${rowsHtml}</tbody></table></div>`;
      })
      .join("");

    const dailyHtml = daily.length
      ? `<h2>${escapeHtml(t("الحجوزات حسب اليوم", "Registrations by day"))}</h2>
    <table class="detail"><thead><tr><th>${escapeHtml(t("اليوم", "Day"))}</th><th class="num">${escapeHtml(t("تسجيل", "Registered"))}</th><th class="num">${escapeHtml(t("حضر", "Attended"))}</th><th class="num">${escapeHtml(t("تحويل", "Converted"))}</th></tr></thead><tbody>${daily
        .map(
          (row) =>
            `<tr><td>${escapeHtml(registrationWeekday(row.key, isEn))} · <span class="num">${escapeHtml(row.key)}</span></td><td class="num">${row.count}</td><td class="num">${row.attended}</td><td class="num">${row.converted}</td></tr>`
        )
        .join("")}</tbody></table>`
      : "";

    const detailHead = columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
    const detailRowHtml = (row: any) =>
      `<tr>${columns.map((c) => `<td>${escapeHtml(row[c.key])}</td>`).join("")}</tr>`;
    const detailBody = detailGroups
      .map((group) => {
        const header = group.key
          ? `<tr class="day"><td colspan="${columns.length}">${escapeHtml(registrationWeekday(group.key, isEn))} · ${escapeHtml(group.key)} — ${group.rows.length} ${escapeHtml(t("عميل", "leads"))}</td></tr>`
          : "";
        return header + group.rows.map(detailRowHtml).join("");
      })
      .join("");

    const filtersHtml = filterSummary.length
      ? `<div class="filters"><strong>${escapeHtml(t("الفلاتر المطبقة", "Applied filters"))}:</strong> ${filterSummary
          .map(escapeHtml)
          .join(" · ")}</div>`
      : "";

    const html = `<!DOCTYPE html>
<html dir="${isEn ? "ltr" : "rtl"}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; margin: 24px; color: #0f172a; font-size: 12px; }
      h1 { font-size: 19px; margin: 0 0 4px; }
      h2 { font-size: 14px; margin: 22px 0 8px; }
      h3 { font-size: 12px; margin: 0 0 6px; }
      .meta { color: #475569; font-size: 11px; margin-bottom: 4px; }
      .filters { color: #334155; font-size: 11px; margin-bottom: 12px; }
      .kpis { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 4px; }
      .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; min-width: 110px; }
      .kpi-label { display: block; color: #64748b; font-size: 10px; }
      .kpi-value { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; text-align: start; vertical-align: top; }
      th { background: #f1f5f9; font-size: 10px; font-weight: 700; }
      td.num, th.num { text-align: end; font-variant-numeric: tabular-nums; }
      .card td { border-bottom-color: #f1f5f9; }
      .detail td { font-size: 11px; }
      .detail tr.day td { background: #f1f5f9; font-weight: 700; font-size: 10px; }
      @media print { body { margin: 0; } }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(title)}</h1>
    <div class="meta">${escapeHtml(scopeLine)} · ${escapeHtml(t("تاريخ التقرير", "Report date"))}: ${escapeHtml(generatedAt)}</div>
    ${filtersHtml}
    <div class="kpis">${kpiHtml}</div>
    ${dailyHtml}
    <div class="grid">${sectionsHtml}</div>
    <h2>${escapeHtml(t("التفاصيل", "Details"))} (${data.length})</h2>
    <table class="detail"><thead><tr>${detailHead}</tr></thead><tbody>${detailBody}</tbody></table>
  </body>
</html>`;

    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-background/80 backdrop-blur-xs sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        dir={isEn ? "ltr" : "rtl"}
        className="flex h-[100dvh] w-full flex-col bg-card text-foreground sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:overflow-hidden sm:rounded-xl sm:border sm:border-border/70 sm:shadow-xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
            <p className="truncate text-xs text-muted-foreground">{scopeLine}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={printReport}
              aria-label={t("طباعة التقرير", "Print report")}
              title={t("طباعة / PDF", "Print / PDF")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-8 sm:min-w-8"
            >
              <Printer className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("طباعة", "Print")}</span>
            </button>
            <button
              type="button"
              onClick={downloadCsv}
              aria-label={t("تصدير التقرير CSV", "Export report CSV")}
              title={t("تصدير CSV", "Export CSV")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-8 sm:min-w-8"
            >
              <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("تصدير CSV", "Export CSV")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("إغلاق", "Close")}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] sm:min-h-8 sm:min-w-8"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-[calc(1rem+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))] space-y-3.5 sm:p-4 sm:pb-4">
          {filterSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-muted-foreground font-medium">{t("الفلاتر:", "Filters:")}</span>
              {filterSummary.map((item) => (
                <span key={item} className="px-2 py-0.5 rounded-md bg-muted text-foreground border border-border/60">
                  {item}
                </span>
              ))}
            </div>
          )}

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="p-2.5 rounded-xl bg-background border border-border/70 space-y-0.5">
                <span className="text-[10px] text-muted-foreground font-medium block truncate">{kpi.label}</span>
                <span className="text-base font-bold text-foreground font-mono tabular-nums">{kpi.value}</span>
              </div>
            ))}
          </div>

          {!isEvents && daily.length > 0 && (
            <div className="rounded-xl border border-border/70 bg-card overflow-hidden">
              <div className="px-3 py-2 bg-muted/30 border-b border-border/60 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-primary" />
                  {t("الحجوزات حسب اليوم", "Registrations by day")}
                </span>
                {bestDay && (
                  <span className="text-[10px] text-muted-foreground truncate">
                    {t("أعلى يوم", "Top day")}:{" "}
                    <span className="font-semibold text-foreground">
                      {registrationWeekday(bestDay.key, isEn)} {bestDay.key.slice(5)}
                    </span>{" "}
                    ·{" "}
                    <span className="font-mono tabular-nums font-semibold text-foreground">{bestDay.count}</span>
                  </span>
                )}
              </div>
              <div className="px-3 py-1.5 grid grid-cols-[minmax(0,1fr)_2.25rem_2.25rem_2.25rem] gap-2 text-[10px] font-semibold text-muted-foreground border-b border-border/40">
                <span>{t("اليوم", "Day")}</span>
                <span className="text-end">{t("تسجيل", "Registered")}</span>
                <span className="text-end">{t("حضر", "Attended")}</span>
                <span className="text-end">{t("تحويل", "Converted")}</span>
              </div>
              <div className="divide-y divide-border/40 max-h-64 overflow-y-auto">
                {daily.map((row) => (
                  <div
                    key={row.key}
                    className="px-3 py-1.5 grid grid-cols-[minmax(0,1fr)_2.25rem_2.25rem_2.25rem] gap-2 items-center text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground font-medium truncate">{registrationWeekday(row.key, isEn)}</span>
                        <span dir="ltr" className="font-mono tabular-nums text-[10px] text-muted-foreground">
                          {row.key}
                        </span>
                      </div>
                      <span className="mt-1 block h-1 rounded-full bg-muted overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${bestDay?.count ? Math.round((row.count / bestDay.count) * 100) : 0}%` }}
                        />
                      </span>
                    </div>
                    <span className="text-end font-mono tabular-nums font-semibold text-foreground">{row.count}</span>
                    <span className="text-end font-mono tabular-nums text-muted-foreground">{row.attended}</span>
                    <span
                      className={`text-end font-mono tabular-nums ${
                        row.converted ? "text-success dark:text-success font-semibold" : "text-muted-foreground"
                      }`}
                    >
                      {row.converted}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.length === 0 ? (
            <div className="p-8 sm:p-10 text-center rounded-xl border border-dashed border-border bg-card/50 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-muted text-muted-foreground flex items-center justify-center mx-auto">
                {isEvents ? <Calendar className="w-5 h-5" /> : <Users className="w-5 h-5" />}
              </div>
              <p className="text-xs text-muted-foreground font-medium">
                {t("لا توجد بيانات مطابقة للعرض الحالي", "No data matches the current view")}
              </p>
            </div>
          ) : (
            <>
              {/* Breakdowns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sections.map((section) => (
                  <div key={section.title} className="rounded-xl border border-border/70 bg-card overflow-hidden">
                    <div className="px-3 py-2 bg-muted/30 border-b border-border/60">
                      <span className="text-[11px] font-semibold text-foreground">{section.title}</span>
                    </div>
                    <div className="divide-y divide-border/40">
                      {section.rows.map((row) => {
                        const pct = data.length ? Math.round((row.count / data.length) * 100) : 0;
                        return (
                          <div key={row.label} className="flex items-center gap-2 px-3 py-1.5 text-[11px]">
                            <span className="flex-1 min-w-0 truncate text-foreground">{row.label}</span>
                            <span className="h-1.5 w-16 sm:w-24 rounded-full bg-muted overflow-hidden shrink-0">
                              <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                            </span>
                            <span className="w-8 text-end font-mono tabular-nums font-semibold text-foreground">{row.count}</span>
                            <span className="w-9 text-end font-mono tabular-nums text-muted-foreground">{pct}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Detail table */}
              <div className="rounded-xl border border-border/70 bg-card overflow-hidden">
                <div className="px-3 py-2 bg-muted/30 border-b border-border/60 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-foreground">{t("التفاصيل", "Details")}</span>
                  <span className="text-[10px] text-muted-foreground font-mono tabular-nums">{data.length}</span>
                </div>
                <div className="overflow-x-auto max-h-[45vh]">
                  <table className="w-full text-xs text-start divide-y divide-border/60">
                    <thead className="bg-muted/20 text-muted-foreground text-[10px] font-semibold sticky top-0">
                      <tr>
                        {columns.map((col) => (
                          <th key={col.key} className="py-2 px-3 text-start whitespace-nowrap">
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {detailGroups.map((group, groupIndex) => (
                        <React.Fragment key={group.key || `all-${groupIndex}`}>
                          {group.key && (
                            <tr className="bg-muted/30">
                              <td colSpan={columns.length} className="py-1.5 px-3">
                                <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                                  <CalendarDays className="w-3 h-3 text-primary" />
                                  <span className="text-foreground">
                                    {registrationWeekday(group.key, isEn)} · {group.key}
                                  </span>
                                  <span className="ms-auto font-mono tabular-nums text-foreground">{group.rows.length}</span>
                                </div>
                              </td>
                            </tr>
                          )}
                          {group.rows.map((row: any, idx: number) => (
                            <tr key={`${group.key}-${idx}`} className="hover:bg-muted/30 transition-colors">
                              {columns.map((col) => (
                                <td
                                  key={col.key}
                                  className={`py-1.5 px-3 whitespace-nowrap ${
                                    col.key === "studentName" || col.key === "title" ? "font-semibold text-foreground" : "text-muted-foreground"
                                  } ${["capacity", "registered", "attended", "converted", "phone", "regDay", "createdAt", "scheduledAt", "attendanceRate"].includes(col.key) ? "font-mono tabular-nums" : ""}`}
                                >
                                  {row[col.key]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
