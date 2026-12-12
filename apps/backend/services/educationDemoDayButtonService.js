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
const MAX_ATTENDEES = 10;
const LOOKBACK_DAYS = 7;

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

// تطبيع نص الزر/الـ payload: شيل الإيموجي، وحّد الحروف العربية، واضغط المسافات.
// قوالب ميتا بترجع نص الزر كما هو (بالعربي والإيموجي) — والمقارنة الحرفية
// كانت بتفشل مع أي اختلاف بسيط.
const stripForMatch = (value) => String(value || '')
  .toLowerCase()
  .replace(/[\uFE0F\u200D]/g, '')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const ACTION_KEYWORDS = {
  confirm: ['confirm', 'تاكيد الحضور', 'تاكيد حضور', 'هحضر', 'هيحضر', 'حاضر'],
  reschedule: [
    'reschedule', 'طلب موعد بديل', 'موعد بديل', 'محتاج موعد بديل', 'محتاج موعد تاني',
    'تعديل الحجز', 'محتاج موعد', 'احجز موعد بديل', 'احجز موعد', 'موعد تاني',
    'شوف المواعيد', 'اعرض المواعيد',
  ],
  cancel: ['cancel', 'مش هحضر', 'مش هقدر', 'هعتذر', 'اعتذار', 'الغاء الحضور', 'الغاء الحجز'],
  late: ['late', 'هتاخر', 'هتأخر', 'متاخر', 'متأخر'],
  interested: ['interested', 'عايز احجز', 'مهتم', 'احجز الكورس', 'عايز اعرف', 'عايز اتعرف'],
  contact: ['contact', 'كلمني', 'كلمنى', 'اتصل بي', 'اتصلوا بي', 'عايز حد يكلمني'],
  ack: ['ack', 'تمام', 'اوك', 'ماشي'],
};

const normalizePayload = (payload, text) => {
  const candidates = [payload, text].map(stripForMatch).filter(Boolean);
  for (const [action, keywords] of Object.entries(ACTION_KEYWORDS)) {
    const normalizedKeywords = keywords.map(stripForMatch);
    if (candidates.some((candidate) => normalizedKeywords.includes(candidate))) return action;
  }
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

const OPEN_ATTENDANCE_STATUSES = ['REGISTERED', 'CONFIRMED'];

const loadOpenAttendees = async (prisma, { companyId, phones, includeCancelled = false }) => {
  const model = prisma?.educationDemoAttendee;
  if (!model || typeof model.findMany !== 'function' || !phones?.length) return [];
  // الملغي بيظهر تاني في مسار إعادة الجدولة/التأكيد خلال آخر أسبوع بس، عشان
  // زر «موعد بديل» اللي اتبعت في رسالة الاعتذار يفضل شغال من غير ما نحيي
  // حجوزات قديمة اتلغت من شهور.
  const cancelledSince = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const where = includeCancelled
    ? {
        companyId,
        phone: { in: phones },
        OR: [
          { attendanceStatus: { in: OPEN_ATTENDANCE_STATUSES } },
          { attendanceStatus: 'CANCELLED', updatedAt: { gte: cancelledSince } },
        ],
      }
    : {
        companyId,
        phone: { in: phones },
        attendanceStatus: { in: OPEN_ATTENDANCE_STATUSES },
      };
  const rows = await model.findMany({
    where,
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

const buildConfirmReply = ({ demoDay, students, changed, header = null }) => {
  const names = (students || []).slice(0, 4).join(' و ');
  const date = formatEventDate(demoDay.scheduledAt);
  const time = formatEventTime(demoDay.scheduledAt);
  const location = describeLocation(demoDay);
  const total = (students || []).length;
  const suffix = total > 4 ? ` (+${total - 4})` : '';
  const namePart = names ? ` ${names}${suffix}` : '';
  return [
    header ? `${header} —${namePart || ' تم'}` : `تم تأكيد الحضور ✅${namePart || ' '}`.trim(),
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

const sendReply = async (sessionId, remoteJid, text, buttons = null) => {
  if (!sessionId || !remoteJid || !text) return false;
  try {
    const WhatsAppMessageHandler = require('./whatsapp/WhatsAppMessageHandler');
    if (Array.isArray(buttons) && buttons.length > 0 && typeof WhatsAppMessageHandler.sendButtons === 'function') {
      await WhatsAppMessageHandler.sendButtons(sessionId, remoteJid, text, buttons);
      return true;
    }
    await WhatsAppMessageHandler.sendText(sessionId, remoteJid, text);
    return true;
  } catch (error) {
    console.warn('[DemoDayButtons] reply failed:', error.message);
    return false;
  }
};

const appendNoteMarker = async (prisma, rows, marker) => {
  if (typeof prisma.educationDemoAttendee?.update !== 'function') return;
  for (const row of rows) {
    const nextNotes = row.notes ? `${row.notes}\n${marker}` : marker;
    await prisma.educationDemoAttendee.update({
      where: { id: row.id },
      data: { notes: nextNotes },
    }).catch(() => null);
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

const formatSlotLabel = (day) => {
  const date = formatEventDate(day?.scheduledAt);
  const time = formatEventTime(day?.scheduledAt);
  return [date, time].filter(Boolean).join(' — ').slice(0, 20) || 'موعد بديل';
};

/**
 * @returns {Promise<{handled: boolean, action?: string}>}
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

    // اختيار موعد بديل من زرار الحجز (slot_<demoDayId>) — مسار خاص قبل الـ keywords
    const slotMatch = String(payload || '').trim().match(/^slot_([A-Za-z0-9_]+)$/);
    const action = slotMatch ? 'slot' : normalizePayload(payload, text);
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

    const attendees = await loadOpenAttendees(prisma, {
      companyId,
      phones,
      // التأكيد ممكن يرجّع ملغي قرر يحضر تاني، وإعادة الجدولة لازم تشتغل
      // من زر «موعد بديل» اللي اتبعت مع رسالة الاعتذار نفسها.
      includeCancelled: action === 'confirm' || action === 'reschedule' || action === 'slot',
    });
    if (!attendees.length) return { handled: false };

    // ── اختيار الموعد البديل: نقل الحجز لفعالية تانية + تأكيد فوري ─────────────
    if (action === 'slot') {
      const nextDay = await prisma.educationDemoDay.findFirst({
        where: { id: slotMatch[1], companyId, status: 'SCHEDULED' },
        select: { id: true, title: true, scheduledAt: true, durationMinutes: true, locationType: true, meetingLink: true, room: true },
      });
      if (!nextDay || new Date(nextDay.scheduledAt).getTime() < Date.now()) return { handled: false };

      const scoped = attendees.slice(0, MAX_ATTENDEES);
      if (typeof prisma.educationDemoAttendee?.updateMany === 'function') {
        await prisma.educationDemoAttendee.updateMany({
          where: { companyId, id: { in: scoped.map((row) => row.id) } },
          data: { demoDayId: nextDay.id, attendanceStatus: 'REGISTERED' },
        }).catch(() => null);
      }
      const students = scoped.map((row) => row.studentName).filter(Boolean);
      await sendReply(sessionId, remoteJid, buildConfirmReply({
        demoDay: nextDay,
        students,
        changed: true,
        header: 'تم تحويل حجزكم للموعد الجديد ✅',
      }));
      auditDemoDayButton({
        companyId,
        action: 'MOVE_DEMO_ATTENDEE',
        demoDayId: nextDay.id,
        description: `تحويل موعد من واتساب — ${nextDay.title || nextDay.id}`,
        details: { source: 'WHATSAPP_BUTTON', attendeeIds: scoped.map((r) => r.id) },
      });
      return { handled: true, action: 'slot', demoDayId: nextDay.id };
    }

    const demoDaysById = await loadDemoDays(prisma, {
      companyId,
      ids: [...new Set(attendees.map((row) => row.demoDayId).filter(Boolean))],
    });
    const target = pickTargetEvent(attendees, demoDaysById);
    if (!target?.day) return { handled: false };

    const { day, attendees: eventAttendees } = target;
    const scoped = eventAttendees.slice(0, MAX_ATTENDEES);
    const ids = scoped.map((row) => row.id);
    const students = scoped.map((row) => row.studentName).filter(Boolean);
    const studentsLabel = students.length > 1 ? students.slice(0, 4).join(' و ') : (students[0] || '');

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

    // ── اعتذار / تأخير / اهتمام بالتسجيل / طلب اتصال / إقرار ──────────────────
    if (action === 'cancel') {
      // الاعتذار مش مجرد Note: الحالة لازم تتحول CANCELLED عشان المقعد يتحرر،
      // التذكيرات تتوقف، والكرون ميحوّلوش NO_SHOW ويبعتله رسالة غياب بعد كده.
      let cancelled = 0;
      if (typeof prisma.educationDemoAttendee?.updateMany === 'function') {
        const result = await prisma.educationDemoAttendee.updateMany({
          where: {
            companyId,
            id: { in: ids },
            attendanceStatus: { in: OPEN_ATTENDANCE_STATUSES },
          },
          data: { attendanceStatus: 'CANCELLED', updatedAt: new Date() },
        }).catch(() => null);
        cancelled = Number(result?.count || 0);
      }
      await appendNoteMarker(prisma, scoped, `[اعتذار عن الحضور من واتساب] ${new Date().toISOString()}`);
      await sendReply(sessionId, remoteJid, [
        `تم إلغاء حضور ${studentsLabel || 'الحجز'} وتسجيل اعتذاركم 🤍`,
        `${day.title || 'الديمو داي'} — ${formatEventDate(day.scheduledAt)}`,
        'المقعد اتحرر خلاص. لو تحبوا نجدول لكم موعد تاني، اضغط «موعد بديل».',
      ].join('\n'), [
        { id: 'reschedule', text: '🔄 موعد بديل' },
      ]);
      auditDemoDayButton({
        companyId, action: 'UPDATE_DEMO_ATTENDEE', demoDayId: day.id,
        description: `اعتذار عن الحضور من واتساب (${cancelled} ملغي) — ${day.title || day.id}`,
        details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids, status: 'CANCELLED', changed: cancelled },
      });
      return { handled: true, action, demoDayId: day.id, changed: cancelled };
    }

    if (action === 'late') {
      await appendNoteMarker(prisma, scoped, `[العميل هيتأخر من واتساب] ${new Date().toISOString()}`);
      await sendReply(sessionId, remoteJid, [
        'تمام، علمنا إنكم هتتأخروا شوية ⏰',
        `${day.title || 'الديمو داي'} — ${describeLocation(day)}`,
        'فريقنا مستنيكم.',
      ].join('\n'));
      auditDemoDayButton({
        companyId, action: 'UPDATE_DEMO_ATTENDEE', demoDayId: day.id,
        description: `إبلاغ بتأخير من واتساب — ${day.title || day.id}`,
        details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids },
      });
      return { handled: true, action, demoDayId: day.id };
    }

    if (action === 'interested' || action === 'contact') {
      await appendNoteMarker(prisma, scoped, action === 'interested'
        ? `[مهتم بالتسجيل بعد الديمو داي من واتساب] ${new Date().toISOString()}`
        : `[طلب اتصال من واتساب] ${new Date().toISOString()}`);
      await sendReply(sessionId, remoteJid, action === 'interested'
        ? `يسعدنا! 🌟 سجلنا اهتمامكم بالتسجيل في ${day.title || 'الكورس'}، وفريق المبيعات هيتواصل معاكم خلال وقت قصير.`
        : 'تمام ✅ فريقنا هيتواصل معاكم على نفس الرقم في أقرب وقت.');
      auditDemoDayButton({
        companyId, action: 'UPDATE_DEMO_ATTENDEE', demoDayId: day.id,
        description: action === 'interested' ? 'اهتمام بالتسجيل من واتساب' : 'طلب اتصال من واتساب',
        details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids },
      });
      return { handled: true, action, demoDayId: day.id };
    }

    if (action === 'ack') {
      await sendReply(sessionId, remoteJid, `تمام ✅ شكراً لتأكيدكم — ${day.title || 'الديمو داي'} في ${describeLocation(day)}.`);
      return { handled: true, action, demoDayId: day.id };
    }

    // ── reschedule: نسجّل الطلب ونعرض المواعيد البديلة كأزرار قابلة للضغط ────
    await appendNoteMarker(prisma, scoped, `[طلب إعادة جدولة من واتساب] ${new Date().toISOString()}`);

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

    const slotButtons = (upcomingDays || []).map((candidate) => ({
      id: `slot_${candidate.id}`,
      text: formatSlotLabel(candidate),
    }));
    await sendReply(
      sessionId,
      remoteJid,
      buildRescheduleReply({ demoDay: day, upcomingDays }),
      slotButtons.length ? slotButtons : null
    );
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
