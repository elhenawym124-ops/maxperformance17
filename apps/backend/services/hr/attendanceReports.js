/**
 * One month of attendance, classified day by day.
 * The three attendance reports are built from this so their numbers always agree.
 */
const { getDateStringInTimezone } = require("../../utils/dateUtils");

const ATTENDED_STATUSES = ["PRESENT", "LATE", "REMOTE", "EARLY_LEAVE", "HALF_DAY"];

const parseList = (value, fallback) => {
  try {
    const list = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(list) ? list : fallback;
  } catch {
    return fallback;
  }
};

/** DATE columns come back as midnight UTC, so their calendar day is the UTC one. */
const dayOf = (date) => new Date(date).toISOString().slice(0, 10);

/** True when checkOut was recorded before or at checkIn (inverted/corrupted punch). */
const isInvertedPunch = (record) => {
  if (!record?.checkIn || !record?.checkOut) return false;
  const ci = new Date(record.checkIn).getTime();
  const co = new Date(record.checkOut).getTime();
  return Number.isFinite(ci) && Number.isFinite(co) && co <= ci;
};

const hasAttendance = (record) => {
  if (!record) return false;
  if (ATTENDED_STATUSES.includes(record.status)) return true;
  if (!record.checkIn) return false;
  // Work on a rest day, or a worked day that approving a leave relabelled
  // (a leave entered by hand always carries a changeReason).
  return (
    record.status === "WEEKEND" ||
    (record.status === "ON_LEAVE" && !record.changeReason)
  );
};

/** BEFORE_HIRE is the neutral cell: the day does not count for or against anyone. */
function classifyDay(day, { record, onLeave, employed, today, hasRejectedAttempt = false }) {
  const attended = hasAttendance(record);
  if (!employed && !attended) return "BEFORE_HIRE";
  if (day.isHoliday) return "HOLIDAY";
  if (!day.isWorkingDay) return "WEEKEND";
  if (onLeave) return "LEAVE";
  if (attended) {
    if (isInvertedPunch(record)) return "INCOMPLETE";
    if (record.status === "LATE" && (record.lateMinutes || 0) <= 0) return "PRESENT";
    return ["LATE", "REMOTE", "HALF_DAY"].includes(record.status)
      ? record.status
      : "PRESENT";
  }
  if (record?.status === "ON_LEAVE") return "LEAVE";
  if (["HOLIDAY", "WEEKEND"].includes(record?.status)) return record.status;
  if (!record && day.date === today) return "BEFORE_HIRE"; // today is not over yet
  if (!record && hasRejectedAttempt) return "PENDING_REVIEW";
  return "ABSENT";
}

/** Share of the days that counted; null when no day counted yet. */
const attendanceRate = ({ present, late, absent }) => {
  const attended = present + late;
  const due = attended + absent;
  return due > 0 ? parseFloat(((attended / due) * 100).toFixed(1)) : null;
};

const sumTotals = (employees) =>
  employees.reduce(
    (sum, { totals }) => ({
      present: sum.present + totals.present,
      late: sum.late + totals.late,
      absent: sum.absent + totals.absent,
      leave: sum.leave + totals.leave,
    }),
    { present: 0, late: 0, absent: 0, leave: 0 },
  );

async function loadMonth(
  prisma,
  { companyId, year, month, timezone, employeeId = null, departmentId = null },
) {
  const settings = await prisma.hRSettings.findUnique({
    where: { companyId },
    select: { workDays: true, publicHolidays: true },
  });
  const workDays = parseList(settings?.workDays, [1, 2, 3, 4, 5]);
  const holidays = new Set(
    parseList(settings?.publicHolidays, []).map((h) => String(h).split("T")[0]),
  );

  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const lastDay = new Date(Date.UTC(year, month, 0));
  const today = getDateStringInTimezone(new Date(), timezone);

  const days = [];
  for (let day = 1; day <= lastDay.getUTCDate(); day++) {
    const date = new Date(Date.UTC(year, month - 1, day));
    const key = dayOf(date);
    if (key > today) break;
    days.push({
      day,
      date: key,
      weekday: new Intl.DateTimeFormat("ar-EG", {
        weekday: "short",
        timeZone: "UTC",
      }).format(date),
      isWorkingDay: workDays.includes(date.getUTCDay()),
      isHoliday: holidays.has(key),
    });
  }

  // Same people as the employees page: a number on the account or an HR file here.
  const hrFiles = await prisma.employee.findMany({
    where: { companyId, userId: { not: null } },
    select: {
      userId: true,
      employeeNumber: true,
      hireDate: true,
      status: true,
      terminationDate: true,
    },
  });
  const hrFileByUser = new Map(hrFiles.map((file) => [file.userId, file]));

  const users = await prisma.user.findMany({
    where: {
      OR: [
        {
          employeeNumber: { not: null },
          OR: [
            { companyId },
            { userCompanies: { some: { companyId, isActive: true } } },
          ],
        },
        { id: { in: [...hrFileByUser.keys()] } },
      ],
      ...(employeeId ? { id: employeeId } : {}),
      ...(departmentId ? { departmentId } : {}),
    },
    include: {
      departmentRelation: { select: { id: true, name: true } },
      positionRelation: { select: { title: true } },
      userCompanies: { where: { companyId }, select: { isActive: true } },
    },
  });
  const userIds = users.map((u) => u.id);

  const [records, leaves, rejectedAttempts] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        companyId,
        date: { gte: firstDay, lte: lastDay },
        userId: { in: userIds },
      },
      select: {
        userId: true,
        date: true,
        status: true,
        checkIn: true,
        checkOut: true,
        lateMinutes: true,
        workHours: true,
        changeReason: true,
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        companyId,
        status: "APPROVED",
        userId: { in: userIds },
        startDate: { lte: lastDay },
        endDate: { gte: firstDay },
      },
      select: { userId: true, startDate: true, endDate: true },
    }),
    prisma.hrAttendanceAttempt?.findMany
      ? prisma.hrAttendanceAttempt
          .findMany({
            where: {
              companyId,
              attendanceDate: { gte: firstDay, lte: lastDay },
              userId: { in: userIds },
              result: { not: "SUCCESS" },
            },
            select: { userId: true, attendanceDate: true, result: true, reason: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const recordByUserDay = new Map(
    records.map((r) => [`${r.userId}_${dayOf(r.date)}`, r]),
  );
  const rejectedByUserDay = new Map();
  for (const att of rejectedAttempts || []) {
    const key = `${att.userId}_${dayOf(att.attendanceDate)}`;
    if (!rejectedByUserDay.has(key)) rejectedByUserDay.set(key, []);
    rejectedByUserDay.get(key).push(att);
  }

  const employees = users.map((user) => {
    const hrFile = hrFileByUser.get(user.id);
    const hireDate = user.hireDate || hrFile?.hireDate;
    const hiredOn = hireDate ? getDateStringInTimezone(hireDate, timezone) : "";
    const hasLeft =
      ["TERMINATED", "RESIGNED", "SUSPENDED", "CANCELLED"].includes(hrFile?.status) ||
      user.isActive === false ||
      user.userCompanies?.[0]?.isActive === false;
    // No end date on file: nothing can be held against them, only show real records.
    const leftOn =
      hasLeft && hrFile?.terminationDate
        ? getDateStringInTimezone(hrFile.terminationDate, timezone)
        : "";
    const ownLeaves = leaves
      .filter((l) => l.userId === user.id)
      .map((l) => [dayOf(l.startDate), dayOf(l.endDate)]);

    const totals = { present: 0, late: 0, absent: 0, leave: 0, pendingReview: 0, incomplete: 0 };
    const absentDates = [];
    const pendingReviewDates = [];
    const incompleteDates = [];
    const halfDayDates = [];
    let daysWorked = 0;
    let workHours = 0;
    let lateMinutes = 0;

    const cells = days.map((day) => {
      const key = `${user.id}_${day.date}`;
      const record = recordByUserDay.get(key);
      const dayRejected = rejectedByUserDay.get(key) || [];
      const inverted = isInvertedPunch(record);
      const status = classifyDay(day, {
        record,
        today,
        onLeave: ownLeaves.some(([from, to]) => day.date >= from && day.date <= to),
        employed: day.date >= hiredOn && (!hasLeft || day.date <= leftOn),
        hasRejectedAttempt: dayRejected.length > 0,
      });

      if (status === "PRESENT" || status === "REMOTE") totals.present++;
      else if (status === "LATE") totals.late++;
      else if (status === "LEAVE") totals.leave++;
      else if (status === "PENDING_REVIEW") {
        totals.pendingReview++;
        pendingReviewDates.push(day.date);
      } else if (status === "INCOMPLETE") {
        totals.incomplete++;
        incompleteDates.push(day.date);
      } else if (status === "ABSENT") {
        totals.absent++;
        absentDates.push(day.date);
      } else if (status === "HALF_DAY") {
        // Same split payroll uses
        totals.present += 0.5;
        totals.absent += 0.5;
        absentDates.push(day.date);
        halfDayDates.push(day.date);
      }

      // A leave or absence entered by hand still carries the form's default times
      // An inverted punch (checkOut <= checkIn) must NOT add workHours or lateMinutes until adjusted.
      const worked = hasAttendance(record) && !inverted;
      if (worked) {
        daysWorked++;
        workHours += parseFloat(record.workHours) || 0;
        lateMinutes += record.lateMinutes || 0;
      }

      const showTimes = hasAttendance(record) && status !== "LEAVE";
      return {
        status,
        checkIn: showTimes ? record.checkIn : null,
        checkOut: showTimes ? record.checkOut : null,
        lateMinutes: worked && status !== "LEAVE" ? record.lateMinutes || 0 : 0,
        ...(inverted ? { invertedPunch: true } : {}),
        ...(dayRejected.length > 0 && status === "PENDING_REVIEW"
          ? {
              rejectedAttemptsCount: dayRejected.length,
              rejectedReasons: [...new Set(dayRejected.map((a) => a.result || a.reason).filter(Boolean))],
            }
          : {}),
      };
    });

    return {
      hasLeft,
      id: user.id,
      name: `${user.firstName} ${user.lastName}`,
      employeeNumber: hrFile?.employeeNumber || user.employeeNumber || "-", // as on the employees page
      department: user.departmentRelation?.name || "بدون قسم",
      departmentId: user.departmentRelation?.id,
      position: user.positionRelation?.title || "-",
      totals,
      cells,
      absentDates,
      pendingReviewDates,
      incompleteDates,
      halfDayDates,
      daysWorked,
      workHours,
      lateMinutes,
    };
  });

  return {
    days,
    // Someone who left before this month and has nothing in it is not listed
    employees: employees.filter(
      (e) => !e.hasLeft || e.cells.some((c) => c.status !== "BEFORE_HIRE"),
    ),
  };
}

module.exports = { loadMonth, attendanceRate, sumTotals, isInvertedPunch, classifyDay };
