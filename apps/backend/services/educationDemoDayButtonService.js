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

const normalizeNameKey = (value) => String(value || '')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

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

const buildRescheduleReply = ({ demoDay, upcomingDays, header = null }) => {
  const lines = [header || `وصلنا طلب حجز موعد بديل لـ ${demoDay?.title || 'الديمو داي'} ✅`];
  const options = (upcomingDays || []).slice(0, 3);
  if (options.length) {
    lines.push('أقرب المواعيد المتاحة:');
    for (const day of options) {
      const sitting = [formatEventDate(day.scheduledAt), formatEventTime(day.scheduledAt)]
        .filter(Boolean)
        .join(' — ');
      const seats = day.spotsLeft !== null && day.spotsLeft !== undefined ? ` — متبقي ${day.spotsLeft} مقعد` : '';
      lines.push(`• ${sitting}${day.room ? ` — ${day.room}` : ''}${seats}`);
    }
    lines.push('اضغط على الموعد المناسب والحجز هيتحول على طول.');
  } else {
    lines.push('مفيش مواعيد جديدة متاحة حاليًا، وفريق المركز هيتواصل معاك خلال ٢٤ ساعة لتحديد الموعد المناسب.');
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

// عنوان زر ميتا أقصاه 20 حرف — التاريخ الطويل بيتقص في نص الشهر/الوقت.
const formatSlotLabel = (day) => {
  const value = day?.scheduledAt ? new Date(day.scheduledAt) : null;
  if (value && !Number.isNaN(value.getTime())) {
    try {
      const date = value.toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' });
      const time = value.toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
      return `${date} — ${time}`.slice(0, 20);
    } catch (_) {}
  }
  return [formatEventDate(day?.scheduledAt), formatEventTime(day?.scheduledAt)]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 20) || 'موعد بديل';
};

// عدد الحاضرين الفعليين لكل فعالية (المقاعد الملغية بتتحرر).
const countActiveAttendeesByDay = async (prisma, { companyId, demoDayIds }) => {
  const counts = new Map();
  const model = prisma?.educationDemoAttendee;
  const ids = [...new Set((demoDayIds || []).filter(Boolean))];
  if (!model || !ids.length || typeof model.groupBy !== 'function') return counts;
  const rows = await model.groupBy({
    by: ['demoDayId'],
    where: { companyId, demoDayId: { in: ids }, attendanceStatus: { not: 'CANCELLED' } },
    _count: { _all: true },
  }).catch(() => []);
  for (const row of rows || []) counts.set(row.demoDayId, Number(row?._count?._all || 0));
  return counts;
};

// المواعيد القادمة اللي لسه فيها مقاعد — عشان مانعرضش موعد مقفول.
const loadAvailableUpcomingDays = async (prisma, { companyId, excludeId = null, excludeIds = [], limit = 3 }) => {
  const model = prisma?.educationDemoDay;
  if (!model || typeof model.findMany !== 'function') return [];
  const where = { companyId, status: 'SCHEDULED', scheduledAt: { gte: new Date() } };
  if (excludeId) where.id = { not: excludeId };
  const candidates = await model.findMany({
    where,
    select: { id: true, title: true, scheduledAt: true, capacity: true, room: true, locationType: true },
    orderBy: { scheduledAt: 'asc' },
    take: Math.max(6, limit * 2),
  }).catch(() => []);
  if (!Array.isArray(candidates) || !candidates.length) return [];

  const counts = await countActiveAttendeesByDay(prisma, {
    companyId,
    demoDayIds: candidates.map((day) => day.id),
  });
  const skip = new Set([excludeId, ...excludeIds].filter(Boolean));
  return candidates
    .filter((day) => {
      if (skip.has(day.id)) return false;
      const capacity = Number(day.capacity || 0);
      return !capacity || (counts.get(day.id) || 0) < capacity;
    })
    .slice(0, limit)
    .map((day) => {
      const capacity = Number(day.capacity || 0);
      return { ...day, spotsLeft: capacity ? Math.max(0, capacity - (counts.get(day.id) || 0)) : null };
    });
};

// لو مفيش مواعيد تلقائية متاحة، لازم الفريق يعرف إن فيه طلب مستني متابعة.
const notifyStaffRescheduleRequest = async ({ prisma, companyId, day, attendees }) => {
  try {
    if (typeof prisma?.notification?.create !== 'function') return false;
    const names = [...new Set((attendees || []).map((row) => row.studentName).filter(Boolean))]
      .slice(0, 4)
      .join('، ');
    const phone = (attendees || []).map((row) => row.phone).filter(Boolean)[0] || '';
    const title = day?.title || 'الديمو داي';
    const date = formatEventDate(day?.scheduledAt);
    const eventLabel = date ? `${title} (${date})` : title;
    await prisma.notification.create({
      data: {
        companyId,
        type: 'EDUCATION_DEMO_RESCHEDULE',
        title: 'طلب موعد بديل — ديمو داي',
        message: `${names || 'ولي أمر'} طلب موعد بديل لـ ${eventLabel}${phone ? ` — ${phone}` : ''}. مفيش مواعيد متاحة تلقائيًا، محتاج متابعة من الفريق.`,
        data: {
          demoDayId: day?.id || null,
          attendeeIds: (attendees || []).map((row) => row.id),
          phone,
        },
      },
    });
    return true;
  } catch (_) {
    return false;
  }
};

const offerRescheduleSlots = async (prisma, {
  companyId, sessionId, remoteJid, day, attendees, header = null, requestNote = false, excludeDayIds = [],
}) => {
  if (requestNote) {
    await appendNoteMarker(prisma, attendees, `[طلب إعادة جدولة من واتساب] ${new Date().toISOString()}`);
  }
  const upcomingDays = await loadAvailableUpcomingDays(prisma, {
    companyId,
    excludeId: day?.id || null,
    excludeIds: excludeDayIds,
  });
  if (!upcomingDays.length) {
    await notifyStaffRescheduleRequest({ prisma, companyId, day, attendees });
  }
  const slotButtons = upcomingDays.map((candidate) => ({
    id: `slot_${candidate.id}`,
    text: formatSlotLabel(candidate),
  }));
  await sendReply(
    sessionId,
    remoteJid,
    buildRescheduleReply({ demoDay: day, upcomingDays, header }),
    slotButtons.length ? slotButtons : null
  );
  return upcomingDays;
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

    const demoDaysById = await loadDemoDays(prisma, {
      companyId,
      ids: [...new Set(attendees.map((row) => row.demoDayId).filter(Boolean))],
    });
    const target = pickTargetEvent(attendees, demoDaysById);
    // مسار اختيار الموعد مايتوقفش على وجود الفعالية الأصلية (ممكن تكون اتحذفت
    // بعد ما الأزرار اتبعتت) — باقي الأزرار بتحتاج سياق فعالية مسجلة.
    const { day = null, attendees: eventAttendees = attendees } = target || {};
    const scoped = (eventAttendees || attendees).slice(0, MAX_ATTENDEES);
    const ids = scoped.map((row) => row.id);
    const students = scoped.map((row) => row.studentName).filter(Boolean);
    const studentsLabel = students.length > 1 ? students.slice(0, 4).join(' و ') : (students[0] || '');

    // ── اختيار الموعد البديل: تحقق من السعة + منع التكرار + نقل فوري ─────────
    if (action === 'slot') {
      const nextDay = await prisma.educationDemoDay.findFirst({
        where: { id: slotMatch[1], companyId, status: 'SCHEDULED' },
        select: {
          id: true, title: true, scheduledAt: true, durationMinutes: true,
          locationType: true, meetingLink: true, room: true, capacity: true,
        },
      });

      // الزر بقى قديم (الفعالية اتقفلت أو الموعد عدا): منسيبهوش من غير رد —
      // بنعتذر ونعرض المواعيد المتاحة حاليًا بدل ما الرسالة تروح لمسار تاني.
      if (!nextDay || new Date(nextDay.scheduledAt).getTime() < Date.now()) {
        const offered = await offerRescheduleSlots(prisma, {
          companyId,
          sessionId,
          remoteJid,
          day,
          attendees: scoped,
          header: `الموعد ده مش متاح دلوقتي 🙏 — ${day?.title || 'الديمو داي'}`,
          excludeDayIds: nextDay?.id ? [nextDay.id] : [],
        });
        auditDemoDayButton({
          companyId, action: 'UPDATE_DEMO_ATTENDEE', demoDayId: day?.id || slotMatch[1],
          description: `محاولة اختيار موعد غير متاح من واتساب — ${slotMatch[1]}`,
          details: { source: 'WHATSAPP_BUTTON', requestedDayId: slotMatch[1], offeredDays: offered.map((d) => d.id) },
        });
        return { handled: true, action: 'slot_unavailable', demoDayId: day?.id || slotMatch[1] };
      }

      // منع تكرار نفس الطالب في نفس الفعالية (مثلاً ضغط مرتين أو أخ مسجل قبل كده).
      const existingOnTarget = await prisma.educationDemoAttendee.findMany({
        where: {
          companyId,
          demoDayId: nextDay.id,
          attendanceStatus: { not: 'CANCELLED' },
          phone: { in: phones },
        },
        select: { studentName: true },
        take: 100,
      }).catch(() => []);
      const existingNames = new Set((existingOnTarget || []).map((row) => normalizeNameKey(row.studentName)));
      const alreadyThere = scoped.filter((row) => existingNames.has(normalizeNameKey(row.studentName)));
      const toMove = scoped.filter((row) => !existingNames.has(normalizeNameKey(row.studentName)));

      if (!toMove.length) {
        await sendReply(sessionId, remoteJid, buildConfirmReply({
          demoDay: nextDay,
          students: scoped.map((row) => row.studentName),
          changed: false,
          header: 'الحجز مسجل بالفعل في الموعد ده ✅',
        }));
        return { handled: true, action: 'slot', demoDayId: nextDay.id, changed: 0 };
      }

      // السعة محسوبة على غير الملغي، وبنحسب المقاعد اللي هتتحجز مرة واحدة.
      const capacity = Number(nextDay.capacity || 0);
      if (capacity > 0) {
        const counts = await countActiveAttendeesByDay(prisma, { companyId, demoDayIds: [nextDay.id] });
        if ((counts.get(nextDay.id) || 0) + toMove.length > capacity) {
          const offered = await offerRescheduleSlots(prisma, {
            companyId,
            sessionId,
            remoteJid,
            day,
            attendees: scoped,
            header: `الموعد ده اكتمل 🙏 — ${day?.title || 'الديمو داي'}`,
            excludeDayIds: [nextDay.id],
          });
          auditDemoDayButton({
            companyId, action: 'UPDATE_DEMO_ATTENDEE', demoDayId: day?.id || nextDay.id,
            description: `محاولة اختيار موعد مكتمل من واتساب — ${nextDay.title || nextDay.id}`,
            details: { source: 'WHATSAPP_BUTTON', requestedDayId: nextDay.id, offeredDays: offered.map((d) => d.id) },
          });
          return { handled: true, action: 'slot_full', demoDayId: day?.id || nextDay.id };
        }
      }

      let changed = 0;
      if (typeof prisma.educationDemoAttendee?.updateMany === 'function') {
        const result = await prisma.educationDemoAttendee.updateMany({
          where: { companyId, id: { in: toMove.map((row) => row.id) } },
          data: { demoDayId: nextDay.id, attendanceStatus: 'REGISTERED' },
        }).catch(() => null);
        changed = Number(result?.count || 0);
      }
      await sendReply(sessionId, remoteJid, buildConfirmReply({
        demoDay: nextDay,
        students: toMove.map((row) => row.studentName).filter(Boolean),
        changed: true,
        header: 'تم تحويل حجزكم للموعد الجديد ✅',
      }));
      auditDemoDayButton({
        companyId,
        action: 'MOVE_DEMO_ATTENDEE',
        demoDayId: nextDay.id,
        description: `تحويل موعد من واتساب — ${nextDay.title || nextDay.id}`,
        details: {
          source: 'WHATSAPP_BUTTON',
          attendeeIds: toMove.map((r) => r.id),
          alreadyRegistered: alreadyThere.map((r) => r.id),
          changed,
        },
      });
      return { handled: true, action: 'slot', demoDayId: nextDay.id, changed };
    }

    if (!target?.day) return { handled: false };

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

    // ── reschedule: نسجّل الطلب ونعرض المواعيد المتاحة (سعة + أزرار فورية) ──
    const offeredDays = await offerRescheduleSlots(prisma, {
      companyId,
      sessionId,
      remoteJid,
      day,
      attendees: scoped,
      requestNote: true,
    });
    auditDemoDayButton({
      companyId,
      action: 'UPDATE_DEMO_ATTENDEE',
      demoDayId: day.id,
      description: `طلب إعادة جدولة من واتساب — ${day.title || day.id}`,
      details: { source: 'WHATSAPP_BUTTON', attendeeIds: ids, offeredDays: offeredDays.map((d) => d.id) },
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
