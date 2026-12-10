'use strict';
/**
 * 🎓 أزرار قوالب الديمو داي (تعليم) — تأكيد الحضور / طلب موعد بديل.
 *
 * معزول تمامًا عن مسار أزرار الأوردرات:
 *  - لا يعمل إلا لو الزر مالوش معنى غير confirm/reschedule.
 *  - الأولوية الأولى: الرسالة الأصلية (contextMessageId) تكون قالب ديمو داي → تنفيذ فوري.
 *  - كـ fallback (بعد ما مسار الأوردر/السلة يفشل) بيتعرف من رقم المرسل على حجز ديمو داي
 *    قادم/مسجّل، مش من كلمات الأوردرات.
 *  - أي خطأ في الإعداد أو الاستعلام = { handled: false } ومفيش أي تأثير على أي مسار تاني.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');

const DEMO_EVENT_PREFIX = 'education_demo_day';
const CONFIRM_PAYLOADS = new Set(['confirm', 'تأكيد الحضور', 'تاكيد الحضور']);
const RESCHEDULE_PAYLOADS = new Set(['reschedule', 'طلب موعد بديل', 'موعد بديل']);
const MAX_ATTENDEES = 10;
const LOOKBACK_DAYS = 7;

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

const normalizePayload = (payload, text) => {
  const rawId = String(payload || '').trim();
  const rawText = String(text || '').trim();
  const candidates = [rawId, rawText].map((v) => v.toLowerCase());
  if (candidates.some((v) => CONFIRM_PAYLOADS.has(v))) return 'confirm';
  if (candidates.some((v) => RESCHEDULE_PAYLOADS.has(v))) return 'reschedule';
  return null;
};

const buildPhoneCandidates = (remoteJid) => {
  const raw = digitsOnly(String(remoteJid || '').split('@')[0]);
  if (!raw) return [];
  const out = new Set([raw]);
  if (raw.startsWith('20') && raw.length >= 12) {
    out.add(`0${raw.slice(2)}`);
    out.add(raw.slice(2));
    out.add(`+${raw}`);
  }
  if (raw.startsWith('0') && raw.length === 11) {
    out.add(`2${raw}`);
    out.add(`+2${raw}`);
    out.add(`+${raw}`);
  }
  if (!raw.startsWith('+')) out.add(`+${raw}`);
  return [...out].filter(Boolean);
};

const formatEventDate = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString('ar-EG', {
      timeZone: 'Africa/Cairo',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  } catch (_) {
    return date.toISOString().slice(0, 10);
  }
};

const formatEventTime = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return date.toISOString().slice(11, 16);
  }
};

const describeLocation = (demoDay) => {
  if (!demoDay) return '';
  if (String(demoDay.locationType || '').toUpperCase() === 'ONLINE') {
    return demoDay.meetingLink || 'أونلاين';
  }
  return demoDay.room ? `فرع المركز — ${demoDay.room}` : 'مقر المركز';
};

const findEducationContextLog = async (prisma, { companyId, contextMessageId, phones, allowPhoneFallback = true }) => {
  const model = prisma?.whatsAppNotificationLog;
  if (!model || typeof model.findFirst !== 'function') return null;

  if (contextMessageId) {
    const byContext = await model.findFirst({
      where: { companyId, whatsappMessageId: contextMessageId },
      orderBy: { createdAt: 'desc' },
      select: { rawEventType: true, eventType: true, recipientPhone: true },
    }).catch(() => null);
    if (byContext) {
      const eventType = String(byContext.rawEventType || byContext.eventType || '');
      return { ...byContext, isEducationDemoDay: eventType.startsWith(DEMO_EVENT_PREFIX) };
    }
  }

  if (!allowPhoneFallback) return null;

  // fallback: آخر إشعار تعليمي اتبعت لنفس الرقم خلال آخر أسبوع (لو الرسالة الأصلية مش متاحة)
  if (!phones?.length) return null;
  const since = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const recent = await model.findFirst({
    where: {
      companyId,
      recipientPhone: { in: phones },
      rawEventType: { startsWith: DEMO_EVENT_PREFIX },
      createdAt: { gte: since },
    },
    orderBy: { createdAt: 'desc' },
    select: { rawEventType: true, eventType: true, recipientPhone: true },
  }).catch(() => null);
  if (!recent) return null;
  return { ...recent, isEducationDemoDay: true };
};

const loadOpenAttendees = async (prisma, { companyId, phones }) => {
  const model = prisma?.educationDemoAttendee;
  if (!model || typeof model.findMany !== 'function' || !phones?.length) return [];
  const rows = await model.findMany({
    where: {
      companyId,
      phone: { in: phones },
      attendanceStatus: { in: ['REGISTERED', 'CONFIRMED'] },
    },
    select: {
      id: true,
      demoDayId: true,
      studentName: true,
      guardianName: true,
      phone: true,
      attendanceStatus: true,
      notes: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  }).catch(() => []);
  return Array.isArray(rows) ? rows : [];
};

const loadDemoDays = async (prisma, { companyId, ids }) => {
  const model = prisma?.educationDemoDay;
  if (!model || typeof model.findMany !== 'function' || !ids?.length) return new Map();
  const rows = await model.findMany({
    where: { companyId, id: { in: ids } },
    select: {
      id: true,
      title: true,
      scheduledAt: true,
      durationMinutes: true,
      locationType: true,
      meetingLink: true,
      room: true,
      status: true,
    },
  }).catch(() => []);
  return new Map((rows || []).map((row) => [row.id, row]));
};

/**
 * يختار الفعالية المقصودة: الأقرب قادمة، وإلا آخر واحدة مسجّل فيها.
 */
const pickTargetEvent = (attendees, demoDaysById, now = Date.now()) => {
  const byEvent = new Map();
  for (const attendee of attendees) {
    const day = demoDaysById.get(attendee.demoDayId);
    if (!day) continue;
    if (!byEvent.has(day.id)) byEvent.set(day.id, { day, attendees: [] });
    byEvent.get(day.id).attendees.push(attendee);
  }
  const groups = [...byEvent.values()];
  if (!groups.length) return null;

  const startOf = (group) => new Date(group.day.scheduledAt).getTime();
  const upcoming = groups
    .filter((group) => Number.isFinite(startOf(group)) && startOf(group) >= now - 2 * 60 * 60 * 1000)
    .sort((a, b) => startOf(a) - startOf(b));
  if (upcoming.length) return upcoming[0];

  return groups.sort((a, b) => startOf(b) - startOf(a))[0] || null;
};

const buildConfirmReply = ({ demoDay, students, changed }) => {
  const names = students.slice(0, 4).join(' و');
  const date = formatEventDate(demoDay.scheduledAt);
  const time = formatEventTime(demoDay.scheduledAt);
  const location = describeLocation(demoDay);
  const total = students.length;
  const suffix = total > 4 ? ` (+${total - 4})` : '';
  return [
    `تم تأكيد الحضور ✅ ${names}${suffix}`,
    `${demoDay.title || 'ديمو داي'}`,
    `📅 ${date} — ⏰ ${time}`,
    `📍 ${location}`,
    changed ? 'تشرفونا في الموعد 🌟' : 'الحجز مؤكد بالفعل، مستنيينكم 🌟',
  ].filter(Boolean).join('\n');
};

const buildRescheduleReply = ({ demoDay, upcomingDays }) => {
  const lines = [`وصلنا طلب حجز موعد بديل لـ ${demoDay?.title || 'الديمو داي'} ✅`];
  const options = (upcomingDays || []).slice(0, 3);
  if (options.length) {
    lines.push('أقرب المواعيد المتاحة:');
    for (const day of options) {
      const sitting = [formatEventDate(day.scheduledAt), formatEventTime(day.scheduledAt)]
        .filter(Boolean)
        .join(' — ');
      lines.push(`• ${sitting}${day.room ? ` — ${day.room}` : ''}`);
    }
    lines.push('رد بأقرب موعد يناسبك وفريقنا يثبّته لك.');
  } else {
    lines.push('فريق المركز هيتواصل معاك لتحديد الموعد المناسب.');
  }
  return lines.join('\n');
};

const sendReply = async (sessionId, remoteJid, text) => {
  if (!sessionId || !remoteJid || !text) return false;
  try {
    const WhatsAppMessageHandler = require('./whatsapp/WhatsAppMessageHandler');
    await WhatsAppMessageHandler.sendText(sessionId, remoteJid, text);
    return true;
  } catch (error) {
    console.warn('[DemoDayButtons] reply failed:', error.message);
    return false;
  }
};

const auditDemoDayButton = ({ companyId, action, demoDayId, description, details }) => {
  try {
    const { logEducationEvent } = require('./educationAuditService');
    Promise.resolve(logEducationEvent({
      companyId,
      action,
      entityType: 'DEMO_DAY',
      entityId: demoDayId,
      description,
      details,
      actorType: 'SYSTEM',
    })).catch(() => {});
  } catch (_) {}
};

/**
 * @returns {Promise<{handled: boolean, action?: 'confirm'|'reschedule'}>}
 */
async function handleDemoDayButton({
  companyId,
  sessionId,
  remoteJid,
  payload,
  text,
  contextMessageId = null,
  requireEducationContext = true,
  requireContextMatch = false,
} = {}) {
  try {
    if (!companyId || !remoteJid) return { handled: false };
    const action = normalizePayload(payload, text);
    if (!action) return { handled: false };

    const prisma = getSharedPrismaClient();
    const phones = buildPhoneCandidates(remoteJid);
    if (!phones.length) return { handled: false };

    const contextLog = await findEducationContextLog(prisma, {
      companyId,
      contextMessageId,
      phones,
      allowPhoneFallback: !requireContextMatch,
    });
    if (requireEducationContext && !contextLog?.isEducationDemoDay) return { handled: false };

    const attendees = await loadOpenAttendees(prisma, { companyId, phones });
    if (!attendees.length) return { handled: false };

    const demoDaysById = await loadDemoDays(prisma, {
      companyId,
      ids: [...new Set(attendees.map((row) => row.demoDayId).filter(Boolean))],
    });
    const target = pickTargetEvent(attendees, demoDaysById);
    if (!target?.day) return { handled: false };

    const { day, attendees: eventAttendees } = target;
    const scoped = eventAttendees.slice(0, MAX_ATTENDEES);
    const ids = scoped.map((row) => row.id);

    if (action === 'confirm') {
      const pending = scoped.filter((row) => String(row.attendanceStatus || '').toUpperCase() !== 'CONFIRMED');
      let changed = 0;
      if (pending.length && typeof prisma.educationDemoAttendee?.updateMany === 'function') {
        const result = await prisma.educationDemoAttendee.updateMany({
          where: { companyId, id: { in: pending.map((row) => row.id) } },
          data: { attendanceStatus: 'CONFIRMED' },
        }).catch(() => null);
        changed = Number(result?.count || 0);
      }
      const students = scoped.map((row) => row.studentName).filter(Boolean);
      await sendReply(sessionId, remoteJid, buildConfirmReply({ demoDay: day, students, changed }));
      auditDemoDayButton({
        companyId,
        action: 'UPDATE_DEMO_ATTENDEE',
        demoDayId: day.id,
        description: `تأكيد حضور من واتساب (${changed ? `${changed} حاضر` : 'مؤكد مسبقًا'}) — ${day.title || day.id}`,
        details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids, changed },
      });
      return { handled: true, action, demoDayId: day.id, changed };
    }

    // reschedule
    const marker = `[طلب إعادة جدولة من واتساب] ${new Date().toISOString()}`;
    if (typeof prisma.educationDemoAttendee?.update === 'function') {
      for (const row of scoped) {
        const nextNotes = row.notes ? `${row.notes}\n${marker}` : marker;
        await prisma.educationDemoAttendee.update({
          where: { id: row.id },
          data: { notes: nextNotes },
        }).catch(() => null);
      }
    }

    let upcomingDays = [];
    const dayModel = prisma?.educationDemoDay;
    if (dayModel && typeof dayModel.findMany === 'function') {
      upcomingDays = await dayModel.findMany({
        where: {
          companyId,
          status: 'SCHEDULED',
          scheduledAt: { gte: new Date() },
          id: { not: day.id },
        },
        select: { id: true, title: true, scheduledAt: true, room: true, locationType: true },
        orderBy: { scheduledAt: 'asc' },
        take: 3,
      }).catch(() => []);
    }

    await sendReply(sessionId, remoteJid, buildRescheduleReply({ demoDay: day, upcomingDays }));
    auditDemoDayButton({
      companyId,
      action: 'UPDATE_DEMO_ATTENDEE',
      demoDayId: day.id,
      description: `طلب إعادة جدولة من واتساب — ${day.title || day.id}`,
      details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids, offeredDays: (upcomingDays || []).map((d) => d.id) },
    });
    return { handled: true, action, demoDayId: day.id };
  } catch (error) {
    console.warn('[DemoDayButtons] handler failed:', error.message);
    return { handled: false };
  }
}

module.exports = {
  handleDemoDayButton,
  // exported for tests
  normalizePayload,
  buildPhoneCandidates,
  pickTargetEvent,
  buildConfirmReply,
  buildRescheduleReply,
};
