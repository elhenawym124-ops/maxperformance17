import { AttendanceCellStyle, AttendanceSheetData } from "./types";

export const ATTENDANCE_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

export const FALLBACK_ATTENDANCE_CELL: AttendanceCellStyle = {
  label: "حاضر",
  cell: "bg-success/10 border-success",
  dot: "bg-success",
  timeColor: "text-success",
};

export const ATTENDANCE_STATUS_CONFIG: Record<string, AttendanceCellStyle> = {
  PRESENT: {
    label: "حاضر",
    cell: "bg-success/10 border-success",
    dot: "bg-success",
    timeColor: "text-success",
  },
  LATE: {
    label: "متأخر",
    cell: "bg-warning/10 border-warning",
    dot: "bg-warning",
    timeColor: "text-warning",
  },
  HALF_DAY: {
    label: "نصف يوم",
    cell: "bg-secondary/10 border-secondary",
    dot: "bg-secondary",
    timeColor: "text-foreground",
  },
  REMOTE: {
    label: "عن بعد",
    cell: "bg-info/10 border-info",
    dot: "bg-info",
    timeColor: "text-info",
  },
  ABSENT: {
    label: "غائب",
    cell: "bg-destructive/10 border-destructive",
    dot: "bg-destructive",
    timeColor: "text-destructive",
  },
  LEAVE: {
    label: "إجازة",
    cell: "bg-info/10 border-primary",
    dot: "bg-info",
    timeColor: "text-info",
  },
  WEEKEND: {
    label: "عطلة",
    cell: "bg-muted border-border",
    dot: "bg-muted",
    timeColor: "text-muted-foreground",
  },
  HOLIDAY: {
    label: "عطلة رسمية",
    cell: "bg-primary/10 border-primary",
    dot: "bg-primary",
    timeColor: "text-primary",
  },
  BEFORE_HIRE: {
    label: "…",
    cell: "bg-muted/30 border-border",
    dot: "bg-muted",
    timeColor: "text-muted-foreground",
  },
};

export const calculateAttendanceRate = (totals: {
  present: number;
  late: number;
  absent: number;
  leave: number;
}): string => {
  const attended = totals.present + totals.late;
  const working = attended + totals.absent;
  return working > 0 ? ((attended / working) * 100).toFixed(1) : "0";
};

export const buildAttendanceSheetCsv = (report: AttendanceSheetData): string => {
  const headers = [
    "الموظف",
    "رقم الموظف",
    "القسم",
    "حاضر",
    "متأخر",
    "غائب",
    "إجازة",
    ...report.days.map((d) => `${d.day}/${report.month}`),
  ];

  const rows = report.employees.map((emp) => [
    emp.name,
    emp.employeeNumber,
    emp.department,
    emp.totals.present,
    emp.totals.late,
    emp.totals.absent,
    emp.totals.leave,
    ...emp.cells.map((c) => {
      const cfg = ATTENDANCE_STATUS_CONFIG[c.status] ?? FALLBACK_ATTENDANCE_CELL;
      if (c.checkIn) {
        return `${cfg.label} ${c.checkIn}${c.checkOut ? `-${c.checkOut}` : ""}`;
      }
      return cfg.label;
    }),
  ]);

  return [
    headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(","),
    ...rows.map((r) =>
      r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","),
    ),
  ].join("\n");
};
