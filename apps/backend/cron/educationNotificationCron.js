/**
 * Education notification scheduler.
 *
 * يتبع نفس سلوك المنصة المعتمد في باقي الأنشطة:
 * - الجدول الفعّال بيقرأ من `customerNotificationSchedule` (enabled / delayValue / delayUnit)
 *   يعني تشغيل/إطفاء وتأخير الإشعار من اللوحة له تأثير حقيقي.
 * - الإرسال عبر `educationNotificationService` فقط (قوالب Meta المعتمدة + Push-first + quiet hours من الخدمة المركزية).
 * - منع التكرار بالاعتماد على سجل الإرسال (rawEventType + رقم المستلم) داخل نافذة زمنية،
 *   والاعتماد على السجل مش على علامة في الصف عشان مفيش marker columns في موديلات التعليم.
 * - كل مهمة ليها isRunning guard زي باقي الـ crons (booking/dental/wholesale).
 */

const cron = require('node-cron');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const educationNotificationService = require('../services/educationNotificationService');

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SENT_STATES = ['SENT', 'DELIVERED', 'READ'];

// افتراضيات الكتالوج لو مفيش صف في الجدول (بالساعات)
const DEFAULT_DELAYS = {
  education_session_reminder: 24,
  education_demo_day_reminder_24h: 24,
  education_demo_day_reminder_2h: 2,
  education_demo_day_attended_feedback: 2,
  education_demo_day_no_show: 3,
  education_enrollment_expiring: 7 * 24,
};

// نافذة متابعة الديمو داي بعد انتهاء الفعالية
const DEMO_FOLLOWUP_WINDOW_MS = 7 * DAY_MS;
const DEMO_FEEDBACK_EVENT = 'education_demo_day_attended_feedback';
const DEMO_NO_SHOW_EVENT = 'education_demo_day_no_show';

// حد "الرصيد المنخفض" الافتراضي (ساعات)
const LOW_HOURS_THRESHOLD = 3;

let sessionRemindersRunning = false;
let balanceAlertsRunning = false;
let demoRemindersRunning = false;
let demoFollowUpsRunning = false;
let paymentRemindersRunning = false;
let absenceAlertsRunning = false;
let statementRemindersRunning = false;
let winbackRunning = false;
let groupAlertsRunning = false;

const toHours = (row, fallbackHours) => {
  if (!row) return fallbackHours;
  const value = Number(row.delayValue);
  if (!Number.isFinite(value)) return fallbackHours;
  return String(row.delayUnit || 'HOURS').toUpperCase() === 'DAYS' ? value * 24 : value;
};

const loadScheduleMap = async (prisma, companyId, eventTypes) => {
  try {
    const rows = await prisma.customerNotificationSchedule.findMany({
      where: { companyId, eventType: { in: eventTypes } },
    });
    return new Map(rows.map((r) => [r.eventType, r]));
  } catch (error) {
    console.warn('[EDU-CRON] schedule read failed:', error.message);
    return new Map();
  }
};

const { getPhoneVariants } = require('../utils/phoneNormalization');
const { formatPhoneNumber } = require('../utils/phoneFormat');

// سجل الإرسال بيخزّن الرقم بصيغة دولية (2012...) بينما صف الحاضر بيخزنه محلي
// (012...) — المقارنة الحرفية كانت بتخلي منع التكرار مايشتغلش، فالتذكير كان
// بيتكرر مع كل تشغيل للكرون خلال نافذة الإرسال.
const phoneLogVariants = (phone) => {
  const set = new Set();
  const raw = String(phone || '').trim();
  if (!raw) return [];
  for (const variant of [...getPhoneVariants(raw), raw]) {
    const digits = String(variant || '').replace(/\D/g, '');
    if (digits) set.add(digits);
    const formatted = formatPhoneNumber(variant);
    if (formatted) set.add(String(formatted).replace(/\D/g, ''));
  }
  return [...set].filter(Boolean);
};

const alreadyNotified = async (prisma, { companyId, eventType, phone, since, until = null }) => {
  if (!phone) return false;
  const variants = phoneLogVariants(phone);
  if (!variants.length) return false;
  try {
    const row = await prisma.whatsAppNotificationLog.findFirst({
      where: {
        companyId,
        rawEventType: eventType,
        recipientPhone: { in: variants },
        createdAt: until ? { gte: since, lte: until } : { gte: since },
        status: { in: SENT_STATES },
      },
      select: { id: true },
    });
    return Boolean(row);
  } catch {
    return false;
  }
};

// رقم ولي الأمر بصيغة موحّدة (آخر 10 أرقام) — عشان الأشقاء المسجلين بصيغ
// أرقام مختلفة (010.. / +2010.. / 2010..) يتجمعوا في رسالة واحدة.
const guardianPhoneKey = (value) => String(value || '').replace(/\D/g, '').slice(-10);

/** أسماء الفروع + القاعات لفعاليات الديمو داي (batch واحد لكل التشغيل). */
const loadDemoDayBranches = async (prisma, demoDays) => {
  const ids = [...new Set((demoDays || []).map((day) => day.branchId).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT id, name, classrooms FROM "branches" WHERE id = ANY($1::text[])`,
      ids
    );
    return new Map((rows || []).map((row) => [String(row.id), row]));
  } catch (_) {
    return new Map();
  }
};

/** يكمّل اسم الفرع/القاعة على الفعالية عشان {eventLocation} تتكتب صح في الرسالة. */
const enrichDemoDayWithBranch = (day, branchMap) => {
  const branch = day?.branchId ? branchMap.get(String(day.branchId)) : null;
  let classroomName = day?.room || null;
  try {
    const list = branch?.classrooms;
    const parsed = typeof list === 'string' ? JSON.parse(list) : list;
    if (Array.isArray(parsed) && day?.room) {
      const match = parsed.find((item) => item && (item.id === day.room || item.name === day.room));
      if (match?.name) classroomName = match.name;
    }
  } catch (_) {}
  return { ...day, branchName: branch?.name || null, classroomName };
};

/** يجمع حضور الفعالية حسب ولي الأمر ويدمج أسماء الأطفال في متغير studentName. */
const groupAttendeesByGuardian = (attendees, { includeStatus = false } = {}) => {
  const groups = new Map();
  for (const attendee of attendees || []) {
    const statusKey = includeStatus ? `::${String(attendee.attendanceStatus || '').toUpperCase()}` : '';
    const key = `${guardianPhoneKey(attendee.phone) || attendee.id}${statusKey}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(attendee);
  }
  return [...groups.values()].map((group) => {
    const primary = group[0];
    const names = [...new Set(group.map((a) => String(a.studentName || '').trim()).filter(Boolean))];
    const mergedName = names.length > 1
      ? (names.length > 4 ? `${names.slice(0, 4).join(' و ')} (+${names.length - 4})` : names.join(' و '))
      : (names[0] || primary.studentName);
    return { ...primary, studentName: mergedName, siblingCount: group.length };
  });
};

/** تذكير الحصص (ولي الأمر + المعلم) — كل 30 دقيقة. */
async function runSessionReminders(now = new Date()) {
  if (sessionRemindersRunning) return { skipped: true };
  sessionRemindersRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const sessions = await prisma.educationSession.findMany({
      where: {
        status: 'SCHEDULED',
        scheduledAt: { gte: new Date(now.getTime() + 1 * HOUR_MS), lte: new Date(now.getTime() + 30 * DAY_MS) },
      },
      select: {
        id: true,
        companyId: true,
        scheduledAt: true,
        student: { select: { customerId: true, customer: { select: { phone: true } } } },
      },
      take: 500,
    });

    const schedules = new Map();
    let sent = 0;

    for (const session of sessions) {
      if (!schedules.has(session.companyId)) {
        schedules.set(
          session.companyId,
          await loadScheduleMap(prisma, session.companyId, ['education_session_reminder', 'education_session_reminder_teacher'])
        );
      }
      const map = schedules.get(session.companyId);
      const parentRow = map.get('education_session_reminder');
      if (parentRow && parentRow.enabled === false) continue;

      const delayHours = toHours(parentRow, DEFAULT_DELAYS.education_session_reminder);
      const hoursToSession = (new Date(session.scheduledAt).getTime() - now.getTime()) / HOUR_MS;
      if (hoursToSession < delayHours - 1 || hoursToSession > delayHours + 1) continue;

      const phone = session.student?.customer?.phone || null;
      const since = new Date(new Date(session.scheduledAt).getTime() - (delayHours + 2) * HOUR_MS);
      if (await alreadyNotified(prisma, {
        companyId: session.companyId,
        eventType: 'education_session_reminder',
        phone,
        since,
        until: new Date(session.scheduledAt),
      })) continue;

      try {
        await educationNotificationService.notifySessionReminder(session.companyId, session.id);
        sent++;
      } catch (error) {
        console.warn(`[EDU-CRON] session reminder failed (${session.id}):`, error.message);
      }
    }

    return { sent };
  } finally {
    sessionRemindersRunning = false;
  }
}

/** تنبيهات الرصيد (منخفض / قرب الانتهاء) — يومياً 10:00. */
async function runBalanceAlerts(now = new Date()) {
  if (balanceAlertsRunning) return { skipped: true };
  balanceAlertsRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const enrollments = await prisma.educationEnrollment.findMany({
      where: { isActive: true, remainingHours: { gt: 0 } },
      select: {
        id: true,
        companyId: true,
        remainingHours: true,
        totalHours: true,
        expiresAt: true,
        student: { select: { customerId: true, customer: { select: { phone: true } } } },
      },
      take: 2000,
    });

    const schedules = new Map();
    let lowHoursSent = 0;
    let expiringSent = 0;

    for (const enrollment of enrollments) {
      if (!schedules.has(enrollment.companyId)) {
        schedules.set(
          enrollment.companyId,
          await loadScheduleMap(prisma, enrollment.companyId, [
            'education_enrollment_low_hours',
            'education_enrollment_expiring',
          ])
        );
      }
      const map = schedules.get(enrollment.companyId);
      const phone = enrollment.student?.customer?.phone || null;
      if (!phone) continue;

      // 1) رصيد منخفض
      const lowRow = map.get('education_enrollment_low_hours');
      const lowEnabled = !lowRow || lowRow.enabled !== false;
      if (lowEnabled && Number(enrollment.remainingHours) <= LOW_HOURS_THRESHOLD) {
        const lowNotified = await alreadyNotified(prisma, {
          companyId: enrollment.companyId,
          eventType: 'education_enrollment_low_hours',
          phone,
          since: new Date(now.getTime() - 3 * DAY_MS),
        });
        if (!lowNotified) {
          try {
            await educationNotificationService.notifyEnrollmentLowHours(enrollment.companyId, enrollment);
            lowHoursSent++;
          } catch (error) {
            console.warn(`[EDU-CRON] low hours failed (${enrollment.id}):`, error.message);
          }
        }
      }

      // 2) قرب انتهاء الباقة
      if (!enrollment.expiresAt) continue;
      const expRow = map.get('education_enrollment_expiring');
      if (expRow && expRow.enabled === false) continue;
      const windowMs = toHours(expRow, DEFAULT_DELAYS.education_enrollment_expiring) * HOUR_MS;
      const msToExpiry = new Date(enrollment.expiresAt).getTime() - now.getTime();
      if (msToExpiry < 0 || msToExpiry > windowMs) continue;

      const expiryNotified = await alreadyNotified(prisma, {
        companyId: enrollment.companyId,
        eventType: 'education_enrollment_expiring',
        phone,
        since: new Date(now.getTime() - 7 * DAY_MS),
      });
      if (!expiryNotified) {
        try {
          await educationNotificationService.notifyEnrollmentExpiring(enrollment.companyId, enrollment);
          expiringSent++;
        } catch (error) {
          console.warn(`[EDU-CRON] expiring failed (${enrollment.id}):`, error.message);
        }
      }
    }

    return { lowHoursSent, expiringSent };
  } finally {
    balanceAlertsRunning = false;
  }
}

/** تذكير الديمو داي (24 ساعة / ساعتين) — كل 15 دقيقة. */
async function runDemoDayReminders(now = new Date()) {
  if (demoRemindersRunning) return { skipped: true };
  demoRemindersRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const demoDays = await prisma.educationDemoDay.findMany({
      where: {
        status: 'SCHEDULED',
        scheduledAt: { gte: new Date(now.getTime() + 1 * HOUR_MS), lte: new Date(now.getTime() + 30 * HOUR_MS) },
      },
      // لازم كل بيانات الرسالة (العنوان/المكان/المدة) — كانت ناقصة فالتذكير
      // كان بيقول «ورشة العمل» و«مقر المركز الرئيسي» بدل بيانات الفعالية الحقيقية.
      select: {
        id: true,
        companyId: true,
        title: true,
        scheduledAt: true,
        durationMinutes: true,
        locationType: true,
        meetingLink: true,
        room: true,
        branchId: true,
      },
    });

    const branchMap = await loadDemoDayBranches(prisma, demoDays);
    const enrichedDays = demoDays.map((day) => enrichDemoDayWithBranch(day, branchMap));

    let sent = 0;
    for (const demoDay of enrichedDays) {
      const hoursToEvent = (new Date(demoDay.scheduledAt).getTime() - now.getTime()) / HOUR_MS;
      const schedules = await loadScheduleMap(prisma, demoDay.companyId, [
        'education_demo_day_reminder_24h',
        'education_demo_day_reminder_2h',
      ]);

      const candidates = [
        { type: '24h', eventType: 'education_demo_day_reminder_24h' },
        { type: '2h', eventType: 'education_demo_day_reminder_2h' },
      ];

      for (const candidate of candidates) {
        const row = schedules.get(candidate.eventType);
        if (row && row.enabled === false) continue;
        const delayHours = toHours(row, DEFAULT_DELAYS[candidate.eventType]);
        if (hoursToEvent < delayHours - 0.5 || hoursToEvent > delayHours + 1) continue;

        const attendees = await prisma.educationDemoAttendee.findMany({
          where: {
            demoDayId: demoDay.id,
            companyId: demoDay.companyId,
            attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
          },
          select: { id: true, phone: true, guardianName: true, studentName: true },
          take: 500,
        });

        // رسالة تذكير واحدة لكل ولي أمر (أسماء الأشقاء مدموجة) — مش رسالة لكل طفل.
        for (const attendee of groupAttendeesByGuardian(attendees)) {
          const recently = await alreadyNotified(prisma, {
            companyId: demoDay.companyId,
            eventType: candidate.eventType,
            phone: attendee.phone,
            since: new Date(now.getTime() - 20 * HOUR_MS),
          });
          if (recently) continue;
          try {
            await educationNotificationService.notifyDemoDayReminder({
              companyId: demoDay.companyId,
              demoDay,
              attendee,
              type: candidate.type,
            });
            sent++;
          } catch (error) {
            console.warn(`[EDU-CRON] demo ${candidate.type} failed (${attendee.id}):`, error.message);
          }
        }
      }
    }

    return { sent };
  } finally {
    demoRemindersRunning = false;
  }
}

/** متابعة الديمو داي بعد انتهاء الفعالية (حاضر → استبيان/خصم، غايب → إعادة جدولة) — كل 30 دقيقة. */
/** In-app reminder for the team, once per event: attendance was never recorded. */
async function askStaffForAttendance(prisma, demoDay) {
  try {
    const waiting = await prisma.educationDemoAttendee.count({
      where: {
        demoDayId: demoDay.id,
        companyId: demoDay.companyId,
        attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
      },
    });
    if (!waiting) return;
    const earlier = await prisma.notification.findMany({
      where: {
        companyId: demoDay.companyId,
        type: 'EDUCATION_DEMO_ATTENDANCE',
        createdAt: { gte: new Date(demoDay.scheduledAt) },
      },
      select: { data: true },
    });
    if (earlier.some((row) => JSON.stringify(row.data || '').includes(demoDay.id))) return;
    await require('../services/notificationService').createNotification({
      companyId: demoDay.companyId,
      type: 'EDUCATION_DEMO_ATTENDANCE',
      title: `سجّل حضور: ${demoDay.title}`,
      message: `الفعالية خلصت و${waiting} طفل لسه من غير حضور أو غياب.`,
      metadata: { demoDayId: demoDay.id, url: '/admin/education/demo-day' },
    });
  } catch (error) {
    console.warn(`[EDU-CRON] attendance reminder failed (${demoDay.id}):`, error.message);
  }
}

async function runDemoDayFollowUps(now = new Date()) {
  if (demoFollowUpsRunning) return { skipped: true };
  demoFollowUpsRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const demoDays = await prisma.educationDemoDay.findMany({
      where: {
        status: { in: ['SCHEDULED', 'COMPLETED'] },
        scheduledAt: {
          gte: new Date(now.getTime() - DEMO_FOLLOWUP_WINDOW_MS),
          lte: now,
        },
      },
      select: {
        id: true,
        companyId: true,
        title: true,
        status: true,
        scheduledAt: true,
        durationMinutes: true,
        locationType: true,
        meetingLink: true,
        room: true,
        branchId: true,
      },
      take: 200,
    });

    const branchMap = await loadDemoDayBranches(prisma, demoDays);

    let feedbackSent = 0;
    let noShowSent = 0;
    let markedNoShow = 0;

    for (const rawDay of demoDays) {
      const demoDay = enrichDemoDayWithBranch(rawDay, branchMap);
      const endMs = new Date(demoDay.scheduledAt).getTime()
        + (parseInt(demoDay.durationMinutes, 10) || 60) * 60000;
      if (!Number.isFinite(endMs) || endMs > now.getTime()) continue;

      if (String(demoDay.status || '').toUpperCase() === 'SCHEDULED') {
        await askStaffForAttendance(prisma, demoDay);
      }

      const schedules = await loadScheduleMap(prisma, demoDay.companyId, [DEMO_FEEDBACK_EVENT, DEMO_NO_SHOW_EVENT]);
      const feedbackRow = schedules.get(DEMO_FEEDBACK_EVENT);
      const noShowRow = schedules.get(DEMO_NO_SHOW_EVENT);
      const feedbackEnabled = !feedbackRow || feedbackRow.enabled !== false;
      const noShowEnabled = !noShowRow || noShowRow.enabled !== false;
      if (!feedbackEnabled && !noShowEnabled) continue;

      const feedbackDelay = toHours(feedbackRow, DEFAULT_DELAYS[DEMO_FEEDBACK_EVENT]);
      const noShowDelay = toHours(noShowRow, DEFAULT_DELAYS[DEMO_NO_SHOW_EVENT]);
      const hoursSinceEnd = (now.getTime() - endMs) / HOUR_MS;

      // لو الإدارة قفلت الفعالية (COMPLETED) والموعد عدّى → اللي لسه مسجل يعتبر غايب
      if (noShowEnabled && hoursSinceEnd >= noShowDelay && String(demoDay.status || '').toUpperCase() === 'COMPLETED') {
        try {
          const marked = await prisma.educationDemoAttendee.updateMany({
            where: {
              demoDayId: demoDay.id,
              companyId: demoDay.companyId,
              attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
            },
            data: { attendanceStatus: 'NO_SHOW', updatedAt: now },
          });
          const count = Number(marked?.count || 0);
          if (count > 0) {
            markedNoShow += count;
            require('../services/educationAuditService').logEducationEvent({
              companyId: demoDay.companyId,
              action: 'UPDATE_DEMO_ATTENDEE',
              entityType: 'DEMO_DAY',
              entityId: demoDay.id,
              entityName: demoDay.title,
              description: `تحديد ${count} مسجل كغائب تلقائياً بعد انتهاء الديمو داي`,
              details: { auto: true, attendanceStatus: 'NO_SHOW', count },
              actorType: 'SYSTEM',
            }).catch(() => {});
          }
        } catch (error) {
          console.warn(`[EDU-CRON] demo auto no-show failed (${demoDay.id}):`, error.message);
        }
      }

      const attendees = await prisma.educationDemoAttendee.findMany({
        where: {
          demoDayId: demoDay.id,
          companyId: demoDay.companyId,
          attendanceStatus: { in: ['ATTENDED', 'NO_SHOW'] },
        },
        select: {
          id: true,
          phone: true,
          guardianName: true,
          studentName: true,
          age: true,
          attendanceStatus: true,
        },
        take: 500,
      });

      for (const attendee of groupAttendeesByGuardian(attendees, { includeStatus: true })) {
        const isAttended = String(attendee.attendanceStatus || '').toUpperCase() === 'ATTENDED';
        const eventType = isAttended ? DEMO_FEEDBACK_EVENT : DEMO_NO_SHOW_EVENT;
        if (isAttended ? !feedbackEnabled : !noShowEnabled) continue;
        if (hoursSinceEnd < (isAttended ? feedbackDelay : noShowDelay)) continue;

        const alreadySent = await alreadyNotified(prisma, {
          companyId: demoDay.companyId,
          eventType,
          phone: attendee.phone,
          since: new Date(endMs - HOUR_MS),
        });
        if (alreadySent) continue;

        try {
          if (isAttended) {
            await educationNotificationService.notifyDemoDayFeedback({
              companyId: demoDay.companyId,
              demoDay,
              attendee,
            });
            feedbackSent++;
          } else {
            await educationNotificationService.notifyDemoDayNoShow({
              companyId: demoDay.companyId,
              demoDay,
              attendee,
            });
            noShowSent++;
          }
        } catch (error) {
          console.warn(`[EDU-CRON] demo follow-up ${eventType} failed (${attendee.id}):`, error.message);
        }
      }
    }

    return { feedbackSent, noShowSent, markedNoShow };
  } finally {
    demoFollowUpsRunning = false;
  }
}

/** تذكير الأقساط المتأخرة وتجديدات المجموعات — يومياً 11:00. */
async function runPaymentReminders(now = new Date()) {
  if (paymentRemindersRunning) return { skipped: true };
  paymentRemindersRunning = true;
  try {
    const prisma = getSharedPrismaClient();
    const schedules = new Map();
    let installmentsSent = 0;
    let renewalsSent = 0;

    const scheduleFor = async (companyId) => {
      if (!schedules.has(companyId)) {
        schedules.set(
          companyId,
          await loadScheduleMap(prisma, companyId, [
            'education_installment_due',
            'education_group_renewal_due',
          ])
        );
      }
      return schedules.get(companyId);
    };

    // 1) Unpaid installments that reached their due date
    const enrollments = await prisma.educationEnrollment.findMany({
      where: { isActive: true, paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] } },
      select: {
        id: true,
        companyId: true,
        installments: true,
        package: { select: { name: true } },
        student: {
          select: {
            firstName: true,
            lastName: true,
            customerId: true,
            customer: { select: { firstName: true, lastName: true, phone: true } },
          },
        },
      },
      take: 2000,
    });

    for (const enrollment of enrollments) {
      const phone = enrollment.student?.customer?.phone || null;
      if (!phone) continue;

      const map = await scheduleFor(enrollment.companyId);
      const scheduleRow = map.get('education_installment_due');
      if (scheduleRow && scheduleRow.enabled === false) continue;

      let installments = [];
      try {
        installments = Array.isArray(enrollment.installments)
          ? enrollment.installments
          : JSON.parse(enrollment.installments || '[]');
      } catch (_) {
        installments = [];
      }

      const overdue = installments
        .filter((inst) => {
          if (String(inst?.status || '').toUpperCase() === 'PAID') return false;
          const due = inst?.dueDate ? new Date(inst.dueDate) : null;
          return due && !Number.isNaN(due.getTime()) && due.getTime() <= now.getTime();
        })
        .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

      const due = overdue[0];
      if (!due) continue;

      const already = await alreadyNotified(prisma, {
        companyId: enrollment.companyId,
        eventType: 'education_installment_due',
        phone,
        since: new Date(now.getTime() - 3 * DAY_MS),
      });
      if (already) continue;

      const customer = enrollment.student?.customer;
      const daysLate = Math.max(0, Math.floor((now.getTime() - new Date(due.dueDate).getTime()) / DAY_MS));
      try {
        await educationNotificationService.notifyInstallmentDue({
          companyId: enrollment.companyId,
          customerId: enrollment.student?.customerId || null,
          parentName: `${customer?.firstName || ''} ${customer?.lastName || ''}`.trim() || 'وليّ الأمر',
          parentPhone: phone,
          studentName: `${enrollment.student?.firstName || ''} ${enrollment.student?.lastName || ''}`.trim(),
          packageName: enrollment.package?.name || '',
          amount: due.amount,
          dueDate: due.dueDate,
          daysLate,
        });
        installmentsSent += 1;
      } catch (error) {
        console.warn(`[EDU-CRON] installment reminder failed (${enrollment.id}):`, error.message);
      }
    }

    // 2) Group members whose renewal is due or unpaid
    let members = [];
    try {
      members = await prisma.$queryRawUnsafe(`
        SELECT m."id", m."companyId", m."studentId", m."amountPaid", m."paymentStatus", m."nextRenewalDate",
               g."name" AS "groupName", g."feeAmount",
               s."firstName", s."lastName",
               c."phone" AS "parentPhone", c."firstName" AS "parentFirstName", c."lastName" AS "parentLastName"
        FROM "education_group_members" m
        JOIN "education_groups" g ON g."id" = m."groupId" AND g."companyId" = m."companyId"
        JOIN "education_students" s ON s."id" = m."studentId" AND s."companyId" = m."companyId"
        LEFT JOIN "customers" c ON c."id" = s."customerId" AND c."companyId" = m."companyId"
        WHERE m."status" = 'ACTIVE'
          AND (
            m."paymentStatus" <> 'PAID'
            OR (m."nextRenewalDate" IS NOT NULL AND m."nextRenewalDate" <= $1)
          )
        LIMIT 2000
      `, now);
    } catch (error) {
      console.warn('[EDU-CRON] payment reminders group query failed:', error.message);
    }

    for (const member of members || []) {
      const phone = member.parentPhone || null;
      if (!phone) continue;

      const map = await scheduleFor(member.companyId);
      const scheduleRow = map.get('education_group_renewal_due');
      if (scheduleRow && scheduleRow.enabled === false) continue;

      const already = await alreadyNotified(prisma, {
        companyId: member.companyId,
        eventType: 'education_group_renewal_due',
        phone,
        since: new Date(now.getTime() - 3 * DAY_MS),
      });
      if (already) continue;

      const fee = Number(member.feeAmount) || 0;
      const paid = Number(member.amountPaid) || 0;
      const isPaid = String(member.paymentStatus || '').toUpperCase() === 'PAID';
      const amount = isPaid ? fee : Math.max(0, fee - paid);
      const daysLate = member.nextRenewalDate
        ? Math.max(0, Math.floor((now.getTime() - new Date(member.nextRenewalDate).getTime()) / DAY_MS))
        : 0;

      try {
        await educationNotificationService.notifyGroupRenewalDue({
          companyId: member.companyId,
          parentName: `${member.parentFirstName || ''} ${member.parentLastName || ''}`.trim() || 'وليّ الأمر',
          parentPhone: phone,
          studentName: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
          groupName: member.groupName || '',
          amount,
          daysLate,
        });
        renewalsSent += 1;
      } catch (error) {
        console.warn(`[EDU-CRON] group renewal reminder failed (${member.id}):`, error.message);
      }
    }

    return { installmentsSent, renewalsSent };
  } finally {
    paymentRemindersRunning = false;
  }
}

function startEducationNotificationScheduler() {
  console.log('[EDU-CRON] Registering education notification scheduler...');
  cron.schedule('*/30 * * * *', () => {
    runSessionReminders().catch((error) => console.error('[EDU-CRON] session reminders job failed:', error.message));
  });
  cron.schedule('0 10 * * *', () => {
    runBalanceAlerts().catch((error) => console.error('[EDU-CRON] balance alerts job failed:', error.message));
  });
  cron.schedule('0 11 * * *', () => {
    runPaymentReminders().catch((error) => console.error('[EDU-CRON] payment reminders job failed:', error.message));
  });
  cron.schedule('*/15 * * * *', () => {
    runDemoDayReminders().catch((error) => console.error('[EDU-CRON] demo reminders job failed:', error.message));
  });
  cron.schedule('*/30 * * * *', () => {
    runDemoDayFollowUps().catch((error) => console.error('[EDU-CRON] demo follow-ups job failed:', error.message));
  });
  cron.schedule('0 12 * * *', () => {
    runAbsenceAlerts().catch((error) => console.error('[EDU-CRON] absence alerts job failed:', error.message));
  });
  cron.schedule('0 13 * * *', () => {
    runStatementReminders().catch((error) => console.error('[EDU-CRON] statement reminders job failed:', error.message));
  });
  cron.schedule('0 9 * * *', () => {
    runWinbackSync().catch((error) => console.error('[EDU-CRON] winback sync job failed:', error.message));
  });
  cron.schedule('0 8 * * 1', () => {
    runGroupAlerts().catch((error) => console.error('[EDU-CRON] group alerts job failed:', error.message));
  });
  console.log('[EDU-CRON] Education notification scheduler registered (session */30, balance daily 10:00, payments daily 11:00, demo */15 + follow-ups */30, absences daily 12:00, statements daily 13:00, winback daily 09:00, group alerts Mon 08:00).');
}

async function runGroupAlerts() {
  if (groupAlertsRunning) return null;
  groupAlertsRunning = true;
  try {
    const service = require('../services/educationGroupAlertsService');
    const summary = await service.runWeeklyGroupAlerts(getSharedPrismaClient(), { months: 3 });
    if (summary.created > 0) {
      console.log(`[EDU-CRON] group alerts created: ${summary.created} (${summary.weekKey})`);
    }
    return summary;
  } finally {
    groupAlertsRunning = false;
  }
}

async function runWinbackSync() {
  if (winbackRunning) return null;
  winbackRunning = true;
  try {
    const service = require('../services/educationWinbackService');
    const summary = await service.runWinbackSync(getSharedPrismaClient(), { months: 3 });
    if (summary.created > 0) {
      console.log(`[EDU-CRON] winback actions created: ${summary.created} (detected ${summary.detected})`);
    }
    return summary;
  } finally {
    winbackRunning = false;
  }
}

async function runStatementReminders() {
  if (statementRemindersRunning) return null;
  statementRemindersRunning = true;
  try {
    const service = require('../services/educationStatementReminderService');
    const summary = await service.runStatementReminders(getSharedPrismaClient(), { months: 12 });
    if (summary.sent > 0) {
      console.log(`[EDU-CRON] statement reminders sent: ${summary.sent} (detected ${summary.detected})`);
    }
    return summary;
  } finally {
    statementRemindersRunning = false;
  }
}

async function runAbsenceAlerts() {
  if (absenceAlertsRunning) return null;
  absenceAlertsRunning = true;
  try {
    const absenceService = require('../services/educationAbsenceService');
    const summary = await absenceService.runAbsenceSweep(getSharedPrismaClient(), {
      threshold: 3,
      windowDays: 45,
    });
    if (summary.sent > 0) {
      console.log(`[EDU-CRON] absence alerts sent: ${summary.sent} (detected ${summary.detected})`);
    }
    return summary;
  } finally {
    absenceAlertsRunning = false;
  }
}

module.exports = {
  startEducationNotificationScheduler,
  runSessionReminders,
  runBalanceAlerts,
  runPaymentReminders,
  runDemoDayReminders,
  runDemoDayFollowUps,
  runAbsenceAlerts,
  runStatementReminders,
  runWinbackSync,
  runGroupAlerts,
  LOW_HOURS_THRESHOLD,
};
