/** Monthly HR reports: turnover, overtime, lateness and absence. */
const { getSharedPrismaClient } = require("../sharedDatabase");
const { getDateStringInTimezone } = require("../../utils/dateUtils");
const attendanceService = require("./attendanceService");
const attendanceReports = require("./attendanceReports");

const NO_DEPARTMENT = "بدون قسم";
const APPROVED_RESIGNATION = ["APPROVED", "COMPLETED", "SETTLED"];
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // the week starts on Saturday

const round = (value, digits = 1) => Number(Number(value).toFixed(digits));
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const nameOf = (user) => `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "موظف";
/** DATE columns come back as midnight UTC, so their calendar day is the UTC one. */
const dayOf = (date) => new Date(date).toISOString().slice(0, 10);

function groupByDepartment(people) {
  const groups = new Map();
  people.forEach((person) => {
    groups.set(person.department, [...(groups.get(person.department) || []), person]);
  });
  return [...groups];
}

async function getLateAbsenceReport(companyId, year, month) {
  const { days, employees } = await attendanceReports.loadMonth(getSharedPrismaClient(), {
    companyId,
    year,
    month,
    timezone: await attendanceService.getCompanyTimezone(companyId),
  });

  const byWeekday = WEEKDAYS.map((day) => ({ day, lateCount: 0, absenceCount: 0, worked: false }));
  days.forEach((day) => {
    if (day.isWorkingDay && !day.isHoliday) {
      byWeekday[new Date(day.date).getUTCDay()].worked = true;
    }
  });

  const people = employees.map((emp) => {
    let lateCount = 0;
    let totalMinutes = 0;
    emp.cells.forEach((cell, index) => {
      const weekday = byWeekday[new Date(days[index].date).getUTCDay()];
      if (cell.status === "LATE") {
        lateCount++;
        totalMinutes += cell.lateMinutes;
        weekday.lateCount++;
      } else if (cell.status === "ABSENT") {
        weekday.absenceCount++;
      } else if (cell.status === "HALF_DAY") {
        weekday.absenceCount += 0.5;
      }
    });
    return {
      id: emp.id,
      name: emp.name,
      department: emp.department,
      lateCount,
      totalMinutes,
      absenceCount: emp.totals.absent,
    };
  });

  const totals = (group) => {
    const lateCount = sum(group, (p) => p.lateCount);
    const minutes = sum(group, (p) => p.totalMinutes);
    return {
      lateCount,
      minutes,
      absenceCount: sum(group, (p) => p.absenceCount),
      average: lateCount > 0 ? round(minutes / lateCount, 0) : 0,
    };
  };
  const all = totals(people);

  return {
    month,
    year,
    totalLateArrivals: all.lateCount,
    totalAbsences: all.absenceCount,
    totalLateMinutes: all.minutes,
    averageLateMinutes: all.average,
    byDepartment: groupByDepartment(people)
      .map(([department, group]) => {
        const own = totals(group);
        return {
          department,
          lateCount: own.lateCount,
          absenceCount: own.absenceCount,
          avgLateMinutes: own.average,
        };
      })
      .sort((a, b) => b.lateCount + b.absenceCount - (a.lateCount + a.absenceCount)),
    employees: people.filter((p) => p.lateCount > 0 || p.absenceCount > 0),
    byDayOfWeek: WEEK_ORDER.map((i) => byWeekday[i])
      .filter((d) => d.worked || d.lateCount > 0 || d.absenceCount > 0)
      .map(({ worked, ...day }) => day),
  };
}

/** Hours come from the attendance records payroll pays from; cost is what payroll calculated. */
async function getOvertimeReport(companyId, year, month) {
  const prisma = getSharedPrismaClient();
  const records = await prisma.attendance.findMany({
    where: {
      companyId,
      date: { gte: new Date(Date.UTC(year, month - 1, 1)), lte: new Date(Date.UTC(year, month, 0)) },
      overtimeHours: { gt: 0 },
    },
    select: { userId: true, date: true, overtimeHours: true },
  });
  const userIds = [...new Set(records.map((r) => r.userId))];

  const [users, payrolls] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        departmentRelation: { select: { name: true } },
      },
    }),
    prisma.payroll.findMany({
      where: { companyId, month, year, userId: { in: userIds }, overtimeHours: { gt: 0 } },
      select: { userId: true, overtimeAmount: true },
    }),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));
  const costByUser = new Map(payrolls.map((p) => [p.userId, Number(p.overtimeAmount) || 0]));

  const people = userIds
    .map((id) => ({
      id,
      name: nameOf(userById.get(id)),
      department: userById.get(id)?.departmentRelation?.name || NO_DEPARTMENT,
      hours: round(sum(records.filter((r) => r.userId === id), (r) => Number(r.overtimeHours)), 2),
      cost: costByUser.has(id) ? costByUser.get(id) : null, // null: payroll has not priced it yet
    }))
    .sort((a, b) => b.hours - a.hours);

  const hoursOf = (group) => round(sum(group, (p) => p.hours), 2);
  const costOf = (group) => round(sum(group, (p) => p.cost ?? 0), 2);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const byWeek = [];
  for (let from = 1; from <= lastDay; from += 7) {
    const to = Math.min(from + 6, lastDay);
    byWeek.push({
      week: `من ${from} إلى ${to}`,
      hours: round(
        sum(
          records.filter((r) => {
            const day = new Date(r.date).getUTCDate();
            return day >= from && day <= to;
          }),
          (r) => Number(r.overtimeHours),
        ),
        2,
      ),
    });
  }

  return {
    month,
    year,
    totalOvertimeHours: hoursOf(people),
    totalOvertimeCost: costOf(people),
    unpricedEmployees: people.filter((p) => p.cost === null).length,
    employeesWithOvertime: people.length,
    averageOvertimePerEmployee: people.length > 0 ? round(hoursOf(people) / people.length) : 0,
    byDepartment: groupByDepartment(people)
      .map(([department, group]) => ({
        department,
        hours: hoursOf(group),
        cost: costOf(group),
        employees: group.length,
      }))
      .sort((a, b) => b.hours - a.hours),
    employees: people,
    byWeek,
  };
}

/** Everyone who works or worked here, with the day they started and the day they left. */
async function loadEmployment(prisma, companyId, timezone) {
  const hrFiles = await prisma.employee.findMany({
    where: { companyId, userId: { not: null } },
    select: {
      id: true,
      userId: true,
      hireDate: true,
      status: true,
      terminationDate: true,
      terminationReason: true,
    },
  });
  const fileByUser = new Map(hrFiles.map((file) => [file.userId, file]));
  const userByFile = new Map(hrFiles.map((file) => [file.id, file.userId]));

  const [users, resignations] = await Promise.all([
    // Same people as the attendance reports
    prisma.user.findMany({
      where: {
        OR: [
          {
            employeeNumber: { not: null },
            OR: [{ companyId }, { userCompanies: { some: { companyId, isActive: true } } }],
          },
          { id: { in: [...fileByUser.keys()] } },
        ],
      },
      include: {
        departmentRelation: { select: { name: true } },
        userCompanies: { where: { companyId }, select: { isActive: true } },
      },
    }),
    prisma.resignation.findMany({
      where: { companyId, status: { in: APPROVED_RESIGNATION } },
      orderBy: { lastWorkingDay: "asc" },
      select: {
        userId: true,
        employeeRelId: true,
        lastWorkingDay: true,
        actualLastDay: true,
        reason: true,
      },
    }),
  ]);
  // Ordered oldest first, so the latest resignation of a person is the one kept
  const resignationByUser = new Map(
    resignations.map((r) => [r.userId || userByFile.get(r.employeeRelId), r]),
  );
  // Approving a resignation does not end the job here: whoever still checks in afterwards stayed
  const lastSeen = await prisma.attendance.groupBy({
    by: ["userId"],
    where: { companyId, userId: { in: [...resignationByUser.keys()].filter(Boolean) }, checkIn: { not: null } },
    _max: { date: true },
  });
  const lastSeenByUser = new Map(lastSeen.map((row) => [row.userId, dayOf(row._max.date)]));

  return users.map((user) => {
    const file = fileByUser.get(user.id);
    const hireDate = user.hireDate || file?.hireDate;
    const hiredOn = hireDate ? getDateStringInTimezone(hireDate, timezone) : "";
    const person = {
      department: user.departmentRelation?.name || NO_DEPARTMENT,
      hiredOn,
      leftOn: null,
      exitType: null,
      reason: null,
      leftWithoutDate: false,
    };

    const resignation = resignationByUser.get(user.id);
    const lastDay = resignation && dayOf(resignation.actualLastDay || resignation.lastWorkingDay);
    const stayed = lastDay && lastSeenByUser.get(user.id) > lastDay;
    if (lastDay && lastDay >= hiredOn && !stayed) {
      return { ...person, leftOn: lastDay, exitType: "RESIGNATION", reason: resignation.reason };
    }
    const fileEnded = ["TERMINATED", "RESIGNED"].includes(file?.status);
    if (fileEnded && file.terminationDate) {
      return {
        ...person,
        leftOn: getDateStringInTimezone(file.terminationDate, timezone),
        exitType: file.status === "RESIGNED" ? "RESIGNATION" : "TERMINATION",
        reason: file.terminationReason,
      };
    }
    return {
      ...person,
      leftWithoutDate:
        fileEnded || user.isActive === false || user.userCompanies?.[0]?.isActive === false,
    };
  });
}

async function getTurnoverReport(companyId, year, month) {
  const timezone = await attendanceService.getCompanyTimezone(companyId);
  const people = await loadEmployment(getSharedPrismaClient(), companyId, timezone);

  const firstDay = dayOf(Date.UTC(year, month - 1, 1));
  const monthEnd = dayOf(Date.UTC(year, month, 0));
  const today = getDateStringInTimezone(new Date(), timezone);
  const lastDay = monthEnd < today ? monthEnd : today; // a planned exit has not happened yet
  const inMonth = (day) => Boolean(day) && day >= firstDay && day <= lastDay;

  const count = (group) => {
    const dated = group.filter((p) => !p.leftWithoutDate);
    const opening = dated.filter((p) => p.hiredOn < firstDay && (!p.leftOn || p.leftOn >= firstDay));
    const hires = dated.filter((p) => inMonth(p.hiredOn));
    const exits = [...opening, ...hires].filter((p) => inMonth(p.leftOn));
    const closing = opening.length + hires.length - exits.length;
    const average = (opening.length + closing) / 2;
    const stayed = opening.filter((p) => !exits.includes(p)).length;
    return {
      exits,
      hires: hires.length,
      closing,
      staff: [...opening, ...hires].filter((p) => !exits.includes(p)),
      turnoverRate: average > 0 ? round((exits.length / average) * 100) : 0,
      retentionRate: opening.length > 0 ? round((stayed / opening.length) * 100) : null,
    };
  };
  const all = count(people);

  const reasons = new Map();
  all.exits.forEach((p) => {
    const reason = String(p.reason || "").trim() || "غير محدد";
    reasons.set(reason, (reasons.get(reason) || 0) + 1);
  });
  const tenures = all.staff
    .filter((p) => p.hiredOn)
    .map((p) => (new Date(lastDay) - new Date(p.hiredOn)) / (365.25 * 24 * 3600 * 1000));

  return {
    month,
    year,
    totalEmployees: all.closing,
    newHires: all.hires,
    resignations: all.exits.filter((p) => p.exitType === "RESIGNATION").length,
    terminations: all.exits.filter((p) => p.exitType === "TERMINATION").length,
    turnoverRate: all.turnoverRate,
    retentionRate: all.retentionRate,
    averageTenure: tenures.length > 0 ? round(sum(tenures, (t) => t) / tenures.length) : null,
    leftWithoutDate: people.filter((p) => p.leftWithoutDate).length,
    byDepartment: groupByDepartment(people)
      .map(([department, group]) => {
        const own = count(group);
        return {
          department,
          employees: own.closing,
          newHires: own.hires,
          exits: own.exits.length,
          turnoverRate: own.turnoverRate,
        };
      })
      .filter((d) => d.employees > 0 || d.exits > 0)
      .sort((a, b) => b.exits - a.exits || b.employees - a.employees),
    exitReasons: [...reasons]
      .map(([reason, total]) => ({
        reason,
        count: total,
        percentage: round((total / all.exits.length) * 100),
      }))
      .sort((a, b) => b.count - a.count),
  };
}

module.exports = { getLateAbsenceReport, getOvertimeReport, getTurnoverReport };
