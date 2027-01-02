/**
 * ⏰ Attendance Service
 * خدمة إدارة الحضور والانصراف
 */

const {
  getSharedPrismaClient,
  executeWithRetry,
} = require("../sharedDatabase");
const { validateAttendanceData } = require("../../utils/hrValidation");
const {
  DuplicateAttendanceError,
  AttendanceError,
  NotFoundError,
} = require("../../utils/hrErrors");
const { v4: uuidv4 } = require("uuid");
const {
  isWithinGeofence,
  formatGeofenceError,
  formatWeakAccuracyMessage,
  classifyGeofenceFailure,
} = require("../../utils/geoUtils");
const { ipMatchesAllowlist } = require("../../utils/ipMatch");
const {
  getNowInEgypt,
  getStartOfDayInEgypt,
  getEndOfDayInEgypt,
  getNowInTimezone,
  getStartOfDayInTimezone,
  getEndOfDayInTimezone,
  getDateStringInTimezone,
  toStartOfDay,
  toEndOfDay,
  combineDateAndTime,
  normalizeDateForDb,
  getDateRange,
} = require("../../utils/dateUtils");
const {
  getEffectiveShiftAssignmentForDate,
  getEffectiveShiftForDate,
  getEffectiveShiftForDateOrDefault,
} = require("./shiftAssignmentResolver");
// تفعيل بعد تحويل autoDeductionService لاستخدام Prisma
const autoDeductionService = require("./autoDeductionService");
const attendanceReports = require("./attendanceReports");
const whatsAppNotificationService = require("../whatsapp/WhatsAppNotificationService");
const socketService = require("../socketService");
const hrNotificationService = require("./hrNotificationService");
const businessGoalService = require("../businessGoalService");

const AUTO_CLOSE_REVIEW_STATUSES = [
  "PENDING",
  "REVIEWED",
  "ADJUSTED",
  "DISMISSED",
];

// "ALL" (any case) means no filter. OVERTIME is a UI-only label: attendance on a
// rest day is stored as WEEKEND with a check-in (see resolveRestDayMetrics).
function buildStatusWhere(status) {
  const value = String(status || "ALL").toUpperCase();
  if (value === "ALL") return {};
  if (value === "OVERTIME") {
    return { status: "WEEKEND", checkIn: { not: null } };
  }
  return { status: value };
}

function parseDbDateInput(value, timezone = "Africa/Cairo") {
  if (!value) return null;

  if (value instanceof Date) {
    return normalizeDateForDb(value, timezone);
  }

  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }

  return normalizeDateForDb(new Date(value), timezone);
}

class AttendanceService {
  DAY_NAME_TO_NUMBER = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };

  NUMBER_TO_DAY_NAME = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];

  DEFAULT_WORK_DAYS = [0, 1, 2, 3, 4, 6]; // Saturday through Thursday
  DEFAULT_REST_DAYS = [5]; // Friday

  constructor() {
    // Don't initialize prisma here - get it dynamically
  }

  parseDayList(raw) {
    if (!raw) return [];
    let list = raw;
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = list.split(",").map((s) => s.trim());
      }
    }
    if (!Array.isArray(list)) return [];
    return list
      .map((item) => {
        if (typeof item === "number" && item >= 0 && item <= 6) return item;
        if (typeof item === "string") {
          const lower = item.trim().toLowerCase();
          if (this.DAY_NAME_TO_NUMBER[lower] !== undefined) {
            return this.DAY_NAME_TO_NUMBER[lower];
          }
          const num = Number(lower);
          if (!isNaN(num) && num >= 0 && num <= 6) return num;
        }
        return null;
      })
      .filter((n) => n !== null);
  }

  parseWorkAndRestDays(workDaysRaw, restDaysRaw = null) {
    const parsedWork = this.parseDayList(workDaysRaw);
    const parsedRest = this.parseDayList(restDaysRaw);

    let workDays = parsedWork.length > 0 ? [...new Set(parsedWork)] : null;
    let restDays = parsedRest.length > 0 ? [...new Set(parsedRest)] : null;

    if (!workDays && !restDays) {
      workDays = [...this.DEFAULT_WORK_DAYS];
      restDays = [...this.DEFAULT_REST_DAYS];
    } else if (workDays && !restDays) {
      restDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !workDays.includes(d));
    } else if (!workDays && restDays) {
      workDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !restDays.includes(d));
    }

    return {
      workDays: workDays.sort((a, b) => a - b),
      restDays: restDays.sort((a, b) => a - b),
    };
  }

  getDayOfWeekInTimezone(date, timezone = "Africa/Cairo") {
    const d = date instanceof Date ? date : new Date(date);
    const dateStr = getDateStringInTimezone(d, timezone);
    const [y, m, day] = dateStr.split("-").map(Number);
    const localDate = new Date(Date.UTC(y, m - 1, day));
    return localDate.getUTCDay();
  }

  isRestDay(date, settings = null, timezone = "Africa/Cairo") {
    const dow = this.getDayOfWeekInTimezone(date, timezone);
    const { restDays } = this.parseWorkAndRestDays(
      settings?.workDays,
      settings?.restDays || settings?.weeklyRestDays,
    );
    return restDays.includes(dow);
  }

  /**
   * توحيد مصدر إعدادات بداية العمل والتأخير
   * @param {Object|null} shift
   * @param {Object|null} latenessRules
   * @param {Object|null} settings
   */
  resolveShiftAndLatenessRules(shift = null, latenessRules = null, settings = null) {
    const workStartTime =
      shift?.startTime ||
      latenessRules?.workStartTime ||
      settings?.workStartTime ||
      "10:00";

    let allowanceMinutes = 10;
    const hasExplicitRules = Boolean(latenessRules);

    if (latenessRules?.latestAllowedTime && latenessRules?.workStartTime) {
      const [latH, latM] = latenessRules.latestAllowedTime.split(":").map(Number);
      const [wH, wM] = latenessRules.workStartTime.split(":").map(Number);
      const diff = (latH * 60 + latM) - (wH * 60 + wM);
      if (!isNaN(diff) && diff >= 0) {
        allowanceMinutes = diff;
      }
    } else if (settings?.lateGracePeriod !== undefined || settings?.lateThresholdMinutes !== undefined) {
      const parsed = Number(settings.lateGracePeriod ?? settings.lateThresholdMinutes);
      if (!isNaN(parsed) && parsed >= 0) {
        allowanceMinutes = parsed;
      }
    } else if (settings?.lateThreshold !== undefined) {
      const parsed = Number(settings.lateThreshold);
      if (!isNaN(parsed) && parsed >= 0) {
        allowanceMinutes = parsed;
      }
    }

    let latestAllowedTime = latenessRules?.latestAllowedTime || "10:10";
    if (shift?.startTime && shift.startTime !== (latenessRules?.workStartTime || "10:00")) {
      const [sH, sM] = shift.startTime.split(":").map(Number);
      const totalAllowedM = sH * 60 + sM + allowanceMinutes;
      const allowedH = Math.floor(totalAllowedM / 60) % 24;
      const allowedM = totalAllowedM % 60;
      latestAllowedTime = `${String(allowedH).padStart(2, "0")}:${String(allowedM).padStart(2, "0")}`;
    }

    return {
      workStartTime,
      latestAllowedTime,
      allowanceMinutes,
      hasExplicitRules,
    };
  }

  /**
   * Helper to resolve rest day attendance metrics consistently across all paths.
   * On rest days:
   * - status: "WEEKEND"
   * - lateMinutes: 0
   * - earlyLeaveMinutes: 0
   * - workHours: full presence duration
   * - overtimeHours: max(0, (checkOut - scheduledEnd) / 3600000) using shift.endTime || settings.workEndTime (fallback 18:00)
   */
  resolveRestDayMetrics(optionsOrCheckIn, checkOutParam, shiftParam, settingsParam, timezoneParam = "Africa/Cairo", recordDateParam = null) {
    let checkIn = optionsOrCheckIn;
    let checkOut = checkOutParam;
    let shift = shiftParam;
    let settings = settingsParam;
    let timezone = timezoneParam;
    let recordDate = recordDateParam;

    if (optionsOrCheckIn && typeof optionsOrCheckIn === "object" && !(optionsOrCheckIn instanceof Date)) {
      ({
        checkIn = null,
        checkOut = null,
        shift = null,
        settings = null,
        timezone = "Africa/Cairo",
        recordDate = null,
      } = optionsOrCheckIn);
    }

    let workHours = 0;
    if (checkIn && checkOut) {
      const startMs = new Date(checkIn).getTime();
      const endMs = new Date(checkOut).getTime();
      if (endMs > startMs) {
        workHours = Math.round(((endMs - startMs) / 3600000) * 100) / 100;
      }
    }

    let overtimeHours = 0;
    if (checkOut) {
      const workEndTime = shift?.endTime || settings?.workEndTime || "18:00";
      const baseDate = recordDate || checkIn || checkOut;
      const scheduledEnd = combineDateAndTime(baseDate, workEndTime, timezone);

      if (shift?.startTime && shift?.endTime && scheduledEnd) {
        const [startH, startM] = shift.startTime.split(":").map(Number);
        const [endH, endM] = shift.endTime.split(":").map(Number);
        if (endH < startH || (endH === startH && endM < startM)) {
          scheduledEnd.setUTCDate(scheduledEnd.getUTCDate() + 1);
        }
      }

      if (scheduledEnd) {
        const checkOutMs = new Date(checkOut).getTime();
        const endMs = scheduledEnd.getTime();
        if (checkOutMs > endMs) {
          overtimeHours = Math.round(((checkOutMs - endMs) / 3600000) * 100) / 100;
        }
      }
    }

    return {
      isRestDay: true,
      status: "WEEKEND",
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      workHours,
      overtimeHours,
    };
  }

  classifyAttendanceRecord({
    recordDate,
    checkIn,
    checkOut,
    settings = null,
    timezone = "Africa/Cairo",
    shift = null,
    latenessRules = null,
  }) {
    const isRest = this.isRestDay(recordDate || checkIn, settings, timezone);

    let workHours = 0;
    if (checkIn && checkOut) {
      const startMs = new Date(checkIn).getTime();
      const endMs = new Date(checkOut).getTime();
      if (endMs > startMs) {
        workHours = parseFloat(((endMs - startMs) / (1000 * 60 * 60)).toFixed(2));
      }
    }

    if (isRest) {
      return this.resolveRestDayMetrics({
        recordDate: recordDate || checkIn,
        checkIn,
        checkOut,
        shift,
        settings,
        timezone,
      });
    }

    // Normal working day
    let lateMinutes = 0;
    let earlyLeaveMinutes = 0;
    let status = "PRESENT";

    if (checkIn) {
      const config = this.resolveShiftAndLatenessRules(shift, latenessRules, settings);
      const [h, m] = config.workStartTime.split(":").map(Number);
      const checkInParts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date(checkIn));
      const actualH = Number(checkInParts.find((p) => p.type === "hour")?.value || 0);
      const actualM = Number(checkInParts.find((p) => p.type === "minute")?.value || 0);

      const actualMinutesOfDay = actualH * 60 + actualM;
      const scheduledMinutesOfDay = h * 60 + m;

      const latestAllowedMinutesOfDay = scheduledMinutesOfDay + config.allowanceMinutes;
      if (actualMinutesOfDay > latestAllowedMinutesOfDay) {
        lateMinutes = actualMinutesOfDay - latestAllowedMinutesOfDay;
        status = "LATE";
      } else {
        lateMinutes = 0;
        status = "PRESENT";
      }
    }

    if (checkOut) {
      const workEndTime = shift?.endTime || settings?.workEndTime || "18:00";
      const [endH, endM] = workEndTime.split(":").map(Number);
      const checkOutParts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date(checkOut));
      const actualEndH = Number(checkOutParts.find((p) => p.type === "hour")?.value || 0);
      const actualEndM = Number(checkOutParts.find((p) => p.type === "minute")?.value || 0);

      const actualEndMinutesOfDay = actualEndH * 60 + actualEndM;
      const scheduledEndMinutesOfDay = endH * 60 + endM;

      if (actualEndMinutesOfDay < scheduledEndMinutesOfDay) {
        const diffEarly = scheduledEndMinutesOfDay - actualEndMinutesOfDay;
        const earlyGrace = Number(settings?.earlyLeaveGracePeriod || 15);
        if (diffEarly > earlyGrace) {
          earlyLeaveMinutes = diffEarly;
        }
      }
    }

    return {
      isRestDay: false,
      status,
      lateMinutes,
      earlyLeaveMinutes,
      workHours,
      overtimeHours: 0,
    };
  }

  get prisma() {
    return this._prisma || getSharedPrismaClient();
  }

  set prisma(val) {
    this._prisma = val;
  }

  async getActiveCompanyUserIds(companyId) {
    if (!companyId) return [];

    const userCompanyRows = await this.prisma.userCompany.findMany({
      where: {
        companyId: String(companyId),
        isActive: true,
      },
      select: {
        userId: true,
      },
    });

    return userCompanyRows.map((r) => r.userId);
  }

  /**
   * الحصول على المنطقة الزمنية للشركة
   */
  async getCompanyTimezone(companyId) {
    try {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { timezone: true },
      });
      return company?.timezone || "Africa/Cairo";
    } catch (error) {
      console.error("❌ Error fetching company timezone:", error);
      return "Africa/Cairo";
    }
  }

  /**
   * جلب تعيين المناوبة الساري للموظف لتاريخ معين
   * إذا لم يوجد تعيين لنفس اليوم، نستخدم آخر تعيين سابق له.
   */
  async getEmployeeShiftAssignmentForDate(
    companyId,
    employeeId,
    date,
    timezone = null,
  ) {
    try {
      const targetTimezone =
        timezone || (await this.getCompanyTimezone(companyId));
      return await getEffectiveShiftAssignmentForDate(
        this.prisma,
        companyId,
        employeeId,
        date,
        targetTimezone,
      );
    } catch (error) {
      console.error("❌ Error getting employee shift assignment:", error);
      return null;
    }
  }

  /**
   * جلب مناوبة الموظف السارية لتاريخ معين
   * إذا لم يوجد تعيين لنفس اليوم، نستخدم آخر تعيين سابق له.
   */
  async getEmployeeShiftForDate(companyId, employeeId, date, timezone = null) {
    try {
      const targetTimezone =
        timezone || (await this.getCompanyTimezone(companyId));
      return await getEffectiveShiftForDateOrDefault(
        this.prisma,
        companyId,
        employeeId,
        date,
        targetTimezone,
      );
    } catch (error) {
      console.error("❌ Error getting employee shift:", error);
      return null;
    }
  }

  formatAutoCloseAudit(audit) {
    if (!audit) {
      return null;
    }

    return {
      ...audit,
      isAutoClosed: Boolean(audit.autoClosedAt),
    };
  }

  isMissingAutoCloseAuditTable(error) {
    return (
      error?.code === "P2021" &&
      (error?.meta?.modelName === "AttendanceAutoCloseAudit" ||
        error?.meta?.table === "public.hr_attendance_auto_close_audits")
    );
  }

  getDefaultAutoCloseSummary() {
    return {
      total: 0,
      pending: 0,
      reviewed: 0,
      adjusted: 0,
      dismissed: 0,
    };
  }

  async createInAppNotification(
    companyId,
    userId,
    title,
    message,
    type,
    data = {},
  ) {
    try {
      const notification = await this.prisma.notification.create({
        data: {
          companyId,
          userId,
          title,
          message,
          type,
          data,
        },
      });

      socketService.sendToUser(userId, "notification:new", notification);
      return notification;
    } catch (error) {
      console.error("❌ Error creating in-app notification:", error);
      return null;
    }
  }

  buildAutoCloseAuditWhere(
    companyId,
    options = {},
    validUserIds = null,
    timezone = "Africa/Cairo",
  ) {
    const where = {
      companyId,
      autoClosedAt: { not: null },
    };

    if (options.employeeId) {
      if (
        Array.isArray(validUserIds) &&
        validUserIds.length > 0 &&
        !validUserIds.includes(options.employeeId)
      ) {
        where.userId = { in: [] };
      } else {
        where.userId = options.employeeId;
      }
    } else if (Array.isArray(validUserIds)) {
      where.userId = { in: validUserIds };
    }

    if (options.startDate || options.endDate) {
      where.attendanceDate = {};

      if (options.startDate) {
        where.attendanceDate.gte = parseDbDateInput(
          options.startDate,
          timezone,
        );
      }

      if (options.endDate) {
        where.attendanceDate.lte = parseDbDateInput(options.endDate, timezone);
      }
    }

    return where;
  }

  async getAutoCloseSummary(
    companyId,
    options = {},
    validUserIds = null,
    timezone = "Africa/Cairo",
  ) {
    try {
      const baseWhere = this.buildAutoCloseAuditWhere(
        companyId,
        options,
        validUserIds,
        timezone,
      );

      const [total, pending, reviewed, adjusted, dismissed] = await Promise.all(
        [
          this.prisma.attendanceAutoCloseAudit.count({ where: baseWhere }),
          this.prisma.attendanceAutoCloseAudit.count({
            where: {
              ...baseWhere,
              reviewStatus: "PENDING",
            },
          }),
          this.prisma.attendanceAutoCloseAudit.count({
            where: {
              ...baseWhere,
              reviewStatus: "REVIEWED",
            },
          }),
          this.prisma.attendanceAutoCloseAudit.count({
            where: {
              ...baseWhere,
              reviewStatus: "ADJUSTED",
            },
          }),
          this.prisma.attendanceAutoCloseAudit.count({
            where: {
              ...baseWhere,
              reviewStatus: "DISMISSED",
            },
          }),
        ],
      );

      return {
        total,
        pending,
        reviewed,
        adjusted,
        dismissed,
      };
    } catch (error) {
      if (this.isMissingAutoCloseAuditTable(error)) {
        return this.getDefaultAutoCloseSummary();
      }

      throw error;
    }
  }

  /**
   * التحقق من طريقة إثبات التواجد (نطاق جغرافي / شبكة الفرع / عمل عن بعد / إدخال إداري)
   * يسجّل كل محاولة بصمة — ناجحة أو مرفوضة — في hr_attendance_attempts قبل أي رد.
   * @returns {Promise<{method: string, attemptId: string|null}>}
   */
  async _verifyPunch({ companyId, userId, action, data = {}, context = {}, attendanceDate, hrSettings }) {
    const parsedLocation = (() => {
      if (!data.location) return null;
      try {
        return typeof data.location === "string" ? JSON.parse(data.location) : data.location;
      } catch (e) {
        return null;
      }
    })();

    const effectiveSettings = hrSettings || await this.prisma.hRSettings.findFirst({
      where: { companyId },
    });

    const clientIp = context?.ip || context?.clientIp || data?.clientIp || null;
    const rawFingerprint = context?.deviceFingerprint || data?.fingerprint || context?.fingerprint || null;
    const deviceFingerprint = rawFingerprint ? String(rawFingerprint).trim() : null;
    let resolvedDeviceId = context?.deviceId || data?.deviceId || null;
    let resolvedDeviceName = context?.deviceName || null;
    let resolvedDeviceType = context?.deviceType || null;

    if (deviceFingerprint && this.prisma?.userDevice) {
      try {
        let regDevice = await this.prisma.userDevice.findFirst({
          where: { companyId, fingerprint: deviceFingerprint },
          select: { id: true, deviceName: true, deviceType: true },
        });
        if (!regDevice && typeof this.prisma.userDevice.create === 'function') {
          const deviceService = require('../deviceService');
          const clientType = data.method === 'desktop_workspace' ? 'DESKTOP' : 'WEB';
          const fallbackName = String(context?.userAgent || '').includes('Mobile')
            ? 'هاتف الموظف'
            : (clientType === 'DESKTOP' ? 'تطبيق سطح المكتب' : 'متصفح الموظف');
          const reg = await deviceService.registerDevice({
            companyId,
            userId,
            fingerprint: deviceFingerprint,
            deviceName: resolvedDeviceName || fallbackName,
            clientType,
            ipAddress: clientIp,
          });
          regDevice = reg?.device || null;
        }
        if (regDevice) {
          resolvedDeviceId = resolvedDeviceId || regDevice.id;
          resolvedDeviceName = resolvedDeviceName || regDevice.deviceName;
          resolvedDeviceType = regDevice.deviceType || resolvedDeviceType;
        }
      } catch (devSyncErr) {
        // Non-fatal: device registration must never block attendance check-in/out
      }
    }

    const accuracyRaw = Number(parsedLocation?.accuracy);
    const baseAttempt = {
      companyId,
      userId,
      action,
      attendanceDate,
      latitude: Number.isFinite(Number(parsedLocation?.latitude)) ? Number(parsedLocation.latitude) : null,
      longitude: Number.isFinite(Number(parsedLocation?.longitude)) ? Number(parsedLocation.longitude) : null,
      accuracyMeters: Number.isFinite(accuracyRaw) ? Math.round(accuracyRaw) : null,
      clientIp,
      userAgent: context?.userAgent || null,
      deviceType: resolvedDeviceType,
      ...(deviceFingerprint ? { deviceFingerprint } : {}),
      ...(resolvedDeviceId ? { deviceId: resolvedDeviceId } : {}),
      ...(resolvedDeviceName ? { deviceName: resolvedDeviceName } : {}),
      method: data?.method || null,
      workMode: data?.workMode || null,
    };

    const logAttempt = async (result, extra = {}) => {
      try {
        const row = await this.prisma.hrAttendanceAttempt.create({
          data: { ...baseAttempt, result, ...extra },
        });
        return row.id;
      } catch (logErr) {
        console.warn("⚠️ [ATTENDANCE-ATTEMPT] Failed to log attempt:", logErr?.message || logErr);
        return null;
      }
    };

    const punchLabel = action === "CHECK_OUT" ? "الانصراف" : "الحضور";
    const defaultMethod = data.method || "self_service";

    // 1) النطاق الجغرافي مقفول → بصمة عادية
    if (!effectiveSettings || !effectiveSettings.geofenceEnabled) {
      const attemptId = await logAttempt("SUCCESS", { reason: "geofence_disabled" });
      return { method: defaultMethod, attemptId };
    }

    // 2) إدخال يدوي إداري فقط (الدور من السيرفر، وليس من البودي)
    const actorRole = String(context?.actorRole || "").toUpperCase();
    const isAdminActor = ["SUPER_ADMIN", "COMPANY_ADMIN", "OWNER", "MANAGER"].includes(actorRole);
    if (data.method === "manual" && isAdminActor) {
      const attemptId = await logAttempt("SUCCESS", { reason: "manual_admin_entry" });
      return { method: "manual", attemptId };
    }

    // 3) العمل من المنزل لا يُعفى إلا لو الشركة مفعّلة السماح بذلك
    if (data.workMode === "HOME" && effectiveSettings.allowRemoteCheckIn === true) {
      const attemptId = await logAttempt("SUCCESS", { reason: "remote_work_allowed" });
      return { method: "home", attemptId };
    }

    // 4) التحقق من شبكة الفرع (IP عام للفرع أو SSID واي فاي) كبديل للنطاق الجغرافي
    // الكمبيوترات المكتبية لا تمتلك شريحة GPS، وتعتمد على شبكة الفرع كبديل موثوق
    const isBranchNetworkEnabled = effectiveSettings?.branchNetworkEnabled === true;

    const clientSsid = String(data.wifiSsid || data.networkSsid || context.wifiSsid || "").trim();
    const branchSsidMatch = Boolean(
      isBranchNetworkEnabled &&
      clientSsid &&
      (
        (effectiveSettings?.branchWifiSsid && clientSsid.toLowerCase() === String(effectiveSettings.branchWifiSsid).toLowerCase().trim()) ||
        (effectiveSettings?.branchNetworkLabel && clientSsid.toLowerCase() === String(effectiveSettings.branchNetworkLabel).toLowerCase().trim())
      )
    );

    const branchIpMatch = Boolean(
      isBranchNetworkEnabled &&
      clientIp &&
      ipMatchesAllowlist(clientIp, effectiveSettings?.branchIpAllowlist),
    );

    if (branchIpMatch || branchSsidMatch) {
      const attemptId = await logAttempt("SUCCESS", {
        branchIpMatch: Boolean(branchIpMatch),
        reason: branchSsidMatch ? "branch_network_ssid" : "branch_network",
      });
      return { method: "network", attemptId };
    }

    // 🏢 4.5) جهاز الشركة المكتبي المصرح به (OFFICE device أو جهاز مكتبي معتمد)
    // أجهزة سطح المكتب المعتمدة والموجودة في مقر الشركة لا تمتلك شريحة GPS
    // التحقق من بصمة الجهاز المعتمدة يعفي من GPS ويوثق التواجد داخل مقر العمل
    if ((deviceFingerprint || resolvedDeviceId) && this.prisma?.userDevice?.findFirst) {
      try {
        const registeredDevice = await this.prisma.userDevice.findFirst({
          where: {
            companyId,
            ...(resolvedDeviceId ? { id: resolvedDeviceId } : { fingerprint: deviceFingerprint }),
          },
        });

        if (registeredDevice) {
          const isOfficeOrApprovedDesktop =
            registeredDevice.deviceType === "OFFICE" ||
            (registeredDevice.clientType === "DESKTOP" && registeredDevice.isApproved !== false);

          if (isOfficeOrApprovedDesktop && registeredDevice.isApproved !== false) {
            const attemptId = await logAttempt("SUCCESS", {
              reason: "office_device_verified",
              branchIpMatch,
              method: data.method === "desktop_workspace" ? "desktop_workspace" : "office_device",
              deviceType: "OFFICE",
            });
            return {
              method: data.method === "desktop_workspace" ? "desktop_workspace" : "office_device",
              attemptId,
              deviceName: registeredDevice.deviceName,
            };
          } else if (registeredDevice.isApproved === false) {
            const attemptId = await logAttempt("ERROR", {
              reason: "device_not_approved",
              branchIpMatch,
              deviceType: registeredDevice.deviceType,
            });
            const error = new AttendanceError("جهاز الشركة غير معتمد من قِبل الإدارة. يرجى مراجعة مسؤول النظام.");
            error.statusCode = 403;
            error.geofenceData = {
              failure: "DEVICE_NOT_APPROVED",
              attemptId,
              requiresLocation: false,
            };
            throw error;
          }
        }
      } catch (devCheckErr) {
        if (devCheckErr instanceof AttendanceError) throw devCheckErr;
        console.warn("⚠️ [ATTENDANCE] Error verifying office device:", devCheckErr?.message || devCheckErr);
      }
    }

    // إذا كان الطلب قادماً من تطبيق سطح المكتب ولم يكن الجهاز مسجلاً كـ OFFICE
    if (data.method === "desktop_workspace") {
      const attemptId = await logAttempt("GEOFENCE_FAILED", {
        reason: "unverified_desktop_workspace_device",
        branchIpMatch,
      });
      const error = new AttendanceError("البصمة التلقائية من تطبيق سطح المكتب تتطلب اعتماد الجهاز كجهاز شركة (OFFICE) في لوحة التحكم.");
      error.statusCode = 403;
      error.geofenceData = {
        failure: "DEVICE_CLASSIFICATION_REQUIRED",
        attemptId,
        requiresLocation: false,
      };
      throw error;
    }

    // 5) مفيش موقع أصلاً
    if (!data.location) {
      const attemptId = await logAttempt("LOCATION_MISSING", { branchIpMatch: false });
      const error = new AttendanceError(
        `يجب السماح بالوصول للموقع لتسجيل ${punchLabel} من المكتب، أو البصم من جهاز الشركة المعتمد`,
      );
      error.statusCode = 403;
      error.geofenceData = {
        requiresLocation: true,
        failure: "LOCATION_MISSING",
        attemptId,
        canRequestException: true,
        branchNetworkEnabled: Boolean(hrSettings.branchNetworkEnabled),
      };
      throw error;
    }

    if (!parsedLocation) {
      await logAttempt("ERROR", { branchIpMatch: false, reason: "invalid_location_payload" });
      throw new AttendanceError("بيانات الموقع غير صحيحة");
    }

    if (!hrSettings.officeLatitude || !hrSettings.officeLongitude) {
      await logAttempt("ERROR", { branchIpMatch: false, reason: "office_coordinates_missing" });
      throw new AttendanceError("لم يتم تحديد موقع المكتب. يرجى التواصل مع الإدارة.");
    }

    const geofenceCheck = isWithinGeofence(
      parsedLocation.latitude,
      parsedLocation.longitude,
      Number(hrSettings.officeLatitude),
      Number(hrSettings.officeLongitude),
      hrSettings.geofenceRadius || 200,
      parsedLocation.accuracy,
    );
    const accuracy = Number(parsedLocation.accuracy) || 0;
    const distanceExtra = {
      branchIpMatch: false,
      distanceMeters: Math.round(geofenceCheck.distance),
      effectiveDistanceMeters: Math.round(geofenceCheck.effectiveDistance),
      allowedRadiusMeters: geofenceCheck.allowedRadius,
    };

    if (geofenceCheck.isWithin) {
      const attemptId = await logAttempt("SUCCESS", { ...distanceExtra, reason: "inside_geofence" });
      return { method: defaultMethod, attemptId };
    }

    const failure = classifyGeofenceFailure({
      distance: geofenceCheck.distance,
      effectiveDistance: geofenceCheck.effectiveDistance,
      allowedRadius: geofenceCheck.allowedRadius,
      accuracy,
    });
    const attemptId = await logAttempt(
      failure === "WEAK_ACCURACY" ? "WEAK_ACCURACY" : "GEOFENCE_FAILED",
      { ...distanceExtra, reason: failure.toLowerCase() },
    );

    const isDesktopDevice = String(context?.deviceType).toUpperCase() === "DESKTOP" ||
      /windows nt|macintosh|linux/i.test(context?.userAgent || "");

    let message;
    if (failure === "WEAK_ACCURACY") {
      message = isDesktopDevice
        ? `دقة تحديد الموقع ضعيفة (${accuracy}م) لأن أجهزة الكمبيوتر المكتبية لا تحتوي على شريحة GPS وتعتمد على موقع تقريبي للشبكة.\nيرجى الاتصال بشبكة واي فاي الفرع أو استخدام مسار «طلب بصمة معتمدة» لاعتماد الحضور بضغطة زر.`
        : formatWeakAccuracyMessage(accuracy);
    } else {
      message = formatGeofenceError(geofenceCheck.effectiveDistance, geofenceCheck.allowedRadius, accuracy);
    }

    const error = new AttendanceError(message);
    error.statusCode = 403;
    error.geofenceData = {
      failure,
      distance: Math.round(geofenceCheck.effectiveDistance),
      allowedRadius: geofenceCheck.allowedRadius,
      accuracy,
      rawDistance: Math.round(geofenceCheck.distance),
      attemptId,
      canRequestException: true,
      branchNetworkEnabled: Boolean(hrSettings.branchNetworkEnabled),
      isDesktopDevice,
      requiresLocation: false,
    };
    throw error;
  }

  /**
   * تسجيل حضور
   */
  async checkIn(companyId, employeeId, data = {}, context = {}) {
    // 1. Fetch Company Timezone
    const timezone = await this.getCompanyTimezone(companyId);

    // 2. Get "Today" and "Now" in that timezone
    // ✅ FIX: Use normalizeDateForDb for the @db.Date column (always YYYY-MM-DDT00:00:00Z)
    // This ensures PostgreSQL DATE truncation lands on the correct calendar day.
    // getStartOfDayInTimezone returns timezone-offset UTC (e.g. T22:00Z) which PostgreSQL
    // truncates to the WRONG day for UTC+ timezones.
    const todayForDb = normalizeDateForDb(new Date(), timezone);
    const todayForCalc = getStartOfDayInTimezone(new Date(), timezone); // for time math only
    const now = getNowInTimezone(timezone);

    // Support originalTimestamp from local offline queue
    let punchTime = now;
    if (data.originalTimestamp) {
      const origDate = new Date(data.originalTimestamp);
      if (!isNaN(origDate.getTime())) {
        const origDateForDb = normalizeDateForDb(origDate, timezone);
        if (origDateForDb.toISOString().split("T")[0] === todayForDb.toISOString().split("T")[0]) {
          punchTime = origDate;
        }
      }
    }

    try {
      // التحقق من حالة الموظف والحساب التجريبي لمنع التسجيل بحسابات معطلة أو تجريبية
      const empUser = await this.prisma.user.findUnique({
        where: { id: employeeId },
        select: { id: true, isActive: true, email: true, role: true }
      });
      if (empUser && empUser.isActive === false) {
        throw new AttendanceError("الحساب معطل أو تجريبي ولا يمكن تسجيل الحضور به");
      }

      // التحقق من قيد المستخدم كموظف في الشركة (hr_employees)
      let employeeRecord = await this.prisma.employee.findFirst({
        where: {
          companyId,
          userId: employeeId,
        },
      });

      // ✅ معالجة ذاتية (Self-Healing): إذا كان المستخدم مسجلاً في الشركة لكن ينقصه سجل hr_employees
      if (!employeeRecord) {
        try {
          const userMembership = await this.prisma.userCompany.findFirst({
            where: { userId: employeeId, companyId, isActive: true },
            include: { user: true }
          });
          const directUser = !userMembership ? await this.prisma.user.findFirst({
            where: { id: employeeId, companyId, isActive: true }
          }) : null;

          const validUser = userMembership?.user || directUser;
          if (validUser) {
            const employeeService = require("./employeeService");
            await employeeService.syncWithEmployeeTable(validUser.id, companyId);
            employeeRecord = await this.prisma.employee.findFirst({
              where: { companyId, userId: employeeId }
            });
            if (employeeRecord) {
              console.log(`🔄 [ATTENDANCE] Self-healed & auto-synced missing hr_employees record for user ${validUser.email}`);
            }
          }
        } catch (healErr) {
          console.warn("⚠️ [ATTENDANCE] Self-healing sync failed:", healErr.message);
        }
      }

      if (!employeeRecord) {
        // تسجيل المحاولة المرفوضة في hr_attendance_attempts لتوثيق الواقعة
        try {
          await this.prisma.hrAttendanceAttempt.create({
            data: {
              companyId,
              userId: employeeId,
              action: "CHECK_IN",
              attendanceDate: todayForDb,
              result: "ERROR",
              reason: "NOT_AN_EMPLOYEE: أنت غير مسجل كموظف في الشركة (لا يوجد ملف وظيفي في hr_employees)",
              clientIp: context?.ip || null,
              userAgent: context?.userAgent || null,
              deviceType: context?.deviceType || null,
              method: data?.method || null,
              workMode: data?.workMode || null,
            },
          });
        } catch (logErr) {
          console.warn("⚠️ [ATTENDANCE-ATTEMPT] Failed to log unlinked employee attempt:", logErr?.message || logErr);
        }

        const notEmpError = new AttendanceError("أنت غير مسجل كموظف في هذه الشركة. يرجى مراجعة إدارة الشركة لربط حسابك أو إضافة ملفك الوظيفي.");
        notEmpError.statusCode = 403;
        notEmpError.code = "NOT_AN_EMPLOYEE";
        notEmpError.canRequestLink = true;
        throw notEmpError;
      }

      // Normalize location data to JSON string for database storage
      const normalizedLocation =
        data.location && typeof data.location === "object"
          ? JSON.stringify(data.location)
          : data.location;

      // جلب إعدادات HR للتحقق من إعدادات Geofencing
      const hrSettings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
        select: {
          geofenceEnabled: true,
          officeLatitude: true,
          officeLongitude: true,
          geofenceRadius: true,
          branchNetworkEnabled: true,
          branchIpAllowlist: true,
          allowRemoteCheckIn: true,
          lateGracePeriod: true,
        },
      });

      // تجهيز بيانات الموقع للتخزين
      // Already normalized above

      // إثبات التواجد: شبكة الفرع / النطاق الجغرافي / السماح بالعمل عن بعد
      const punch = await this._verifyPunch({
        companyId,
        userId: employeeId,
        action: "CHECK_IN",
        data,
        context,
        attendanceDate: todayForDb,
        hrSettings,
      });
      const punchMethod = punch.method;

      // التحقق من عدم وجود تسجيل حضور لنفس اليوم
      const existing = await this.prisma.attendance.findUnique({
        where: {
          userId_date: {
            userId: employeeId,
            date: todayForDb,
          },
        },
      });

      if (existing && existing.checkIn) {
        // If we want to allow re-checkin? Current logic throws error.
        throw new DuplicateAttendanceError(
          todayForDb.toISOString().split("T")[0],
        );
      }

      // جلب مناوبة الموظف لهذا اليوم
      const shift = await this.getEmployeeShiftForDate(
        companyId,
        employeeId,
        todayForDb,
        timezone,
      );

      // جلب إعدادات HR وقواعد التأخير
      const settings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
      });
      const latenessRules = await this.prisma.latenessRules.findUnique({
        where: { companyId },
      });

      // توحيد وقت المناوبة وقواعد التأخير
      const config = this.resolveShiftAndLatenessRules(
        shift,
        latenessRules,
        settings,
      );
      const workStartTime = config.workStartTime;

      // Calculate Work Start Time relative to THIS DAY in COMPANY TIMEZONE
      // Use todayForCalc (actual midnight UTC for timezone) for time arithmetic
      const workStart = combineDateAndTime(
        todayForCalc,
        workStartTime,
        timezone,
      );

      // التحقق مما إذا كان اليوم يوم راحة أسبوعية
      const isTodayRestDay = this.isRestDay(todayForCalc, settings, timezone);

      // حساب دقائق التأخير والحالة بالنسبة لـ latestAllowedTime / graceTime
      let lateMinutes = 0;
      let status = "PRESENT";

      if (isTodayRestDay) {
        status = "WEEKEND";
        lateMinutes = 0;
      } else {
        const graceTime = new Date(
          workStart.getTime() + config.allowanceMinutes * 60000,
        );

        if (punchTime > graceTime) {
          lateMinutes = Math.floor(
            (punchTime.getTime() - graceTime.getTime()) / 60000,
          );
          status = "LATE";
        }
      }

      const attendance = existing
        ? await this.prisma.attendance.update({
            where: { id: existing.id },
            data: {
              checkIn: punchTime,
              checkInLocation: normalizedLocation,
              checkInMethod: punchMethod,
              workMode: data.workMode || "OFFICE",
              lateMinutes,
              status,
              employeeRelId: employeeRecord?.id || undefined,
            },
          })
        : await this.prisma.attendance.create({
            data: {
              id: uuidv4(),
              companyId,
              userId: employeeId,
              employeeRelId: employeeRecord?.id || null,
              date: todayForDb, // ✅ FIX: Use normalized date for @db.Date column
              checkIn: punchTime,
              checkInLocation: normalizedLocation,
              checkInMethod: punchMethod,
              workMode: data.workMode || "OFFICE",
              lateMinutes,
              status,
            },
          });

      // ربط المحاولة المسجلة بسجل الحضور (لدليل الاستثناء)
      if (punch?.attemptId && attendance?.id) {
        try {
          await this.prisma.hrAttendanceAttempt.update({
            where: { id: punch.attemptId },
            data: { attendanceId: attendance.id },
          });
        } catch (linkErr) {
          console.warn("⚠️ [ATTENDANCE-ATTEMPT] Failed to link attendanceId:", linkErr?.message || linkErr);
        }
      }

      // معالجة الخصم التلقائي للتأخير
      // TODO: تفعيل بعد تحويل autoDeductionService لاستخدام Prisma
      if (lateMinutes > 0) {
        try {
          const graceTime = new Date(
            workStart.getTime() + config.allowanceMinutes * 60000,
          );
          const deductionResult =
            await autoDeductionService.processLateAttendance(
              companyId,
              employeeId,
              attendance.id,
              now,
              graceTime,
            );

          console.log(
            "✅ [Attendance] Auto deduction processed:",
            deductionResult,
          );

          // إضافة معلومات الخصم لنتيجة الحضور
          attendance.autoDeduction = deductionResult;
        } catch (deductionError) {
          console.error(
            "❌ [Attendance] Error processing auto deduction:",
            deductionError,
          );
          // لا نوقف عملية تسجيل الحضور إذا فشل الخصم التلقائي
        }
      }

      // جلب بيانات الموظف (لإرسال إشعار الواتساب)
      const employee = await this.prisma.user.findUnique({
        where: { id: employeeId },
        select: { id: true, firstName: true, phone: true },
      });

      // إرسال إشعار الواتساب
      if (employee && employee.phone) {
        try {
          const totalDeduction =
            attendance.autoDeduction?.calculation?.totalDeduction || 0;

          // إرسال إشعار التأخير المناسب
          if (attendance.status === "LATE" && totalDeduction > 0) {
            await whatsAppNotificationService.sendAttendanceLateWithDeductionNotification(
              attendance,
              employee,
              companyId,
              totalDeduction,
            );
          } else if (attendance.status === "LATE") {
            // إشعار تأخير بدون خصم (أو استخدام رصيد المرونة) - سيظهر الخصم 0.00
            await whatsAppNotificationService.sendAttendanceLateNotification(
              attendance,
              employee,
              companyId,
              totalDeduction,
            );
          } else {
            // إشعار حضور عادي
            await whatsAppNotificationService.sendAttendanceConfirmedNotification(
              attendance,
              employee,
              companyId,
            );
          }
        } catch (waError) {
          console.error(
            "❌ [Attendance] Error sending WhatsApp check-in notification:",
            waError,
          );
        }
      }

      // Send WhatsApp notification to owner
      setImmediate(async () => {
        try {
          const employeeName = employee
            ? `${employee.firstName || ""}`
            : "موظف";
          const isLate = lateMinutes > 0;
          if (isLate) {
            await hrNotificationService.notifyHrEvent({
              companyId,
              notificationKey: "notifyOnAttendanceIssue",
              employeeUserId: employeeId,
              includeManagers: true,
              title: "مشكلة حضور جديدة",
              message: `سجّل ${employeeName} حضورًا متأخرًا اليوم بمقدار ${lateMinutes} دقيقة.`,
              type: "HR_ATTENDANCE_ISSUE",
              data: {
                attendanceId: attendance.id,
                employeeId,
                issue: "LATE_CHECK_IN",
                lateMinutes,
                attendanceDate: todayForDb.toISOString(),
                checkInAt: now.toISOString(),
              },
              whatsApp: {
                employeeName,
                actionId: "ATTENDANCE",
                actionName: "مشكلة حضور",
                details: `الحدث: تسجيل حضور متأخر\nوقت الحضور: ${now.toLocaleTimeString("ar-EG", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: true })}\nالتأخير: ${lateMinutes} دقيقة${attendance.autoDeduction?.calculation?.totalDeduction ? `\nخصم: ${attendance.autoDeduction.calculation.totalDeduction} EGP` : ""}`,
                requiresApproval: false,
              },
            });
          }
        } catch (waOwnerError) {
          console.error("❌ [Attendance-Owner-Notify] Error:", waOwnerError);
        }
      });

      try {
        await businessGoalService.ensureTodayDailyGoalsForUser(
          companyId,
          employeeId,
          attendance.id,
          todayForDb,
        );
      } catch (goalError) {
        console.error(
          "❌ [Attendance] Error ensuring daily goals after check-in:",
          goalError,
        );
      }

      return attendance;
    } catch (error) {
      // Handle Unique Constraint Violation
      if (
        error.code === "P2002" ||
        error.message.includes("Unique constraint")
      ) {
        throw new DuplicateAttendanceError(
          todayForDb.toISOString().split("T")[0],
        );
      }
      console.error("❌ Error checking in:", error);
      throw error;
    }
  }

  /**
   * تسجيل انصراف
   */
  async checkOut(companyId, employeeId, data = {}, context = {}) {
    // 1. Fetch Company Timezone
    const timezone = await this.getCompanyTimezone(companyId);

    // 2. Get "Today" and "Now" in that timezone
    // ✅ FIX: Use normalizeDateForDb for @db.Date lookups
    const today = normalizeDateForDb(new Date(), timezone);
    const now = getNowInTimezone(timezone);

    try {
      // التحقق من قيد المستخدم كموظف في الشركة (hr_employees)
      const employeeRecord = await this.prisma.employee.findFirst({
        where: {
          companyId,
          userId: employeeId,
        },
      });

      if (!employeeRecord) {
        try {
          await this.prisma.hrAttendanceAttempt.create({
            data: {
              companyId,
              userId: employeeId,
              action: "CHECK_OUT",
              attendanceDate: today,
              result: "ERROR",
              reason: "NOT_AN_EMPLOYEE: أنت غير مسجل كموظف في الشركة (لا يوجد ملف وظيفي في hr_employees)",
              clientIp: context?.ip || null,
              userAgent: context?.userAgent || null,
              deviceType: context?.deviceType || null,
              method: data?.method || null,
              workMode: data?.workMode || null,
            },
          });
        } catch (logErr) {
          console.warn("⚠️ [ATTENDANCE-ATTEMPT] Failed to log unlinked employee attempt:", logErr?.message || logErr);
        }

        const notEmpError = new AttendanceError("أنت غير مسجل كموظف في هذه الشركة. يرجى مراجعة إدارة الشركة لربط حسابك أو إضافة ملفك الوظيفي.");
        notEmpError.statusCode = 403;
        notEmpError.code = "NOT_AN_EMPLOYEE";
        notEmpError.canRequestLink = true;
        throw notEmpError;
      }

      // Normalize location data to JSON string for database storage
      const normalizedLocation =
        data.location && typeof data.location === "object"
          ? JSON.stringify(data.location)
          : data.location;

      // جلب إعدادات HR للتحقق من إعدادات Geofencing
      const hrSettings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
        select: {
          geofenceEnabled: true,
          officeLatitude: true,
          officeLongitude: true,
          geofenceRadius: true,
          branchNetworkEnabled: true,
          branchIpAllowlist: true,
          allowRemoteCheckIn: true,
          earlyLeaveGracePeriod: true,
        },
      });

      // تجهيز بيانات الموقع للتخزين
      // Already normalized above

      // إثبات التواجد: شبكة الفرع / النطاق الجغرافي / السماح بالعمل عن بعد
      const punch = await this._verifyPunch({
        companyId,
        userId: employeeId,
        action: "CHECK_OUT",
        data,
        context,
        attendanceDate: today,
        hrSettings,
      });
      const punchMethod = punch.method;

      console.log(
        `⏰ [CHECKOUT] Starting resilient check-out look-up for employee: ${employeeId}`,
      );

      // ✅ FIX: البحث عن آخر بصمة حضور "مفتوحة" (بدون انصراف) للموظف
      // لا نعتمد على التاريخ بدقة لتجنب مشاكل فروق التوقيت (البحث عن سجل حيث checkOut هو null)

      let attendance = await this.prisma.attendance.findFirst({
        where: {
          companyId,
          userId: employeeId,
          checkOut: null,
          // لا نطابق سجلات الإجازات/العطلات (بلا بصمة دخول) — كانت تُلتقط كسجل مفتوح
          checkIn: { not: null },
          status: { notIn: ["ON_LEAVE", "HOLIDAY", "ABSENT", "WEEKEND"] },
        },
        orderBy: { date: "desc" },
      });

      // إذا لم نجد سجل مفتوح، نحاول البحث عن أي سجل في نطاق الـ 48 ساعة الأخيرة
      if (!attendance) {
        const startOfSearch = new Date(today);
        startOfSearch.setDate(startOfSearch.getDate() - 1);
        const endOfSearch = new Date(today);
        endOfSearch.setDate(endOfSearch.getDate() + 1);

        attendance = await this.prisma.attendance.findFirst({
          where: {
            companyId,
            userId: employeeId,
            checkIn: { not: null },
            date: {
              gte: startOfSearch,
              lte: endOfSearch,
            },
          },
          orderBy: { date: "desc" },
        });
      }

      if (!attendance) {
        console.error(
          `❌ [CHECKOUT] No attendance record found for user ${employeeId} in any recent range`,
        );
        throw new Error("لم يتم تسجيل الحضور لهذا اليوم أو لا يوجد سجل مفتوح");
      }

      if (attendance.checkOut) {
        // تعارض عمل: الانصراف مسجّل بالفعل (كان يصل كـ500)
        const already = new Error("تم تسجيل الانصراف مسبقاً لهذا السجل");
        already.statusCode = 409;
        throw already;
      }

      // حماية البصمة المزدوجة (Double-Punch Bounce Guard)
      // إذا تمت محاولة تسجيل الانصراف خلال أقل من 5 دقائق من تسجيل الدخول
      if (attendance.checkIn) {
        const checkInDate = new Date(attendance.checkIn);
        const elapsedMs = now.getTime() - checkInDate.getTime();
        const elapsedMinutes = elapsedMs / 60000;
        if (elapsedMinutes < 5) {
          console.warn(
            `⚠️ [CHECKOUT] Ignored checkout attempt within ${Math.round(elapsedMs / 1000)}s of check-in (double-punch debounce protection for user ${employeeId})`,
          );
          return {
            ...attendance,
            debounced: true,
            message: "تم تجاهل بصمة الانصراف لأنها تمت خلال أقل من 5 دقائق من بصمة الحضور (حماية البصمة المزدوجة)",
          };
        }
      }

      // جلب مناوبة الموظف لتاريخ السجل
      const attendanceDayForCalc = getStartOfDayInTimezone(
        new Date(attendance.date),
        timezone,
      );
      const attendanceDayForDb = normalizeDateForDb(
        new Date(attendance.date),
        timezone,
      );
      const shift = await this.getEmployeeShiftForDate(
        companyId,
        employeeId,
        attendanceDayForDb,
        timezone,
      );

      // جلب إعدادات HR وقواعد التأخير
      const settings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
      });
      const latenessRules = await this.prisma.latenessRules.findUnique({
        where: { companyId },
      });

      const config = this.resolveShiftAndLatenessRules(
        shift,
        latenessRules,
        settings,
      );

      // استخدام وقت المناوبة أو وقت افتراضي
      const workEndTime = shift?.endTime || settings?.workEndTime || "18:00";
      const [startHour, startMinute] = config.workStartTime
        .split(":")
        .map(Number);
      const [endHour, endMinute] = workEndTime.split(":").map(Number);

      // Calculate Work End Time using the same timezone-aware wall clock logic as check-in.
      const workEnd = combineDateAndTime(
        attendanceDayForCalc,
        workEndTime,
        timezone,
      );
      if (!workEnd) {
        throw new Error("تعذر حساب وقت نهاية المناوبة");
      }

      // Handle overnight shifts (e.g., 22:00 - 06:00)
      if (
        shift &&
        (endHour < startHour ||
          (endHour === startHour && endMinute < startMinute))
      ) {
        workEnd.setUTCDate(workEnd.getUTCDate() + 1);
      }

      console.log(
        `⏰ [CHECKOUT] Record Date: ${attendanceDayForCalc.toISOString()}, Work End: ${workEnd.toISOString()}, Now: ${now.toISOString()}`,
      );

      // 🛡️ لا يمكن تسجيل انصراف بدون حضور مسجّل (كان ينتج 500 numeric overflow)
      if (!attendance.checkIn) {
        const missingCheckIn = new Error("لم يتم تسجيل الحضور لهذا اليوم — سجّل الحضور أولًا");
        missingCheckIn.statusCode = 400;
        throw missingCheckIn;
      }

      // حساب ساعات العمل الفعلية
      const checkInDate = new Date(attendance.checkIn);
      const actualWorkMinutes = Math.max(0, (now - checkInDate) / 60000);

      // التحقق مما إذا كان يوم السجل يوم راحة أسبوعية
      const isRecordRestDay = this.isRestDay(
        attendanceDayForCalc,
        settings,
        timezone,
      );

      // حساب دقائق الخروج المبكر
      let earlyLeaveMinutes = 0;
      if (!isRecordRestDay && actualWorkMinutes >= 5 && now < workEnd) {
        earlyLeaveMinutes = Math.floor((workEnd - now) / 60000);
      }
      console.log(
        `📏 [CHECKOUT] Early Leave Minutes calculated: ${earlyLeaveMinutes} (Now: ${now.toISOString()}, WorkEnd: ${workEnd.toISOString()})`,
      );

      // حساب ساعات العمل الفعلية
      // في مصر وساعات العمل القياسية (10:00-18:00 = 8ساعات)، الراحة وساعة الغداء ضمن ساعات العمل ولا تُخصم من الراتب
      // لا يتم خصم الراحة إلا إذا كان الشيفت يحدد صراحةً راحة غير مدفوعة (unpaidBreak === true)
      const breakDuration = (shift?.unpaidBreak === true) ? (shift?.breakDuration || 0) : 0;
      const workHours = Math.min(999.99, Math.max(0, (actualWorkMinutes - breakDuration) / 60));

      // حساب ساعات إضافية والحالة النهائية
      let overtimeHours = 0;
      let finalStatus = attendance.status;

      if (isRecordRestDay) {
        finalStatus = "WEEKEND";
        earlyLeaveMinutes = 0;
        const restMetrics = this.resolveRestDayMetrics({
          recordDate: attendanceDayForCalc,
          checkIn: checkInDate,
          checkOut: now,
          shift,
          settings,
          timezone,
        });
        overtimeHours = Math.min(999.99, restMetrics.overtimeHours);
      } else {
        const minOvertimeHours = parseFloat(settings?.overtimeMinHours) || 1;
        if (now > workEnd) {
          const overtime = (now - workEnd) / 3600000;
          if (overtime >= minOvertimeHours) {
            overtimeHours = Math.min(999.99, overtime);
          }
        }
      }

      const updated = await this.prisma.attendance.update({
        where: { id: attendance.id },
        data: {
          checkOut: now,
          checkOutLocation: normalizedLocation,
          checkOutMethod: punchMethod,
          workMode: data.workMode || attendance.workMode || "OFFICE",
          status: finalStatus,
          lateMinutes: isRecordRestDay ? 0 : attendance.lateMinutes,
          earlyLeaveMinutes,
          workHours: Math.max(0, Math.round(workHours * 100) / 100),
          overtimeHours: Math.round(overtimeHours * 100) / 100,
        },
      });

      // ربط المحاولة المسجلة بسجل الحضور (لدليل الاستثناء)
      if (punch?.attemptId && updated?.id) {
        try {
          await this.prisma.hrAttendanceAttempt.update({
            where: { id: punch.attemptId },
            data: { attendanceId: updated.id },
          });
        } catch (linkErr) {
          console.warn("⚠️ [ATTENDANCE-ATTEMPT] Failed to link attendanceId (checkout):", linkErr?.message || linkErr);
        }
      }

      // ⏱️ الربط الحتمي: إيقاف جميع مؤقتات المهام النشطة للموظف فور تسجيل بصمة الانصراف
      try {
        const taskTimerService = require("../taskTimerService");
        await taskTimerService.stopUserActiveTimers({
          companyId,
          userId: employeeId,
          endTime: now,
          reason: `ATTENDANCE_CHECKOUT_${String(data.method || 'manual').toUpperCase()}`,
        });
      } catch (timerStopErr) {
        console.warn("[Attendance] Cascade stop task timers warning:", timerStopErr?.message);
      }

      // معالجة الخصم التلقائي للانصراف المبكر
      if (!isRecordRestDay && earlyLeaveMinutes > 0 && actualWorkMinutes >= 5) {
        try {
          const deductionResult =
            await autoDeductionService.processEarlyCheckout(
              companyId,
              employeeId,
              updated.id,
              now,
              workEnd,
              earlyLeaveMinutes,
            );

          console.log(
            "✅ [Attendance] Auto deduction for early checkout processed:",
            deductionResult,
          );

          // إضافة معلومات الخصم لنتيجة الانصراف
          updated.autoDeduction = deductionResult;
        } catch (deductionError) {
          console.error(
            "❌ [Attendance] Error processing auto deduction for checkout:",
            deductionError,
          );
          // لا نوقف عملية تسجيل الانصراف إذا فشل الخصم التلقائي
        }
      }

      // جلب بيانات الموظف (لإرسال إشعار الواتساب)
      const employee = await this.prisma.user.findUnique({
        where: { id: employeeId },
        select: { id: true, firstName: true, phone: true },
      });

      // إرسال إشعار الواتساب
      if (employee && employee.phone) {
        try {
          const checkoutDeduction =
            updated.autoDeduction?.calculation?.totalDeduction || 0;
          console.log(
            `📱 [CHECKOUT] Sending WhatsApp. Deduction Amount: ${checkoutDeduction}, Work Hours: ${workHours}`,
          );
          await whatsAppNotificationService.sendCheckoutConfirmedNotification(
            updated,
            employee,
            companyId,
            workHours,
            checkoutDeduction,
          );
        } catch (waError) {
          console.error(
            "❌ [Attendance] Error sending WhatsApp check-out notification:",
            waError,
          );
        }
      }

      // Send WhatsApp notification to owner
      setImmediate(async () => {
        try {
          const employeeName = employee
            ? `${employee.firstName || ""}`
            : "موظف";
          const checkoutDeduction =
            updated.autoDeduction?.calculation?.totalDeduction || 0;
          if (earlyLeaveMinutes > 0) {
            await hrNotificationService.notifyHrEvent({
              companyId,
              notificationKey: "notifyOnAttendanceIssue",
              employeeUserId: employeeId,
              includeManagers: true,
              title: "مشكلة حضور جديدة",
              message: `سجّل ${employeeName} انصرافًا مبكرًا اليوم بمقدار ${earlyLeaveMinutes} دقيقة.`,
              type: "HR_ATTENDANCE_ISSUE",
              data: {
                attendanceId: updated.id,
                employeeId,
                issue: "EARLY_CHECK_OUT",
                earlyLeaveMinutes,
                attendanceDate: attendanceDayForDb.toISOString(),
                checkOutAt: now.toISOString(),
              },
              whatsApp: {
                employeeName,
                actionId: "ATTENDANCE",
                actionName: "مشكلة حضور",
                details: `الحدث: انصراف مبكر\nالوقت: ${now.toLocaleTimeString("ar-EG", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: true })}\nالانصراف المبكر: ${earlyLeaveMinutes} دقيقة\nساعات العمل: ${workHours.toFixed(2)} ساعة${overtimeHours > 0 ? `\nساعات إضافية: ${overtimeHours.toFixed(2)} ساعة` : ""}${checkoutDeduction > 0 ? `\nخصم: ${checkoutDeduction} EGP` : ""}`,
                requiresApproval: false,
              },
            });
          }
        } catch (waOwnerError) {
          console.error("❌ [Attendance-Owner-Notify] Error:", waOwnerError);
        }
      });

      return updated;
    } catch (error) {
      console.error("❌ Error checking out:", error);
      throw error;
    }
  }

  /**
   * جلب سجل الحضور
   */
  async getAttendance(companyId, options = {}) {
    try {
      const {
        employeeId,
        startDate,
        endDate,
        status,
        autoClosedOnly,
        autoCloseReviewStatus,
        page = 1,
        limit = 50,
      } = options;

      const pageNum = parseInt(page);
      const limitNum = parseInt(limit);

      const where = {};

      // 🛡️ [SAAS] Strict multi-tenancy enforcement
      if (!companyId) {
        console.error(
          "❌ [AttendanceService] getAttendance called without companyId!",
        );
        throw new Error("يجب تحديد معرف الشركة لجلب البيانات");
      }

      where.companyId = companyId;

      if (employeeId) where.userId = employeeId;
      const statusWhere = buildStatusWhere(status);
      Object.assign(where, statusWhere);

      const timezone = await this.getCompanyTimezone(companyId);
      const normalizedAutoCloseReviewStatus =
        AUTO_CLOSE_REVIEW_STATUSES.includes(autoCloseReviewStatus)
          ? autoCloseReviewStatus
          : null;
      const autoClosedFilterEnabled =
        autoClosedOnly === true || autoClosedOnly === "true";

      if (startDate || endDate) {
        if (startDate === endDate) {
          where.date = normalizeDateForDb(new Date(startDate), timezone);
        } else {
          where.date = {};
          if (startDate) {
            where.date.gte = normalizeDateForDb(new Date(startDate), timezone);
          }
          if (endDate) {
            where.date.lte = normalizeDateForDb(new Date(endDate), timezone);
          }
        }
      }

      if (autoClosedFilterEnabled || normalizedAutoCloseReviewStatus) {
        where.autoCloseAudit = {
          is: {
            autoClosedAt: { not: null },
            ...(normalizedAutoCloseReviewStatus
              ? { reviewStatus: normalizedAutoCloseReviewStatus }
              : {}),
          },
        };
      }

      // ✅ Filter out attendance records with invalid userId (orphaned records)
      // Use a subquery to only get attendance records where userId exists in users table
      let whereWithValidUser = { ...where };
      let validUserIds = [];

      // If we have companyId, filter by users in that company
      if (companyId) {
        validUserIds = await this.getActiveCompanyUserIds(companyId);

        if (validUserIds.length > 0) {
          // إذا كان هناك employeeId محدد، نتأكد أنه ضمن validUserIds
          if (employeeId) {
            // فقط نستخدم employeeId إذا كان موجود في validUserIds
            if (validUserIds.includes(employeeId)) {
              whereWithValidUser.userId = employeeId;
            } else {
              // employeeId غير صالح، نرجع نتيجة فارغة
              whereWithValidUser.userId = { in: [] };
            }
          } else {
            // لا يوجد employeeId محدد، نستخدم جميع validUserIds
            whereWithValidUser.userId = { in: validUserIds };
          }
        } else {
          // No valid users, return empty result
          whereWithValidUser.userId = { in: [] };
        }
      }

      const buildAttendanceInclude = (includeAutoCloseAudit = true) => ({
        ...(includeAutoCloseAudit ? { autoCloseAudit: true } : {}),
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            avatar: true,
            employeeNumber: true,
            departmentRelation: {
              select: { name: true },
            },
          },
        },
      });

      const fetchAttendancePage = async (
        attendanceWhere,
        includeAutoCloseAudit = true,
      ) =>
        executeWithRetry(async () => {
          return await Promise.all([
            this.prisma.attendance.findMany({
              where: attendanceWhere,
              include: buildAttendanceInclude(includeAutoCloseAudit),
              orderBy: { date: "desc" },
              skip: (pageNum - 1) * limitNum,
              take: limitNum,
            }),
            this.prisma.attendance.count({ where: attendanceWhere }),
          ]);
        });

      let records;
      let total;
      let autoCloseAuditTableAvailable = true;

      try {
        [records, total] = await fetchAttendancePage(whereWithValidUser, true);
      } catch (error) {
        if (!this.isMissingAutoCloseAuditTable(error)) {
          throw error;
        }

        autoCloseAuditTableAvailable = false;

        if (autoClosedFilterEnabled || normalizedAutoCloseReviewStatus) {
          records = [];
          total = 0;
        } else {
          const whereWithoutAutoCloseAudit = { ...whereWithValidUser };
          delete whereWithoutAutoCloseAudit.autoCloseAudit;
          [records, total] = await fetchAttendancePage(
            whereWithoutAutoCloseAudit,
            false,
          );
        }
      }

      // Map to frontend format (record.employee instead of record.user)
      let missingCount = 0;
      let mappedRecords = records.map((record) => {
        const { user, autoCloseAudit, ...rest } = record;
        return {
          ...rest,
          autoCloseAudit: autoCloseAuditTableAvailable
            ? this.formatAutoCloseAudit(autoCloseAudit)
            : null,
          isAutoClosed: autoCloseAuditTableAvailable
            ? Boolean(autoCloseAudit?.autoClosedAt)
            : false,
          employee: user
            ? {
                ...user,
                department: user.departmentRelation,
              }
            : null,
        };
      });

      const isSingleDay = startDate && endDate && startDate === endDate;
      // Change: Only inject missing users if the single day selected is TODAY, not any past date.
      const isTodayDate = startDate
        ? normalizeDateForDb(new Date(startDate), timezone).getTime() ===
          normalizeDateForDb(new Date(), timezone).getTime()
        : false;
      if (
        isSingleDay &&
        isTodayDate &&
        !employeeId &&
        (!statusWhere.status || statusWhere.status === "ABSENT") &&
        !autoClosedFilterEnabled &&
        !normalizedAutoCloseReviewStatus &&
        companyId
      ) {
        const activeUserIds =
          validUserIds.length > 0
            ? validUserIds
            : await this.getActiveCompanyUserIds(companyId);

        // نقارن بكل سجلات اليوم، لا بالصفحة المعروضة ولا بفلتر الحالة،
        // وإلا ظهر الموظف الحاضر غائبًا.
        const [allUsers, dayAttendance] = await executeWithRetry(async () => {
          return await Promise.all([
            this.prisma.user.findMany({
              where: {
                id: { in: activeUserIds },
                isActive: true,
                employeeNumber: { not: null },
              },
              include: {
                departmentRelation: { select: { name: true } },
              },
            }),
            this.prisma.attendance.findMany({
              where: {
                companyId,
                date: where.date,
                userId: { in: activeUserIds },
              },
              select: { userId: true },
            }),
          ]);
        });

        // دمج الموظفين اللي مسجلوش حضور
        const hasAttendanceIds = new Set(dayAttendance.map((r) => r.userId));
        const missingUserRecords = allUsers
          .filter((u) => !hasAttendanceIds.has(u.id))
          .map((user) => ({
            id: `temp-${user.id}`,
            userId: user.id,
            companyId,
            date: new Date(startDate),
            status: "ABSENT",
            checkIn: null,
            checkOut: null,
            employee: {
              id: user.id,
              firstName: user.firstName,
              lastName: user.lastName,
              avatar: user.avatar,
              employeeNumber: user.employeeNumber,
              department: user.departmentRelation,
            },
          }));

        missingCount = missingUserRecords.length;
        if (pageNum === 1) {
          mappedRecords = [...mappedRecords, ...missingUserRecords];
        }
      }

      const autoCloseSummary = autoCloseAuditTableAvailable
        ? await this.getAutoCloseSummary(
            companyId,
            {
              employeeId,
              startDate,
              endDate,
            },
            validUserIds,
            timezone,
          )
        : this.getDefaultAutoCloseSummary();

      return {
        records: mappedRecords,
        timezone,
        autoCloseSummary,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: total + missingCount,
          // الغائبون بلا سجل يُعرضون كلهم في الصفحة الأولى، فلا يضيفون صفحات
          totalPages: Math.ceil(total / limitNum) || (missingCount ? 1 : 0),
        },
      };
    } catch (error) {
      console.error("❌ Error getting attendance:", error);
      throw error;
    }
  }

  async reviewAutoClosedAttendance(
    companyId,
    attendanceId,
    reviewerUserId,
    data = {},
  ) {
    try {
      const reviewStatus = AUTO_CLOSE_REVIEW_STATUSES.includes(
        data.reviewStatus,
      )
        ? data.reviewStatus
        : "REVIEWED";
      const reviewNotes = data.reviewNotes?.trim() || null;

      const existingAudit =
        await this.prisma.attendanceAutoCloseAudit.findFirst({
          where: {
            companyId,
            attendanceId,
            autoClosedAt: { not: null },
          },
          include: {
            attendance: true,
            employee: {
              select: {
                id: true,
                firstName: true,
              },
            },
          },
        });

      if (!existingAudit) {
        const error = new Error(
          "سجل الإغلاق التلقائي غير موجود أو لم يتم إغلاقه تلقائياً بعد",
        );
        error.statusCode = 404;
        throw error;
      }

      const updatedAudit = await this.prisma.attendanceAutoCloseAudit.update({
        where: {
          attendanceId,
        },
        data: {
          reviewStatus,
          reviewNotes,
          reviewedByUserId: reviewerUserId,
        },
        include: {
          attendance: true,
          employee: {
            select: {
              id: true,
              firstName: true,
            },
          },
          reviewedBy: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      let reviewMessage = "تمت مراجعة سجل الانصراف المغلق تلقائياً من الإدارة.";
      if (reviewStatus === "ADJUSTED") {
        reviewMessage =
          "تمت مراجعة سجل الانصراف المغلق تلقائياً وتعديل السجل بواسطة الإدارة.";
      } else if (reviewStatus === "DISMISSED") {
        reviewMessage =
          "تمت مراجعة سجل الانصراف المغلق تلقائياً واعتماده كما هو من الإدارة.";
      }

      await this.createInAppNotification(
        companyId,
        existingAudit.userId,
        "مراجعة سجل حضور تلقائي",
        reviewMessage,
        "ATTENDANCE_AUTO_CLOSE_REVIEWED",
        {
          attendanceId,
          reviewStatus,
          reviewNotes,
        },
      );

      return this.formatAutoCloseAudit(updatedAudit);
    } catch (error) {
      console.error("❌ Error reviewing auto-closed attendance:", error);
      throw error;
    }
  }

  /**
   * جلب حضور اليوم
   */
  async getTodayAttendance(companyId) {
    try {
      // ✅ FIX: Use company timezone, not hardcoded Egypt
      const timezone = await this.getCompanyTimezone(companyId);
      // Use normalizeDateForDb for @db.Date column matching (YYYY-MM-DDT00:00:00Z)
      const today = normalizeDateForDb(new Date(), timezone);
      const startOfSearch = new Date(today);
      const endOfSearch = new Date(today);
      endOfSearch.setHours(23, 59, 59, 999);

      const activeUserIds = await this.getActiveCompanyUserIds(companyId);

      const [attendance, legacyUserCount, hrEmployeeCount] = await executeWithRetry(async () => {
        return await Promise.all([
          this.prisma.attendance.findMany({
            where: {
              companyId,
              date: {
                gte: startOfSearch,
                lte: endOfSearch,
              },
            },
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  avatar: true,
                  employeeNumber: true,
                  departmentRelation: {
                    select: { name: true },
                  },
                },
              },
            },
          }),
          this.prisma.user.count({
            where: {
              id: { in: activeUserIds },
              isActive: true,
              employeeNumber: { not: null },
            },
          }),
          // المصدر الأساسي للعدّ: hr_employees (وUser كـ fallback للشركات القديمة)
          this.prisma.employee.count({
            where: { companyId, status: 'ACTIVE' },
          }),
        ]);
      });

      const totalEmployees = hrEmployeeCount > 0 ? hrEmployeeCount : legacyUserCount;

      // تجنب التكرار في الحساب إذا كان هناك سجلين لنفس الموظف في النطاق (نأخذ الأحدث)
      const uniqueAttendance = [];
      const userIdsSeen = new Set();
      attendance
        .sort(
          (a, b) =>
            new Date(b.checkIn || b.createdAt || b.date) -
            new Date(a.checkIn || a.createdAt || a.date),
        )
        .forEach((record) => {
          if (!userIdsSeen.has(record.userId)) {
            userIdsSeen.add(record.userId);
            uniqueAttendance.push(record);
          }
        });

      const present = uniqueAttendance.filter((a) => a.checkIn).length;
      const late = uniqueAttendance.filter((a) => a.status === "LATE").length;

      // F-16: أيام الراحة (الجمعة افتراضيًا أو workDays في إعدادات HR) لا تُحسب غيابًا
      let restDay = false;
      try {
        const hrSettings = await this.prisma.hRSettings.findUnique({
          where: { companyId },
          select: { workDays: true },
        });
        restDay = this.isRestDay(today, hrSettings, timezone);
      } catch (_) {
        restDay = false;
      }

      const absent = restDay ? 0 : Math.max(0, totalEmployees - present);

      return {
        date: today,
        timezone,
        totalEmployees,
        present,
        late,
        absent,
        isRestDay: restDay,
        records: uniqueAttendance.map((record) => {
          const { user, ...rest } = record;
          return {
            ...rest,
            employee: user
              ? {
                  ...user,
                  department: user.departmentRelation,
                }
              : null,
          };
        }),
      };
    } catch (error) {
      console.error("❌ Error getting today attendance:", error);
      throw error;
    }
  }

  /**
   * تحديث سجل حضور يدوياً
   */
  async updateAttendance(companyId, attendanceId, data) {
    try {
      const existing = await this.prisma.attendance.findFirst({
        where: { id: attendanceId, companyId },
      });

      if (!existing) {
        throw new Error("السجل غير موجود");
      }

      await this.assertMonthNotClosed(companyId, existing.date);
      if (data.date) {
        await this.assertMonthNotClosed(companyId, data.date);
      }

      // Build update data carefully to avoid spreading unwanted fields
      const updateData = {};
      if (data.employeeId) updateData.userId = data.employeeId;
      if (data.date) updateData.date = new Date(data.date + "T00:00:00.000Z");
      if (data.status) updateData.status = data.status;
      if (data.notes !== undefined) updateData.notes = data.notes || null;
      if (data.workMode) updateData.workMode = data.workMode;

      if (data.lateMinutes !== undefined)
        updateData.lateMinutes = parseInt(data.lateMinutes);
      if (data.earlyLeaveMinutes !== undefined)
        updateData.earlyLeaveMinutes = parseInt(data.earlyLeaveMinutes);

      const timezone = await this.getCompanyTimezone(companyId);

      // Handle Date: Force it to be exactly 00:00:00 UTC for the @db.Date field
      if (data.date) {
        // data.date is expected to be "YYYY-MM-DD"
        updateData.date = new Date(data.date + "T00:00:00.000Z");
      }

      // Handle checkIn/checkOut: frontend sends time-only (e.g. "09:00"), combine with date
      const attendanceDate = updateData.date || existing.date;

      if (data.checkIn !== undefined) {
        if (!data.checkIn) {
          updateData.checkIn = null;
        } else {
          const checkInDate = combineDateAndTime(
            attendanceDate,
            data.checkIn,
            timezone,
          );
          if (checkInDate) {
            updateData.checkIn = checkInDate;
            updateData.checkInMethod = "manual";
          }
        }
      }

      if (data.checkOut !== undefined || data.clearCheckOut) {
        if (!data.checkOut || data.clearCheckOut) {
          updateData.checkOut = null; // Clear checkout if empty string sent
        } else {
          const checkOutDate = combineDateAndTime(
            attendanceDate,
            data.checkOut,
            timezone,
          );
          if (checkOutDate) {
            updateData.checkOut = checkOutDate;
            updateData.checkOutMethod = "manual";
          }
        }
      }

      // Calculate work hours if both checkIn and checkOut are available
      const finalCheckIn =
        updateData.checkIn !== undefined ? updateData.checkIn : existing.checkIn;
      const finalCheckOut =
        updateData.checkOut !== undefined
          ? updateData.checkOut
          : existing.checkOut;

      if (
        finalCheckIn &&
        finalCheckOut &&
        finalCheckOut.getTime() <= finalCheckIn.getTime()
      ) {
        const err = new Error("وقت الانصراف يجب أن يكون بعد وقت الحضور");
        err.statusCode = 400;
        throw err;
      }

      if (finalCheckIn && finalCheckOut) {
        const workMs = finalCheckOut.getTime() - finalCheckIn.getTime();
        if (workMs > 0) {
          updateData.workHours = parseFloat((workMs / 3600000).toFixed(2));
        } else {
          updateData.workHours = 0;
        }
      } else {
        updateData.workHours = 0;
      }

      const metrics = await this._calculateManualMetrics(
        companyId,
        data.employeeId || existing.userId,
        attendanceDate,
        finalCheckIn,
        finalCheckOut,
        timezone,
        {
          ...data,
          status: data.status || existing.status,
        },
        true, // isUpdate
      );

      updateData.status = metrics.status;
      updateData.lateMinutes = metrics.lateMinutes;
      updateData.earlyLeaveMinutes = metrics.earlyLeaveMinutes;
      updateData.workHours = metrics.workHours ?? 0;
      updateData.overtimeHours = metrics.overtimeHours ?? 0;
      if (["ABSENT", "ON_LEAVE", "HOLIDAY"].includes(metrics.status) && !data.checkIn && !data.checkOut) {
        updateData.checkIn = null;
        updateData.checkOut = null;
      }
      if (data.updatedById || data.actorId) {
        updateData.updatedById = data.updatedById || data.actorId;
      }
      if (data.changeReason || data.notes) {
        updateData.changeReason = data.changeReason || data.notes;
      }

      const beforeSnapshot = {
        status: existing.status,
        checkIn: existing.checkIn,
        checkOut: existing.checkOut,
        lateMinutes: existing.lateMinutes ?? 0,
        earlyLeaveMinutes: existing.earlyLeaveMinutes ?? 0,
        workHours: existing.workHours ?? 0,
      };

      const updated = await this.prisma.attendance.update({
        where: { id: attendanceId },
        data: updateData,
      });

      // 📝 Audit Log (with before & after values)
      try {
        const auditService = require("./auditService");
        const actorId = data.actorId || data.updatedById || existing.userId;
        await auditService.logAction(
          companyId,
          actorId,
          "UPDATE",
          "ATTENDANCE",
          updated.id,
          {
            date: (attendanceDate ? new Date(attendanceDate) : new Date()).toISOString().split("T")[0],
            status: updateData.status || updated.status,
            lateMinutes: updateData.lateMinutes !== undefined ? updateData.lateMinutes : updated.lateMinutes,
            workHours: updateData.workHours !== undefined ? updateData.workHours : updated.workHours,
            changeReason: data.changeReason || data.notes || "تعديل حضور يدوي",
            before: beforeSnapshot,
            after: {
              status: updated.status,
              checkIn: updated.checkIn,
              checkOut: updated.checkOut,
              lateMinutes: updated.lateMinutes ?? 0,
              earlyLeaveMinutes: updated.earlyLeaveMinutes ?? 0,
              workHours: updated.workHours ?? 0,
            },
          },
          data.actorName || null,
        );
      } catch (auditErr) {
        console.warn("⚠️ Failed to write attendance update audit log:", auditErr.message);
      }

      // إلغاء الخصومات التلقائية المربوطة بالسجل في حالة تصفير التأخير أو الانصراف المبكر
      await this._cancelLinkedAutoDeductions(companyId, attendanceId, existing.userId, metrics);

      return updated;
    } catch (error) {
      console.error("❌ Error updating attendance:", error);
      throw error;
    }
  }

  /**
   * حذف سجل حضور
   */
  async deleteAttendance(companyId, attendanceId) {
    try {
      const where = { id: attendanceId };
      if (companyId) {
        where.companyId = companyId;
      }

      const existing = await this.prisma.attendance.findFirst({
        where,
      });

      if (!existing) {
        throw new Error("السجل غير موجود");
      }

      await this.assertMonthNotClosed(existing.companyId, existing.date);

      await this.prisma.attendance.delete({
        where: { id: attendanceId },
      });

      // إلغاء أي خصم تلقائي مربوط بالسجل المحذوف
      try {
        await this.prisma.manualDeduction.updateMany({
          where: {
            companyId: existing.companyId,
            notes: { contains: attendanceId },
            category: "AUTO_DEDUCTION",
            status: { in: ["PENDING", "APPROVED"] },
          },
          data: {
            status: "CANCELLED",
            notes: `Cancelled automatically: Attendance record ${attendanceId} was deleted`,
          },
        });
      } catch (e) {
        console.warn(`Warn cancelling deductions for deleted attendance ${attendanceId}:`, e.message);
      }

      return true;
    } catch (error) {
      console.error("❌ Error deleting attendance:", error);
      throw error;
    }
  }

  /**
   * إنشاء سجل حضور يدوي
   */
  async createManualAttendance(companyId, data) {
    try {
      console.log("📝 [SERVICE] createManualAttendance called");
      console.log("📝 [SERVICE] companyId:", companyId);
      console.log("📝 [SERVICE] data:", JSON.stringify(data, null, 2));

      // Validate employee belongs to company (avoid Prisma relation errors -> 500)
      const activeUserIds = await this.getActiveCompanyUserIds(companyId);
      if (!activeUserIds.includes(data.employeeId)) {
        const error = new Error("الموظف غير تابع لهذه الشركة أو غير نشط");
        error.statusCode = 400;
        throw error;
      }

      // Parse date - Ensure it's exactly 00:00:00 UTC for Postgres DATE column
      const timezone = await this.getCompanyTimezone(companyId);
      const attendanceDate = new Date(data.date + "T00:00:00.000Z");
      await this.assertMonthNotClosed(companyId, attendanceDate);
      console.log(
        "📝 [SERVICE] attendanceDate (UTC normalized):",
        attendanceDate,
      );

      // Parse checkIn time (format: "HH:mm") - استخدام combineDateAndTime
      const checkInDateTime = combineDateAndTime(
        attendanceDate,
        data.checkIn,
        timezone,
      );
      console.log(
        "📝 [SERVICE] checkInDateTime (Normalized):",
        checkInDateTime,
      );

      // Parse checkOut time (format: "HH:mm") - استخدام combineDateAndTime
      const checkOutDateTime = combineDateAndTime(
        attendanceDate,
        data.checkOut,
        timezone,
      );
      console.log(
        "📝 [SERVICE] checkOutDateTime (Normalized):",
        checkOutDateTime,
      );

      // Validate checkOut is after checkIn
      if (
        checkInDateTime &&
        checkOutDateTime &&
        checkOutDateTime <= checkInDateTime
      ) {
        console.log("❌ [SERVICE] Validation failed: checkOut <= checkIn");
        throw new Error("وقت الانصراف يجب أن يكون بعد وقت الحضور");
      }

      // Check if attendance already exists for this employee and date
      const existing = await this.prisma.attendance.findUnique({
        where: {
          userId_date: {
            userId: data.employeeId,
            date: attendanceDate,
          },
        },
      });

      const isNonWorkingStatus = ["ABSENT", "ON_LEAVE", "HOLIDAY"].includes(
        String(data.status || "").toUpperCase(),
      );

      let finalCheckIn = checkInDateTime;
      let finalCheckOut = checkOutDateTime;
      if (existing) {
        if (data.checkIn === "" || data.checkIn === null) {
          finalCheckIn = null;
        } else if (data.checkIn === undefined) {
          finalCheckIn = isNonWorkingStatus ? null : existing.checkIn;
        }
        if (data.clearCheckOut || data.checkOut === "" || data.checkOut === null) {
          finalCheckOut = null;
        } else if (data.checkOut === undefined) {
          finalCheckOut = isNonWorkingStatus ? null : existing.checkOut;
        }
      } else if (isNonWorkingStatus && !checkInDateTime && !checkOutDateTime) {
        finalCheckIn = null;
        finalCheckOut = null;
      }

      if (
        finalCheckIn &&
        finalCheckOut &&
        finalCheckOut.getTime() <= finalCheckIn.getTime()
      ) {
        const err = new Error("وقت الانصراف يجب أن يكون بعد وقت الحضور");
        err.statusCode = 400;
        throw err;
      }

      // Build metric data using the resolved final check-in/check-out
      const metrics = await this._calculateManualMetrics(
        companyId,
        data.employeeId,
        attendanceDate,
        finalCheckIn,
        finalCheckOut,
        timezone,
        {
          ...data,
          status: data.status || existing?.status || "PRESENT",
        },
        Boolean(existing),
      );

      if (existing) {
        // تحديث السجل الموجود بدلاً من رفضه
        console.log(
          "📝 [SERVICE] Updating existing attendance record:",
          existing.id,
        );
        const beforeSnapshot = {
          status: existing.status,
          checkIn: existing.checkIn,
          checkOut: existing.checkOut,
          lateMinutes: existing.lateMinutes ?? 0,
          earlyLeaveMinutes: existing.earlyLeaveMinutes ?? 0,
          workHours: existing.workHours ?? 0,
        };
        const attendance = await this.prisma.attendance.update({
          where: {
            id: existing.id,
          },
          data: {
            checkIn: finalCheckIn,
            checkOut: finalCheckOut,
            status: metrics.status,
            notes: data.notes !== undefined ? (data.notes || null) : existing.notes,
            workMode: data.workMode || existing.workMode,
            lateMinutes: metrics.lateMinutes,
            earlyLeaveMinutes: metrics.earlyLeaveMinutes,
            workHours: metrics.workHours ?? 0,
            overtimeHours: metrics.overtimeHours ?? 0,
            checkInMethod: data.checkIn !== undefined ? "manual" : existing.checkInMethod,
            checkOutMethod: (data.checkOut !== undefined || data.clearCheckOut)
              ? "manual"
              : existing.checkOutMethod,
            updatedById: data.updatedById || data.actorId || null,
            changeReason: data.changeReason || data.notes || "تعديل حضور يدوي عبر شاشة التسجيل",
          },
        });

        await this._cancelLinkedAutoDeductions(companyId, existing.id, existing.userId, metrics);

        // 📝 Audit Log (with before & after values)
        try {
          const auditService = require("./auditService");
          const actorId = data.actorId || data.updatedById || attendance.userId;
          await auditService.logAction(
            companyId,
            actorId,
            "UPDATE",
            "ATTENDANCE",
            attendance.id,
            {
              date: attendanceDate.toISOString().split("T")[0],
              checkIn: data.checkIn || null,
              checkOut: data.checkOut || null,
              status: metrics.status,
              lateMinutes: metrics.lateMinutes,
              workHours: metrics.workHours ?? 0,
              method: "manual",
              changeReason: data.changeReason || data.notes || "تعديل حضور يدوي عبر شاشة التسجيل",
              before: beforeSnapshot,
              after: {
                status: attendance.status,
                checkIn: attendance.checkIn,
                checkOut: attendance.checkOut,
                lateMinutes: attendance.lateMinutes ?? 0,
                earlyLeaveMinutes: attendance.earlyLeaveMinutes ?? 0,
                workHours: attendance.workHours ?? 0,
              },
            },
            data.actorName || null,
          );
        } catch (auditErr) {
          console.warn("⚠️ Failed to write attendance update audit log:", auditErr.message);
        }

        console.log("✅ [SERVICE] Attendance record updated successfully");
        return attendance;
      }

      // Create new record
      console.log("📝 [SERVICE] Creating new attendance record");
      const attendance = await this.prisma.attendance.create({
        data: {
          id: uuidv4(),
          companyId,
          userId: data.employeeId,
          date: attendanceDate,
          checkIn: finalCheckIn,
          checkOut: finalCheckOut,
          status: metrics.status,
          notes: data.notes || null,
          workMode: data.workMode || "OFFICE",
          lateMinutes: metrics.lateMinutes,
          earlyLeaveMinutes: metrics.earlyLeaveMinutes,
          workHours: metrics.workHours ?? 0,
          overtimeHours: metrics.overtimeHours ?? 0,
          checkInMethod: "manual",
          checkOutMethod: "manual",
          createdById: data.createdById || data.actorId || null,
          updatedById: data.updatedById || data.actorId || null,
          changeReason: data.changeReason || data.notes || "تسجيل حضور يدوي",
        },
      });

      // 📝 Audit Log
      try {
        const auditService = require("./auditService");
        const actorId = data.actorId || data.createdById || attendance.userId;
        await auditService.logAction(
          companyId,
          actorId,
          "CREATE",
          "ATTENDANCE",
          attendance.id,
          {
            date: attendanceDate.toISOString().split("T")[0],
            checkIn: data.checkIn || null,
            checkOut: data.checkOut || null,
            status: metrics.status,
            lateMinutes: metrics.lateMinutes,
            workHours: metrics.workHours ?? 0,
            method: "manual",
            changeReason: data.changeReason || data.notes || "تسجيل حضور يدوي",
            before: null,
            after: {
              status: attendance.status,
              checkIn: attendance.checkIn,
              checkOut: attendance.checkOut,
              lateMinutes: attendance.lateMinutes ?? 0,
              earlyLeaveMinutes: attendance.earlyLeaveMinutes ?? 0,
              workHours: attendance.workHours ?? 0,
            },
          },
          data.actorName || null,
        );
      } catch (auditErr) {
        console.warn("⚠️ Failed to write attendance create audit log:", auditErr.message);
      }
      console.log(
        "✅ [SERVICE] Attendance record created successfully:",
        attendance.id,
      );

      return attendance;
    } catch (error) {
      console.error("❌ Error creating manual attendance:", error);
      throw error;
    }
  }

  /**
   * إلغاء الخصومات التلقائية المرتبطة بسجل الحضور بعد التسوية اليدوية
   * @private
   */
  async _cancelLinkedAutoDeductions(companyId, attendanceId, employeeId, metrics) {
    try {
      const autoDeductionService = require("./autoDeductionService");
      if (
        metrics.lateMinutes === 0 ||
        ["PRESENT", "OVERTIME", "ON_LEAVE", "ABSENT", "HOLIDAY", "WEEKEND"].includes(metrics.status)
      ) {
        const lateDeductions = await this.prisma.manualDeduction.findMany({
          where: {
            companyId,
            employeeId,
            notes: { contains: attendanceId },
            category: "AUTO_DEDUCTION",
            type: "LATE",
            status: { in: ["PENDING", "APPROVED"] },
          },
        });
        for (const d of lateDeductions) {
          await autoDeductionService
            .cancelAutoDeduction(
              companyId,
              d.id,
              "ADMIN_MANUAL_EDIT",
              "تم تصفير أو تسوية دقائق التأخير من سجل الحضور",
            )
            .catch((e) => console.warn(`Warn cancelling deduction ${d.id}:`, e.message));
        }
      }

      if (
        metrics.earlyLeaveMinutes === 0 ||
        ["PRESENT", "ON_LEAVE", "ABSENT", "HOLIDAY", "WEEKEND"].includes(metrics.status)
      ) {
        const earlyDeductions = await this.prisma.manualDeduction.findMany({
          where: {
            companyId,
            employeeId,
            notes: { contains: attendanceId },
            category: "AUTO_DEDUCTION",
            type: "EARLY_LEAVE",
            status: { in: ["PENDING", "APPROVED"] },
          },
        });
        for (const d of earlyDeductions) {
          await autoDeductionService
            .cancelAutoDeduction(
              companyId,
              d.id,
              "ADMIN_MANUAL_EDIT",
              "تم تصفير أو تسوية دقائق الانصراف المبكر من سجل الحضور",
            )
            .catch((e) => console.warn(`Warn cancelling early deduction ${d.id}:`, e.message));
        }
      }
    } catch (err) {
      console.error("⚠️ [AttendanceService] Error cancelling related auto-deductions:", err);
    }
  }

  /**
   * Helper to calculate metrics for manual attendance
   * @private
   */
  async _calculateManualMetrics(
    companyId,
    employeeId,
    date,
    checkIn,
    checkOut,
    timezone,
    originalData,
    isUpdate = false,
  ) {
    let lateMinutes =
      originalData.lateMinutes !== undefined &&
      originalData.lateMinutes !== null &&
      originalData.lateMinutes !== ""
        ? Math.max(0, parseInt(originalData.lateMinutes, 10) || 0)
        : 0;
    let status = String(originalData.status || "PRESENT").toUpperCase();
    let earlyLeaveMinutes =
      originalData.earlyLeaveMinutes !== undefined &&
      originalData.earlyLeaveMinutes !== null &&
      originalData.earlyLeaveMinutes !== ""
        ? Math.max(0, parseInt(originalData.earlyLeaveMinutes, 10) || 0)
        : 0;
    let workHours = null;
    let overtimeHours = 0;

    if (["ABSENT", "ON_LEAVE", "HOLIDAY"].includes(status)) {
      return {
        status,
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        workHours: 0,
        overtimeHours: 0,
      };
    }

    const shift = await this.getEmployeeShiftForDate(
      companyId,
      employeeId,
      date,
      timezone,
    );
    const settings = await this.prisma.hRSettings.findUnique({
      where: { companyId },
    });
    const latenessRules = await this.prisma.latenessRules.findUnique({
      where: { companyId },
    });

    const isRest = this.isRestDay(date, settings, timezone) || originalData.status === "OVERTIME" || originalData.status === "WEEKEND";
    if (isRest) {
      const restMetrics = this.resolveRestDayMetrics({
        recordDate: date,
        checkIn,
        checkOut,
        shift,
        settings,
        timezone,
      });
      return {
        status: "WEEKEND",
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        workHours: checkIn && checkOut ? restMetrics.workHours : (workHours !== null ? Math.round(workHours * 100) / 100 : null),
        overtimeHours: restMetrics.overtimeHours,
      };
    }

    const config = this.resolveShiftAndLatenessRules(
      shift,
      latenessRules,
      settings,
    );
    const workStartTime = config.workStartTime;
    const workEndTime = shift?.endTime || settings?.workEndTime || "18:00";
    const workStart = combineDateAndTime(date, workStartTime, timezone);
    const workEnd = combineDateAndTime(date, workEndTime, timezone);

    console.log(
      `📝 [METRICS] workStartTime: ${workStartTime}, workStartObj: ${workStart?.toISOString()}`,
    );
    console.log(`📝 [METRICS] checkIn: ${checkIn instanceof Date ? checkIn.toISOString() : checkIn}`);

    // If checkIn is provided and we should auto-calculate (lateMinutes is 0 or not provided)
    const originalLateMinutes =
      originalData.lateMinutes !== undefined
        ? parseInt(originalData.lateMinutes)
        : 0;

    // Only auto-calculate lateMinutes if it wasn't explicitly provided by HR
    const shouldAutoCalculateLate =
      originalData.lateMinutes === undefined ||
      originalData.lateMinutes === null ||
      originalData.lateMinutes === "" ||
      originalData.isAutoCalculate === true;

    if (checkIn && shouldAutoCalculateLate && workStart) {
      const graceTime = new Date(
        workStart.getTime() + config.allowanceMinutes * 60000,
      );
      const checkInDate = new Date(checkIn);

      console.log(
        `📝 [METRICS] allowanceMinutes: ${config.allowanceMinutes}, graceTime: ${graceTime.toISOString()}`,
      );

      if (checkInDate > graceTime) {
        lateMinutes = Math.floor(
          (checkInDate.getTime() - graceTime.getTime()) / 60000,
        );
        status = "LATE";
        console.log(
          `✅ [METRICS] Status set to LATE, lateMinutes: ${lateMinutes}`,
        );
      } else {
        lateMinutes = 0;
        console.log(`ℹ️ [METRICS] Not late. checkIn <= graceTime`);
      }
    }

    // If checkOut is provided and we should auto-calculate
    if (checkOut) {
      const elapsedWorkMinutes = checkIn ? Math.max(0, (checkOut - checkIn) / 60000) : 999;
      // Early leave (only if presence is >= 5 minutes to avoid false early checkout on accidental double punches)
      if (
        elapsedWorkMinutes >= 5 &&
        (originalData.earlyLeaveMinutes === undefined ||
        parseInt(originalData.earlyLeaveMinutes) === 0)
      ) {
        const earlyGrace = settings?.earlyLeaveGracePeriod || 15;
        const graceTimeOut = new Date(workEnd.getTime() - earlyGrace * 60000);
        if (checkOut < graceTimeOut) {
          earlyLeaveMinutes = Math.floor((workEnd - checkOut) / 60000);
        }
      } else if (elapsedWorkMinutes < 5) {
        earlyLeaveMinutes = 0;
      }

      // Overtime
      const overtime = (checkOut - workEnd) / 3600000;
      const minOvertime = parseFloat(settings?.overtimeMinHours) || 1;
      if (overtime >= minOvertime) {
        overtimeHours = overtime;
      }
    }

    // Work hours: standard shift includes paid break unless shift explicitly marks unpaidBreak === true
    if (checkIn && checkOut) {
      const actualWorkMinutes = Math.max(0, (checkOut - checkIn) / 60000);
      const breakDuration = (shift?.unpaidBreak === true) ? (shift?.breakDuration || 0) : 0;
      workHours = Math.max(0, (actualWorkMinutes - breakDuration) / 60);
    }

    // Final status check to ensure consistency
    if (lateMinutes > 0) {
      if (status === "PRESENT" && originalData.status === "PRESENT") {
        console.log(
          `✅ [METRICS] Keeping status PRESENT as requested by user override, despite lateMinutes = ${lateMinutes}`,
        );
      } else {
        status = "LATE";
        console.log(
          `✅ [METRICS] Final status forced to LATE because lateMinutes > 0`,
        );
      }
    } else if (status === "LATE") {
      // Never persist LATE with 0 late minutes (e.g. after HR waives delay to 0)
      status = "PRESENT";
    } else if (earlyLeaveMinutes > 0 && status === "PRESENT") {
      if (originalData.status === "PRESENT") {
        console.log(
          `✅ [METRICS] Keeping status PRESENT as requested by user override, despite early leave`,
        );
      } else {
        status = "EARLY_LEAVE";
      }
    }

    // ⭐ FIX: If HR explicitly provided `lateMinutes` as 0 in edit mode, trust it.
    // However, we identify "explicit 0" by checking if 'isEditMode' was passed or just keeping it simple:
    // Actually, to not break manual creation, if it's already recalculated we just return it.

    return {
      lateMinutes,
      status,
      earlyLeaveMinutes,
      workHours: workHours !== null ? Math.round(workHours * 100) / 100 : null,
      overtimeHours: Math.round(overtimeHours * 100) / 100,
    };
  }

  /**
   * إعادة حساب الحضور والانصراف عند تغيير تفاصيل المناوبة
   */
  async recalculateShiftAttendances(companyId, shiftId) {
    try {
      console.log(
        `🔄 [AttendanceService] Started recalculating attendance for shift ${shiftId}`,
      );

      // جلب المهام المرتبطة بهذه المناوبة الشهر الحالي والسابق
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const assignments = await this.prisma.shiftAssignment.findMany({
        where: {
          companyId,
          shiftId,
          date: { gte: thirtyDaysAgo },
        },
      });

      if (assignments.length === 0) {
        console.log(
          `✅ [AttendanceService] No assignments found for shift ${shiftId} in the last 30 days.`,
        );
        return;
      }

      // لكل مهمة، نبحث عن سجل حضور في نفس اليوم ونعيد حسابه
      let updatedCount = 0;

      const timezone = await this.getCompanyTimezone(companyId);

      for (const assignment of assignments) {
        // Find attendance record
        const attendance = await this.prisma.attendance.findUnique({
          where: {
            userId_date: {
              userId: assignment.userId,
              date: assignment.date,
            },
          },
        });

        if (attendance && attendance.checkIn) {
          console.log(`🔄 Recalculating attendance id: ${attendance.id}`);

          const metrics = await this._calculateManualMetrics(
            companyId,
            attendance.userId,
            attendance.date,
            attendance.checkIn,
            attendance.checkOut,
            timezone,
            { lateMinutes: 0, earlyLeaveMinutes: 0 }, // Force recalculation
          );

          await this.prisma.attendance.update({
            where: { id: attendance.id },
            data: {
              status: metrics.status,
              lateMinutes: metrics.lateMinutes,
              earlyLeaveMinutes: metrics.earlyLeaveMinutes,
              workHours: metrics.workHours,
              overtimeHours: metrics.overtimeHours,
            },
          });

          updatedCount++;
        }
      }

      console.log(
        `✅ [AttendanceService] Finished recalculating ${updatedCount} attendance records for shift ${shiftId}`,
      );
    } catch (error) {
      console.error(
        "❌ [AttendanceService] Error in recalculateShiftAttendances:",
        error,
      );
    }
  }

  /**
   * تقرير الحضور الشهري
   */
  async getMonthlyReport(
    companyId,
    year,
    month,
    employeeId = null,
    departmentId = null,
  ) {
    try {
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const timezone = await this.getCompanyTimezone(companyId);
      const { employees } = await attendanceReports.loadMonth(this.prisma, {
        companyId,
        year,
        month,
        timezone,
        employeeId,
        departmentId,
      });

      let overtimeRows = [];
      try {
        if (this.prisma.overtimeSession && this.prisma.overtimeSession.findMany) {
          overtimeRows = await this.prisma.overtimeSession.findMany({
            where: {
              companyId,
              status: "APPROVED",
              startedAt: { gte: startDate, lte: endDate },
              userId: employeeId
                ? employeeId
                : { in: employees.map((e) => e.id) },
            },
          });
        }
      } catch (_e) {
        overtimeRows = [];
      }

      // 2.5) Resolve approver names (approvedBy is a user id — the report shows a name)
      const overtimeApproverIds = [
        ...new Set(overtimeRows.map((r) => r.approvedBy).filter(Boolean)),
      ];
      let overtimeApproverNames = {};
      if (
        overtimeApproverIds.length > 0 &&
        this.prisma.user &&
        typeof this.prisma.user.findMany === "function"
      ) {
        try {
          const approvers = await this.prisma.user.findMany({
            where: { id: { in: overtimeApproverIds }, companyId },
            select: { id: true, firstName: true, lastName: true },
          });
          (approvers || []).forEach((u) => {
            overtimeApproverNames[u.id] =
              `${u.firstName || ""} ${u.lastName || ""}`.trim() || null;
          });
        } catch (_approverErr) {
          overtimeApproverNames = {};
        }
      }

      // 3. Process data per employee
      const employeeStats = {};
      employees.forEach((emp) => {
        employeeStats[emp.id] = {
          id: emp.id,
          userId: emp.id,
          name: emp.name,
          employeeNumber: emp.employeeNumber,
          department: emp.department,
          departmentId: emp.departmentId,
          position: emp.position,
          presentDays: emp.totals.present + emp.totals.late,
          lateDays: emp.totals.late,
          absentDays: emp.totals.absent,
          totalWorkHours: emp.workHours,
          totalLateMinutes: emp.lateMinutes,
          attendanceRate: attendanceReports.attendanceRate(emp.totals),
          overtimeHours: 0,
          overtimeSessions: [],
        };
      });

      let totalOvertimeHours = 0;
      overtimeRows.forEach((row) => {
        const stats = employeeStats[row.userId];
        if (!stats) return;
        const rawHours = row.requestedMinutes
          ? Number(row.requestedMinutes) / 60
          : Number(row.durationSec || 0) / 3600;
        const roundedSessionHours = Math.round(rawHours * 100) / 100;
        stats.overtimeHours += rawHours;
        totalOvertimeHours += rawHours;
        stats.overtimeSessions.push({
          id: row.id,
          from: row.requestedStartAt || row.startedAt || null,
          to: row.requestedEndAt || row.endedAt || null,
          hours: roundedSessionHours,
          approvedBy: row.approvedBy
            ? overtimeApproverNames[row.approvedBy] || null
            : null,
          decidedAt: row.decidedAt || null,
        });
      });

      Object.values(employeeStats).forEach((stats) => {
        stats.overtimeHours = Math.round(stats.overtimeHours * 100) / 100;
      });

      // 4. Department breakdown
      const departments = new Map();
      employees.forEach((emp) => {
        departments.set(emp.department, [
          ...(departments.get(emp.department) || []),
          emp,
        ]);
      });
      const rateOf = (group) =>
        attendanceReports.attendanceRate(attendanceReports.sumTotals(group)) ?? 0;
      const byDepartment = [...departments].map(([department, group]) => ({
        department,
        employees: group.length,
        rate: rateOf(group),
      }));

      // 5. Global aggregates
      const totals = attendanceReports.sumTotals(employees);
      const totalWorkHours = employees.reduce((sum, e) => sum + e.workHours, 0);
      const totalDaysWorked = employees.reduce((sum, e) => sum + e.daysWorked, 0);

      return {
        totalEmployees: employees.length,
        presentDays: totals.present + totals.late,
        absentDays: totals.absent,
        lateDays: totals.late,
        averageWorkHours:
          totalDaysWorked > 0
            ? parseFloat((totalWorkHours / totalDaysWorked).toFixed(1))
            : 0,
        attendanceRate: rateOf(employees),
        totalOvertimeHours: Math.round(totalOvertimeHours * 100) / 100,
        byDepartment,
        employees: Object.values(employeeStats),
      };
    } catch (error) {
      console.error("❌ Error getting monthly report:", error);
      throw error;
    }
  }

  /**
   * تقرير أيام الغياب المعروض في شاشة التقارير
   */
  async getAbsentDaysScreenReport(
    companyId,
    year,
    month,
    employeeId = null,
    departmentId = null,
  ) {
    try {
      const timezone = await this.getCompanyTimezone(companyId);
      const { days, employees } = await attendanceReports.loadMonth(this.prisma, {
        companyId,
        year,
        month,
        timezone,
        employeeId,
        departmentId,
      });
      const totals = attendanceReports.sumTotals(employees);

      return {
        month,
        year,
        totalEmployees: employees.length,
        totalAbsentDays: totals.absent,
        totalWorkingDays: days.filter((d) => d.isWorkingDay && !d.isHoliday).length,
        attendanceRate: attendanceReports.attendanceRate(totals) ?? 0,
        employees: employees
          .map((emp) => ({
            id: emp.id,
            userId: emp.id,
            name: emp.name,
            employeeNumber: emp.employeeNumber,
            department: emp.department,
            departmentId: emp.departmentId,
            position: emp.position,
            absentDays: emp.totals.absent,
            absentDates: emp.absentDates,
            halfDayDates: emp.halfDayDates,
            attendanceRate: attendanceReports.attendanceRate(emp.totals),
          }))
          .sort((a, b) => b.absentDays - a.absentDays),
      };
    } catch (error) {
      console.error("❌ Error getting absent days screen report:", error);
      throw error;
    }
  }

  /**
   * تقرير أيام الغياب التفصيلي لكل موظف
   * يعرض التواريخ الفعلية لأيام الغياب في الشهر
   * Rewards eligibility is decided from this one: the screen uses getAbsentDaysScreenReport.
   */
  async getAbsentDaysReport(
    companyId,
    year,
    month,
    employeeId = null,
    departmentId = null,
  ) {
    try {
      const timezone = await this.getCompanyTimezone(companyId);

      const settings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
        select: { workDays: true, publicHolidays: true },
      });

      let workDaysConfig = [1, 2, 3, 4, 5];
      try {
        if (settings?.workDays) {
          workDaysConfig =
            typeof settings.workDays === "string"
              ? JSON.parse(settings.workDays)
              : settings.workDays;
        }
      } catch (e) {
        console.error("⚠️ [AbsentDays] Error parsing workDays:", e);
      }

      let publicHolidays = [];
      try {
        if (settings?.publicHolidays) {
          publicHolidays = JSON.parse(settings.publicHolidays);
        }
      } catch (e) {
        console.error("⚠️ [AbsentDays] Error parsing publicHolidays:", e);
      }

      const holidaySet = new Set(
        (Array.isArray(publicHolidays) ? publicHolidays : []).map((h) =>
          String(h).split("T")[0],
        ),
      );

      const dateKeyOf = (d) =>
        getDateStringInTimezone(new Date(d), timezone);

      const now = new Date();
      const isCurrentMonth =
        now.getFullYear() === year && now.getMonth() + 1 === month;
      const daysInMonth = new Date(year, month, 0).getDate();
      const limitDay = isCurrentMonth ? now.getDate() : daysInMonth;

      const workingDates = [];
      for (let day = 1; day <= limitDay; day++) {
        const date = new Date(year, month - 1, day);
        const dateKey = dateKeyOf(date);
        if (workDaysConfig.includes(date.getDay()) && !holidaySet.has(dateKey)) {
          workingDates.push(dateKey);
        }
      }

      const userWhere = {
        employeeNumber: { not: null },
        OR: [
          { companyId },
          { userCompanies: { some: { companyId, isActive: true } } },
        ],
      };
      if (employeeId) userWhere.id = employeeId;
      if (departmentId) userWhere.departmentId = departmentId;

      const activeEmployees = await this.prisma.user.findMany({
        where: userWhere,
        include: {
          departmentRelation: { select: { id: true, name: true } },
          positionRelation: { select: { title: true } },
        },
      });

      if (activeEmployees.length === 0) {
        return {
          month,
          year,
          totalEmployees: 0,
          totalAbsentDays: 0,
          totalWorkingDays: workingDates.length,
          attendanceRate: 0,
          employees: [],
        };
      }

      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59);

      const attendanceRecords = await this.prisma.attendance.findMany({
        where: {
          companyId,
          date: { gte: startDate, lte: endDate },
          userId: employeeId
            ? employeeId
            : { in: activeEmployees.map((e) => e.id) },
        },
        select: { userId: true, date: true, status: true },
      });

      const attendedByUser = {};
      attendanceRecords.forEach((r) => {
        if (r.status === "ABSENT") return;
        const key = dateKeyOf(r.date);
        if (!attendedByUser[r.userId]) attendedByUser[r.userId] = new Set();
        attendedByUser[r.userId].add(key);
      });

      const approvedLeaves = await this.prisma.leaveRequest.findMany({
        where: {
          companyId,
          status: "APPROVED",
          userId: employeeId
            ? employeeId
            : { in: activeEmployees.map((e) => e.id) },
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
        select: { userId: true, startDate: true, endDate: true },
      });

      const leaveByUser = {};
      approvedLeaves.forEach((l) => {
        if (!leaveByUser[l.userId]) leaveByUser[l.userId] = new Set();
        let cur = new Date(l.startDate);
        const last = new Date(l.endDate);
        while (cur <= last) {
          leaveByUser[l.userId].add(dateKeyOf(cur));
          cur.setDate(cur.getDate() + 1);
        }
      });

      const employeesReport = activeEmployees.map((emp) => {
        const hireDate = emp.hireDate ? dateKeyOf(emp.hireDate) : null;
        const attendedSet = attendedByUser[emp.id] || new Set();
        const leaveSet = leaveByUser[emp.id] || new Set();

        const absentDates = workingDates.filter((d) => {
          if (leaveSet.has(d)) return false;
          if (attendedSet.has(d)) return false;
          if (hireDate && d < hireDate) return false;
          return true;
        });

        return {
          id: emp.id,
          userId: emp.id,
          name: `${emp.firstName} ${emp.lastName}`,
          employeeNumber: emp.employeeNumber,
          department: emp.departmentRelation?.name || "بدون قسم",
          departmentId: emp.departmentRelation?.id,
          position: emp.positionRelation?.title || "-",
          absentDays: absentDates.length,
          absentDates,
          attendanceRate:
            workingDates.length > 0
              ? parseFloat(
                  ((1 - absentDates.length / workingDates.length) * 100).toFixed(
                    1,
                  ),
                )
              : 0,
        };
      });

      const sorted = employeesReport.sort(
        (a, b) => b.absentDays - a.absentDays,
      );
      const totalAbsentDays = sorted.reduce(
        (sum, e) => sum + e.absentDays,
        0,
      );

      return {
        month,
        year,
        totalEmployees: sorted.length,
        totalAbsentDays,
        totalWorkingDays: workingDates.length,
        attendanceRate:
          sorted.length > 0 && workingDates.length > 0
            ? parseFloat(
                (
                  (1 -
                    totalAbsentDays / (sorted.length * workingDates.length)) *
                  100
                ).toFixed(1),
              )
            : 0,
        employees: sorted,
      };
    } catch (error) {
      console.error("❌ Error getting absent days report:", error);
      throw error;
    }
  }

  /**
   * كشف الحضور الشهري التفصيلي (موظف × يوم)
   * يعرض حالة كل موظف في كل يوم: حاضر/متأخر/غائب/إجازة/عطلة + وقت الحضور والانصراف
   */
  async getMonthlyAttendanceSheet(
    companyId,
    year,
    month,
    employeeId = null,
    departmentId = null,
  ) {
    try {
      const timezone = await this.getCompanyTimezone(companyId);
      const { days, employees } = await attendanceReports.loadMonth(this.prisma, {
        companyId,
        year,
        month,
        timezone,
        employeeId,
        departmentId,
      });
      const timeFormat = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const timeOf = (d) => (d ? timeFormat.format(new Date(d)) : null);

      return {
        month,
        year,
        days,
        totalEmployees: employees.length,
        totals: attendanceReports.sumTotals(employees),
        employees: employees
          .map((emp) => ({
            id: emp.id,
            name: emp.name,
            employeeNumber: emp.employeeNumber,
            department: emp.department,
            position: emp.position,
            totals: emp.totals,
            cells: emp.cells.map((cell) => ({
              ...cell,
              checkIn: timeOf(cell.checkIn),
              checkOut: timeOf(cell.checkOut),
            })),
          }))
          .sort(
            (a, b) =>
              a.department.localeCompare(b.department, "ar") ||
              a.name.localeCompare(b.name, "ar"),
          ),
      };
    } catch (error) {
      console.error("❌ Error getting monthly attendance sheet:", error);
      throw error;
    }
  }

  /**
   * تصدير سجل الحضور لملف Excel
   */
  async exportAttendance(companyId, options = {}) {
    try {
      const xlsx = require("xlsx");
      const {
        employeeId,
        startDate,
        endDate,
        status,
        autoClosedOnly,
        autoCloseReviewStatus,
      } = options;

      const where = { companyId };
      const timezone = await this.getCompanyTimezone(companyId);
      const normalizedAutoCloseReviewStatus =
        AUTO_CLOSE_REVIEW_STATUSES.includes(autoCloseReviewStatus)
          ? autoCloseReviewStatus
          : null;
      const autoClosedFilterEnabled =
        autoClosedOnly === true || autoClosedOnly === "true";

      if (employeeId) where.userId = employeeId;
      Object.assign(where, buildStatusWhere(status));

      if (startDate || endDate) {
        where.date = {};
        if (startDate) where.date.gte = parseDbDateInput(startDate, timezone);
        if (endDate) {
          where.date.lte = parseDbDateInput(endDate, timezone);
        }
      }

      if (autoClosedFilterEnabled || normalizedAutoCloseReviewStatus) {
        where.autoCloseAudit = {
          is: {
            autoClosedAt: { not: null },
            ...(normalizedAutoCloseReviewStatus
              ? { reviewStatus: normalizedAutoCloseReviewStatus }
              : {}),
          },
        };
      }

      let records;
      let autoCloseAuditTableAvailable = true;

      try {
        records = await this.prisma.attendance.findMany({
          where,
          include: {
            autoCloseAudit: true,
          },
          orderBy: { date: "desc" },
        });
      } catch (error) {
        if (!this.isMissingAutoCloseAuditTable(error)) {
          throw error;
        }

        autoCloseAuditTableAvailable = false;

        if (autoClosedFilterEnabled || normalizedAutoCloseReviewStatus) {
          records = [];
        } else {
          const whereWithoutAutoCloseAudit = { ...where };
          delete whereWithoutAutoCloseAudit.autoCloseAudit;
          records = await this.prisma.attendance.findMany({
            where: whereWithoutAutoCloseAudit,
            orderBy: { date: "desc" },
          });
        }
      }

      // جلب بيانات المستخدمين بشكل منفصل
      const userIds = [...new Set(records.map((r) => r.userId))];
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          employeeNumber: true,
          departmentRelation: { select: { name: true } },
        },
      });
      const usersMap = new Map(users.map((u) => [u.id, u]));

      // تحويل البيانات لصيغة Excel
      const statusLabels = {
        PRESENT: "حاضر",
        ABSENT: "غائب",
        LATE: "متأخر",
        HALF_DAY: "نصف يوم",
        ON_LEAVE: "إجازة",
        HOLIDAY: "عطلة",
        WEEKEND: "عطلة أسبوعية",
        REMOTE: "عن بُعد",
      };
      const autoCloseReviewLabels = {
        PENDING: "بانتظار المراجعة",
        REVIEWED: "تمت المراجعة",
        ADJUSTED: "تم التعديل",
        DISMISSED: "اعتماد كما هو",
      };

      const data = records.map((record) => {
        const user = usersMap.get(record.userId);
        return {
          "رقم الموظف": user?.employeeNumber || "-",
          "اسم الموظف":
            `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "-",
          القسم: user?.departmentRelation?.name || "-",
          التاريخ: record.date
            ? new Date(record.date).toLocaleDateString("ar-EG")
            : "-",
          "وقت الحضور": record.checkIn
            ? new Date(record.checkIn).toLocaleTimeString("ar-EG", {
                timeZone: timezone,
                hour: "2-digit",
                minute: "2-digit",
              })
            : "-",
          "وقت الانصراف": record.checkOut
            ? new Date(record.checkOut).toLocaleTimeString("ar-EG", {
                timeZone: timezone,
                hour: "2-digit",
                minute: "2-digit",
              })
            : "-",
          "ساعات العمل": record.workHours ? record.workHours.toFixed(1) : "-",
          "ساعات إضافية": record.overtimeHours
            ? record.overtimeHours.toFixed(1)
            : "-",
          "دقائق التأخير": record.lateMinutes || 0,
          "دقائق الخروج المبكر": record.earlyLeaveMinutes || 0,
          الحالة: statusLabels[record.status] || record.status,
          "مغلق تلقائيًا":
            autoCloseAuditTableAvailable && record.autoCloseAudit?.autoClosedAt
              ? "نعم"
              : "لا",
          "حالة مراجعة الإغلاق":
            autoCloseAuditTableAvailable && record.autoCloseAudit?.autoClosedAt
              ? autoCloseReviewLabels[record.autoCloseAudit.reviewStatus] ||
                record.autoCloseAudit.reviewStatus
              : "-",
          "سبب الإغلاق التلقائي":
            autoCloseAuditTableAvailable && record.autoCloseAudit?.autoClosedAt
              ? record.autoCloseAudit.autoCloseReason || "-"
              : "-",
          "وقت الإغلاق التلقائي":
            autoCloseAuditTableAvailable &&
            record.autoCloseAudit?.scheduledCheckOut
              ? new Date(
                  record.autoCloseAudit.scheduledCheckOut,
                ).toLocaleTimeString("ar-EG", {
                  timeZone: timezone,
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "-",
          ملاحظات: record.notes || "-",
        };
      });

      // إنشاء workbook
      const ws = xlsx.utils.json_to_sheet(data, {
        header: [
          "رقم الموظف",
          "اسم الموظف",
          "القسم",
          "التاريخ",
          "وقت الحضور",
          "وقت الانصراف",
          "ساعات العمل",
          "ساعات إضافية",
          "دقائق التأخير",
          "دقائق الخروج المبكر",
          "الحالة",
          "مغلق تلقائيًا",
          "حالة مراجعة الإغلاق",
          "سبب الإغلاق التلقائي",
          "وقت الإغلاق التلقائي",
          "ملاحظات",
        ],
      });

      // تعيين عرض الأعمدة
      ws["!cols"] = [
        { wch: 12 },
        { wch: 25 },
        { wch: 15 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 15 },
        { wch: 18 },
        { wch: 12 },
        { wch: 14 },
        { wch: 18 },
        { wch: 22 },
        { wch: 18 },
        { wch: 30 },
      ];

      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, ws, "سجل الحضور");

      // تحويل لـ buffer
      const buffer = xlsx.write(wb, { type: "buffer", bookType: "xlsx" });

      return buffer;
    } catch (error) {
      console.error("❌ Error exporting attendance:", error);
      throw error;
    }
  }

  /**
   * إحصائيات الحضور
   */
  async getAttendanceStats(companyId, startDate, endDate) {
    try {
      // تواريخ افتراضية = الشهر الحالي (كانت new Date(undefined) ترمي 500)
      const now = new Date();
      const parsedStart = startDate ? new Date(startDate) : null;
      const parsedEnd = endDate ? new Date(endDate) : null;
      const rangeStart =
        parsedStart && !Number.isNaN(parsedStart.getTime())
          ? parsedStart
          : new Date(now.getFullYear(), now.getMonth(), 1);
      const rangeEnd =
        parsedEnd && !Number.isNaN(parsedEnd.getTime())
          ? parsedEnd
          : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      const where = {
        companyId,
        date: {
          gte: rangeStart,
          lte: rangeEnd,
        },
      };

      const [totalRecords, byStatus, avgWorkHours, totalOvertime] =
        await Promise.all([
          this.prisma.attendance.count({ where }),
          this.prisma.attendance.groupBy({
            by: ["status"],
            where,
            _count: true,
          }),
          this.prisma.attendance.aggregate({
            where,
            _avg: { workHours: true },
          }),
          this.prisma.attendance.aggregate({
            where,
            _sum: { overtimeHours: true },
          }),
        ]);

      return {
        totalRecords,
        byStatus: byStatus.reduce((acc, item) => {
          acc[item.status] = item._count;
          return acc;
        }, {}),
        avgWorkHours: avgWorkHours._avg.workHours || 0,
        totalOvertimeHours: totalOvertime._sum.overtimeHours || 0,
      };
    } catch (error) {
      console.error("❌ Error getting attendance stats:", error);
      throw error;
    }
  }  /**
   * Helper to resolve both userId and employeeRelId for employee/user attendance queries
   */
  async resolveEmployeeIdentifiers(companyId, identifier) {
    if (!identifier || !companyId) return { targetUserId: null, targetEmployeeRelId: null };

    const emp = await this.prisma.employee.findFirst({
      where: {
        companyId,
        OR: [{ id: identifier }, { userId: identifier }],
      },
      select: { id: true, userId: true },
    });

    return {
      targetUserId: emp?.userId || identifier,
      targetEmployeeRelId: emp?.id || null,
    };
  }

  /**
   * جلب حضور اليوم لموظف محدد
   */
  async getTodayAttendanceForEmployee(companyId, employeeId, date) {
    try {
      if (!companyId || !employeeId) return null;

      const timezone = await this.getCompanyTimezone(companyId);
      const attendanceDate = date
        ? parseDbDateInput(date, timezone)
        : normalizeDateForDb(new Date(), timezone);

      const { targetUserId, targetEmployeeRelId } = await this.resolveEmployeeIdentifiers(companyId, employeeId);
      if (!targetUserId && !targetEmployeeRelId) return null;

      const conditions = [];
      if (targetUserId) conditions.push({ userId: targetUserId });
      if (targetEmployeeRelId) conditions.push({ employeeRelId: targetEmployeeRelId });

      const attendance = await this.prisma.attendance.findFirst({
        where: {
          companyId,
          date: attendanceDate,
          OR: conditions,
        },
      });

      return attendance;
    } catch (error) {
      console.error("❌ Error getting today attendance for employee:", error);
      throw error;
    }
  }

  /**
   * جلب إحصائيات الحضور لموظف محدد
   */
  async getAttendanceStatsForEmployee(
    companyId,
    employeeId,
    startDate,
    endDate,
  ) {
    try {
      if (!companyId || !employeeId) {
        return {
          totalDays: 0,
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          totalWorkHours: 0,
          totalOvertimeHours: 0,
          attendanceRate: 0,
        };
      }

      const timezone = await this.getCompanyTimezone(companyId);
      const normalizedEndDate =
        parseDbDateInput(endDate, timezone) ||
        normalizeDateForDb(new Date(), timezone);
      const normalizedStartDate =
        parseDbDateInput(startDate, timezone) ||
        (() => {
          const rangeStart = new Date(normalizedEndDate);
          rangeStart.setUTCDate(rangeStart.getUTCDate() - 30);
          return rangeStart;
        })();

      const { targetUserId, targetEmployeeRelId } = await this.resolveEmployeeIdentifiers(companyId, employeeId);
      if (!targetUserId && !targetEmployeeRelId) {
        return {
          totalDays: 0,
          presentDays: 0,
          lateDays: 0,
          absentDays: 0,
          totalWorkHours: 0,
          totalOvertimeHours: 0,
          attendanceRate: 0,
        };
      }

      const conditions = [];
      if (targetUserId) conditions.push({ userId: targetUserId });
      if (targetEmployeeRelId) conditions.push({ employeeRelId: targetEmployeeRelId });

      const where = {
        companyId,
        OR: conditions,
        date: {
          gte: normalizedStartDate,
          lte: normalizedEndDate,
        },
      };

      const [
        totalDays,
        presentDays,
        lateDays,
        absentDays,
        workHours,
        overtimeHours,
      ] = await Promise.all([
        this.prisma.attendance.count({ where }),
        this.prisma.attendance.count({
          where: {
            ...where,
            status: { in: ["PRESENT", "LATE", "HALF_DAY"] },
          },
        }),
        this.prisma.attendance.count({
          where: { ...where, lateMinutes: { gt: 0 } },
        }),
        this.prisma.attendance.count({ where: { ...where, status: "ABSENT" } }),
        this.prisma.attendance.aggregate({ where, _sum: { workHours: true } }),
        this.prisma.attendance.aggregate({
          where,
          _sum: { overtimeHours: true },
        }),
      ]);

      const attendanceRate =
        totalDays > 0 ? (presentDays / totalDays) * 100 : 0;

      return {
        totalDays,
        presentDays,
        lateDays,
        absentDays,
        totalWorkHours: workHours._sum.workHours || 0,
        totalOvertimeHours: overtimeHours._sum.overtimeHours || 0,
        attendanceRate,
      };
    } catch (error) {
      console.error("❌ Error getting attendance stats for employee:", error);
      throw error;
    }
  }

  /**
   * جلب سجل الحضور الأخير لموظف محدد
   */
  async getRecentAttendanceForEmployee(companyId, employeeId, options = 10) {
    try {
      const normalizedOptions =
        typeof options === "number" ? { limit: options } : options || {};
      const timezone = await this.getCompanyTimezone(companyId);
      const limit = Math.max(
        1,
        Number.parseInt(normalizedOptions.limit, 10) || 10,
      );
      const page = Math.max(
        1,
        Number.parseInt(normalizedOptions.page, 10) || 1,
      );

      if (!companyId || !employeeId) {
        return {
          records: [],
          page,
          limit,
          hasMore: false,
        };
      }

      const { targetUserId, targetEmployeeRelId } = await this.resolveEmployeeIdentifiers(companyId, employeeId);
      if (!targetUserId && !targetEmployeeRelId) {
        return {
          records: [],
          page,
          limit,
          hasMore: false,
        };
      }

      const conditions = [];
      if (targetUserId) conditions.push({ userId: targetUserId });
      if (targetEmployeeRelId) conditions.push({ employeeRelId: targetEmployeeRelId });

      const where = {
        companyId,
        OR: conditions,
      };

      if (normalizedOptions.startDate || normalizedOptions.endDate) {
        where.date = {};

        if (normalizedOptions.startDate) {
          where.date.gte = parseDbDateInput(
            normalizedOptions.startDate,
            timezone,
          );
        }

        if (normalizedOptions.endDate) {
          where.date.lte = parseDbDateInput(
            normalizedOptions.endDate,
            timezone,
          );
        }
      }

      const attendance = await this.prisma.attendance.findMany({
        where: {
          ...where,
        },
        orderBy: [{ date: "desc" }, { checkIn: "desc" }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });

      return {
        records: attendance.slice(0, limit),
        page,
        limit,
        hasMore: attendance.length > limit,
      };
    } catch (error) {
      console.error("❌ Error getting recent attendance for employee:", error);
      throw error;
    }
  }

  /**
   * حساب سلسلة الحضور المتواصل (Attendance Streak)
   */
  async calculateAttendanceStreak(companyId, userId, type = "PRESENT") {
    try {
      // جلب إعدادات الشركة لمعرفة أيام العمل
      const settings = await this.prisma.hRSettings.findUnique({
        where: { companyId },
        select: { workDays: true },
      });

      const { workDays } = this.parseWorkAndRestDays(settings?.workDays);

      // جلب آخر 60 سجل حضور
      const records = await this.prisma.attendance.findMany({
        where: {
          companyId,
          userId,
        },
        orderBy: { date: "desc" },
        take: 60,
      });

      if (records.length === 0) return 0;

      let streak = 0;
      let checkDate = getStartOfDayInEgypt();

      // التراجع لأقرب يوم عمل إذا كان اليوم إجازة
      while (!workDays.includes(checkDate.getDay())) {
        checkDate.setDate(checkDate.getDate() - 1);
      }

      const recordMap = {};
      records.forEach((r) => {
        const d = getStartOfDayInEgypt(r.date).getTime();
        recordMap[d] = r.status;
      });

      const today = getStartOfDayInEgypt();

      while (true) {
        if (!workDays.includes(checkDate.getDay())) {
          checkDate.setDate(checkDate.getDate() - 1);
          continue;
        }

        const status = recordMap[checkDate.getTime()];
        const isMatch =
          type === "PRESENT"
            ? (status === "PRESENT" || status === "OVERTIME")
            : status && status !== "ABSENT";

        if (isMatch) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          if (checkDate.getTime() === today.getTime() && !status) {
            checkDate.setDate(checkDate.getDate() - 1);
            continue;
          }
          break;
        }

        if (streak >= 60) break;
      }

      return streak;
    } catch (error) {
      console.error("❌ [Attendance] Error calculating streak:", error);
      return 0;
    }
  }

  /**
   * 🔍 تقرير البصمات المفقودة (محاولات تمت على الأجهزة ولم تُسجل في الحضور)
   * @param {string} companyId
   * @param {object} filters
   */
  async getMissingPunchesReport(companyId, filters = {}) {
    try {
      const { startDate, endDate, userId, limit = 50, page = 1 } = filters;
      const skip = (Math.max(1, Number(page)) - 1) * Math.max(1, Number(limit));
      const take = Math.max(1, Math.min(200, Number(limit)));

      const where = {
        companyId,
        action: "CHECK_IN",
      };

      if (userId) {
        where.userId = userId;
      }

      if (startDate || endDate) {
        where.attendanceDate = {};
        if (startDate) {
          where.attendanceDate.gte = new Date(startDate);
        }
        if (endDate) {
          where.attendanceDate.lte = new Date(endDate);
        }
      }

      // جلب المحاولات للفحص
      const attempts = await this.prisma.hrAttendanceAttempt.findMany({
        where,
        orderBy: { attemptedAt: "desc" },
        take: 500,
      });

      const userIds = [...new Set(attempts.map((a) => a.userId))];

      const [users, employees, attendances] = await Promise.all([
        this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        }),
        this.prisma.employee.findMany({
          where: { companyId, userId: { in: userIds } },
          select: { id: true, userId: true, employeeNumber: true, departmentId: true },
        }),
        this.prisma.attendance.findMany({
          where: {
            companyId,
            userId: { in: userIds },
            ...(where.attendanceDate ? { date: where.attendanceDate } : {}),
          },
          select: { id: true, userId: true, date: true, checkIn: true },
        }),
      ]);

      const userMap = new Map(users.map((u) => [u.id, u]));
      const empMap = new Map(employees.map((e) => [e.userId, e]));
      const attendanceMap = new Set(
        attendances
          .filter((a) => Boolean(a.checkIn))
          .map((a) => {
            const dateStr = a.date instanceof Date ? a.date.toISOString().split("T")[0] : String(a.date).split("T")[0];
            return `${a.userId}_${dateStr}`;
          }),
      );

      const missingAttempts = [];
      const employeeCounter = new Map();

      for (const attempt of attempts) {
        const dateStr = attempt.attendanceDate instanceof Date
          ? attempt.attendanceDate.toISOString().split("T")[0]
          : String(attempt.attendanceDate).split("T")[0];
        const key = `${attempt.userId}_${dateStr}`;
        const hasAttendance = attendanceMap.has(key);

        const isMissing = !hasAttendance || !attempt.attendanceId;

        if (isMissing) {
          const user = userMap.get(attempt.userId);
          const emp = empMap.get(attempt.userId);
          const userName = user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email : "غير معروف";

          missingAttempts.push({
            id: attempt.id,
            userId: attempt.userId,
            userName,
            employeeCode: emp?.employeeNumber || null,
            attendanceDate: attempt.attendanceDate,
            attemptedAt: attempt.attemptedAt,
            action: attempt.action,
            result: attempt.result,
            reason: attempt.reason,
            deviceType: attempt.deviceType,
            clientIp: attempt.clientIp,
            method: attempt.method,
            branchIpMatch: attempt.branchIpMatch,
            hasAttendanceRecord: hasAttendance,
            attendanceId: attempt.attendanceId,
          });

          const currentCount = employeeCounter.get(attempt.userId) || {
            userId: attempt.userId,
            userName,
            employeeCode: emp?.employeeNumber || null,
            count: 0,
            latestAttemptAt: attempt.attemptedAt,
          };
          currentCount.count += 1;
          if (new Date(attempt.attemptedAt) > new Date(currentCount.latestAttemptAt)) {
            currentCount.latestAttemptAt = attempt.attemptedAt;
          }
          employeeCounter.set(attempt.userId, currentCount);
        }
      }

      const totalCount = missingAttempts.length;
      const paginatedAttempts = missingAttempts.slice(skip, skip + take);

      return {
        summary: {
          totalMissingPunches: totalCount,
          totalAffectedEmployees: employeeCounter.size,
          byEmployee: Array.from(employeeCounter.values()).sort((a, b) => b.count - a.count),
        },
        attempts: paginatedAttempts,
        pagination: {
          page: Number(page),
          limit: take,
          total: totalCount,
          pages: Math.ceil(totalCount / take) || 1,
        },
      };
    } catch (error) {
      console.error("❌ [Attendance] Error getting missing punches report:", error);
      throw error;
    }
  }

  /**
   * 🔄 فحص يومي للبصمات المفقودة وإرسال تنبيه للإدارة
   * @param {string} companyId
   * @param {Date|string|null} targetDate
   */
  async checkDailyMissingPunches(companyId, targetDate = null) {
    try {
      const timezone = await this.getCompanyTimezone(companyId);
      const dateObj = targetDate ? new Date(targetDate) : new Date();
      const checkDateForDb = normalizeDateForDb(dateObj, timezone);

      const report = await this.getMissingPunchesReport(companyId, {
        startDate: checkDateForDb,
        endDate: checkDateForDb,
        limit: 100,
      });

      const missingCount = report.summary.totalMissingPunches;
      const affectedCount = report.summary.totalAffectedEmployees;

      if (missingCount > 0) {
        const topAffectedNames = report.summary.byEmployee
          .slice(0, 3)
          .map((e) => `${e.userName} (${e.count})`)
          .join("، ");

        await hrNotificationService.notifyHrEvent({
          companyId,
          notificationKey: "notifyOnAttendanceIssue",
          includeManagers: true,
          title: "⚠️ رصد بصمات مفقودة لم تُسجل",
          message: `تم رصد ${missingCount} محاولة بصمة لم تُسجل في الحضور لـ ${affectedCount} موظف اليوم: ${topAffectedNames}.`,
          type: "HR_ATTENDANCE_ISSUE",
          data: {
            date: checkDateForDb.toISOString().split("T")[0],
            missingCount,
            affectedEmployees: report.summary.byEmployee,
          },
          whatsApp: {
            actionId: "ATTENDANCE_MISSING_PUNCHES",
            actionName: "تقرير البصمات المفقودة",
            details: `التاريخ: ${checkDateForDb.toISOString().split("T")[0]}\nعدد البصمات المفقودة: ${missingCount}\nعدد الموظفين المتأثرين: ${affectedCount}\nأبرز الموظفين: ${topAffectedNames}`,
            requiresApproval: false,
          },
        });
      }

      return {
        success: true,
        date: checkDateForDb.toISOString().split("T")[0],
        missingCount,
        affectedEmployeesCount: affectedCount,
        details: report.summary,
      };
    } catch (error) {
      console.error("❌ [Attendance] Error checking daily missing punches:", error);
      throw error;
    }
  }

  /**
   * 🛠️ تسوية بصمة مفقودة وإنشاء سجل حضور لها
   * @param {string} companyId
   * @param {string} attemptId
   * @param {object} resolution
   */
  async resolveMissingPunch(companyId, attemptId, { actorId, actorName, notes, checkInTime }) {
    try {
      if (!attemptId) {
        const error = new AttendanceError("معرّف المحاولة (attemptId) مطلوب");
        error.statusCode = 400;
        throw error;
      }

      const attempt = await this.prisma.hrAttendanceAttempt.findUnique({
        where: { id: attemptId },
      });

      if (!attempt || attempt.companyId !== companyId) {
        const error = new AttendanceError("محاولة البصمة غير موجودة أو غير تابعة للشركة");
        error.statusCode = 404;
        throw error;
      }

      let attendance = await this.prisma.attendance.findUnique({
        where: {
          userId_date: {
            userId: attempt.userId,
            date: attempt.attendanceDate,
          },
        },
      });

      const punchTime = checkInTime ? new Date(checkInTime) : attempt.attemptedAt;
      const resolverInfo = actorName || actorId || "الإدارة";

      const empRecord = await this.prisma.employee.findFirst({
        where: { companyId, userId: attempt.userId },
      });

      const isCheckOutAction = attempt.action === "CHECK_OUT";

      if (attendance) {
        if (isCheckOutAction) {
          const checkInDate = attendance.checkIn ? new Date(attendance.checkIn) : null;
          let workHours = attendance.workHours;
          if (checkInDate && punchTime.getTime() > checkInDate.getTime()) {
            workHours = Math.round(((punchTime.getTime() - checkInDate.getTime()) / 3600000) * 100) / 100;
          }
          attendance = await this.prisma.attendance.update({
            where: { id: attendance.id },
            data: {
              checkOut: punchTime,
              checkOutMethod: "resolved_missing_punch",
              workHours: workHours !== undefined ? workHours : undefined,
              status: "PRESENT",
              employeeRelId: empRecord?.id || undefined,
            },
          });
        } else {
          attendance = await this.prisma.attendance.update({
            where: { id: attendance.id },
            data: {
              checkIn: punchTime,
              checkInMethod: "resolved_missing_punch",
              status: "PRESENT",
              lateMinutes: 0,
              employeeRelId: empRecord?.id || undefined,
            },
          });
        }
      } else {
        const createData = isCheckOutAction
          ? {
              id: uuidv4(),
              companyId,
              userId: attempt.userId,
              employeeRelId: empRecord?.id || null,
              date: attempt.attendanceDate,
              checkOut: punchTime,
              checkOutMethod: "resolved_missing_punch",
              workMode: attempt.workMode || "OFFICE",
              status: "PRESENT",
            }
          : {
              id: uuidv4(),
              companyId,
              userId: attempt.userId,
              employeeRelId: empRecord?.id || null,
              date: attempt.attendanceDate,
              checkIn: punchTime,
              checkInMethod: "resolved_missing_punch",
              workMode: attempt.workMode || "OFFICE",
              status: "PRESENT",
              lateMinutes: 0,
            };

        attendance = await this.prisma.attendance.create({
          data: createData,
        });
      }

      const updatedReason = `${attempt.reason || ""} [تمت التسوية يدوياً بواسطة: ${resolverInfo}${notes ? ` - ملاحظات: ${notes}` : ""}]`.trim();
      await this.prisma.hrAttendanceAttempt.update({
        where: { id: attempt.id },
        data: {
          attendanceId: attendance.id,
          result: "SUCCESS",
          reason: updatedReason,
        },
      });

      return {
        success: true,
        message: "تمت تسوية البصمة وتسجيل الحضور بنجاح",
        attendance,
      };
    } catch (error) {
      console.error("❌ [Attendance] Error resolving missing punch:", error);
      throw error;
    }
  }

  _parseCompanySettings(settingsRaw) {
    if (!settingsRaw) return {};
    if (typeof settingsRaw === "object") return { ...settingsRaw };
    try {
      const parsed = JSON.parse(settingsRaw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  _formatPeriodKey(year, month) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (!Number.isInteger(y) || y < 2000 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) {
      const err = new Error("السنة أو الشهر غير صحيح");
      err.statusCode = 400;
      throw err;
    }
    return `${y}-${String(m).padStart(2, "0")}`;
  }

  async _getAttendanceClosingsMap(companyId) {
    if (!companyId || !this.prisma?.company?.findUnique) return {};
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const settings = this._parseCompanySettings(company?.settings);
    const map = settings.hrAttendanceClosings;
    return map && typeof map === "object" && !Array.isArray(map) ? map : {};
  }

  async assertMonthNotClosed(companyId, dateInput) {
    if (!companyId || !dateInput) return;
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return;
    const periodKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const closings = await this._getAttendanceClosingsMap(companyId);
    const entry = closings[periodKey];
    if (entry && entry.status === "CLOSED") {
      const err = new Error(
        `شهر ${periodKey} مُقفل في الحضور والغياب ولا يمكن تعديله إلا بعد إعادة فتح الشهر من شاشة الحضور`
      );
      err.statusCode = 400;
      err.code = "ATTENDANCE_MONTH_CLOSED";
      throw err;
    }
  }

  async getMonthlyClosingStatus(companyId, year, month) {
    const periodKey = this._formatPeriodKey(year, month);
    const closings = await this._getAttendanceClosingsMap(companyId);
    const current = closings[periodKey] || null;
    const recentClosings = Object.entries(closings)
      .filter(([, val]) => val && typeof val === "object")
      .map(([key, val]) => ({ periodKey: key, ...val }))
      .sort((a, b) => b.periodKey.localeCompare(a.periodKey))
      .slice(0, 12);
    return {
      periodKey,
      year: parseInt(year, 10),
      month: parseInt(month, 10),
      isClosed: Boolean(current && current.status === "CLOSED"),
      closing: current,
      recentClosings,
    };
  }

  async closeAttendanceMonth(companyId, { year, month, actorId = null, actorName = null, notes = null, autoCalculatePayroll = false }) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    const periodKey = this._formatPeriodKey(y, m);

    const report = await this.getMonthlyReport(companyId, y, m);
    const rows = Array.isArray(report?.employees) ? report.employees : [];
    const summary = rows.reduce(
      (acc, row) => {
        acc.totalEmployees += 1;
        acc.totalPresentDays += Number(row.presentDays || 0);
        acc.totalLateDays += Number(row.lateDays || 0);
        acc.totalAbsentDays += Number(row.absentDays || 0);
        acc.totalWorkHours += Number(row.totalWorkHours || 0);
        acc.totalOvertimeHours += Number(row.totalOvertimeHours || 0);
        return acc;
      },
      {
        totalEmployees: 0,
        totalPresentDays: 0,
        totalLateDays: 0,
        totalAbsentDays: 0,
        totalWorkHours: 0,
        totalOvertimeHours: 0,
      }
    );
    summary.totalWorkHours = Math.round(summary.totalWorkHours * 100) / 100;
    summary.totalOvertimeHours = Math.round(summary.totalOvertimeHours * 100) / 100;

    let payrollResult = null;
    if (autoCalculatePayroll) {
      const payrollService = require("./payrollService");
      payrollResult = await payrollService.autoCalculateAndDeductPayrolls(companyId, m, y, {});
    }

    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const settings = this._parseCompanySettings(company?.settings);
    const closings = settings.hrAttendanceClosings && typeof settings.hrAttendanceClosings === "object"
      ? { ...settings.hrAttendanceClosings }
      : {};

    const entry = {
      status: "CLOSED",
      periodKey,
      year: y,
      month: m,
      closedAt: new Date().toISOString(),
      closedBy: actorId,
      closedByName: actorName,
      notes: notes ? String(notes).trim() : null,
      summary,
      payrollCalculated: Boolean(autoCalculatePayroll),
      payrollProcessed: payrollResult ? Number(payrollResult.processed || 0) : null,
    };
    closings[periodKey] = entry;
    settings.hrAttendanceClosings = closings;

    await this.prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(settings) },
    });

    return { ...entry, payrollResult };
  }

  async reopenAttendanceMonth(companyId, { year, month, actorId = null, actorName = null, reason = null }) {
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    const periodKey = this._formatPeriodKey(y, m);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const settings = this._parseCompanySettings(company?.settings);
    const closings = settings.hrAttendanceClosings && typeof settings.hrAttendanceClosings === "object"
      ? { ...settings.hrAttendanceClosings }
      : {};

    const prev = closings[periodKey] || {};
    const entry = {
      ...prev,
      status: "OPEN",
      periodKey,
      year: y,
      month: m,
      reopenedAt: new Date().toISOString(),
      reopenedBy: actorId,
      reopenedByName: actorName,
      reopenReason: reason ? String(reason).trim() : null,
    };
    closings[periodKey] = entry;
    settings.hrAttendanceClosings = closings;

    await this.prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(settings) },
    });

    return entry;
  }
}

module.exports = new AttendanceService();
