'use strict';

/**
 * A customer who presses "cancel" on WhatsApp is asked first whether a change or a later date would do.
 * Off until the company turns it on. Only for an order the warehouse has not started: a started one is
 * stopped at once, a question would cost the time in which it can still be caught.
 * The customer asked to cancel, so no answer means cancel.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('../orderEventLogger');
const policy = require('../preparationRequests/policy');

const WAIT_MINUTES = 30;
// WhatsApp lets us answer freely for a day after the customer's last press.
const OPEN_HOURS = 24;
const FIRST_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTOR = { id: 'SYSTEM_WHATSAPP', name: 'WhatsApp Bot' };
const { CANCEL_ASKED, CANCEL_ANSWERED, CANCEL_REASON } = ORDER_EVENT_ACTIONS;

const OUTCOMES = {
  CHANGE: 'العميل اختار تغيير المقاس أو اللون بدل الإلغاء',
  LATER: 'العميل اختار تأجيل الأوردر بدل الإلغاء',
  CANCELLED: 'العميل أكّد الإلغاء',
  NO_ANSWER: 'العميل ما ردش على السؤال، فالأوردر اتلغى زي ما طلب',
  WROTE: 'العميل كتب رسالة بدل ما يختار، والأوردر مستني حد يراجع المحادثة',
  KEPT: 'الأوردر كمّل من غير إلغاء',
  NOT_SENT: 'السؤال ما وصلش للعميل، فالأوردر اتلغى زي ما طلب',
};

// Titles: 24 characters at most, a WhatsApp limit.
const REASONS = {
  SIZE: 'المقاس أو اللون',
  TWICE: 'طلبت مرتين أو بالغلط',
  PRICE: 'السعر أو الشحن عالي',
  LATE: 'التوصيل هيتأخر',
  MIND: 'غيّرت رأيي',
  OTHER: 'سبب تاني',
};

/** Every word the customer gets. Button titles: 20 characters at most, a WhatsApp limit. */
const TEXTS = {
  question: ({ name, number }) => `تمام${name ? ` يا ${name}` : ''}. قبل ما نلغي أوردر رقم ${number}:\n\n`
    + 'لو المقاس أو اللون مش مناسب، نغيّره لحضرتك.\nولو الوقت مش مناسب، نأجّله.\n\nتحب نعمل إيه؟',
  change: 'تغيير مقاس أو لون',
  later: 'تأجيل الأوردر',
  cancel: 'إلغاء الأوردر',
  changeAnswer: 'تمام، الأوردر لسه محجوز لحضرتك.\nاكتب لنا المقاس أو اللون اللي عايزه، وهنراجعه ونأكّد عليك.',
  laterAnswer: ({ date }) => `تمام، أجّلنا الأوردر ليوم ${date}.\nلو تحب ميعاد أبعد، اختار من هنا:`,
  laterMoved: ({ date }) => `تمام، الميعاد الجديد يوم ${date}.`,
  checking: 'وصلنا طلبك. الأوردر بيتجهّز دلوقتي، وهنراجعه مع المخزن ونرد على حضرتك.',
  week: 'بعد أسبوع',
  twoWeeks: 'بعد أسبوعين',
  why: 'وصلنا طلب الإلغاء.\nممكن نعرف السبب؟ ده بيساعدنا نتحسّن.',
  whyButton: 'اختار السبب',
};

const upper = policy.upper;
const firstName = (order) => String(order.customerName || '').trim().split(/\s+/)[0] || '';
const dayText = (date) => new Intl.DateTimeFormat('ar-EG', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo',
}).format(date);
const ids = (orderId) => ({
  change: `cxl_change_${orderId}`,
  cancel: `cxl_cancel_${orderId}`,
  later: `cxl_later${FIRST_DAYS}_${orderId}`,
  week: `cxl_later7_${orderId}`,
  twoWeeks: `cxl_later14_${orderId}`,
});

const parseId = (id) => {
  const match = String(id || '').match(/^cxl_(change|cancel|later|why)(\d+|[A-Z]+)?_(.+)$/);
  return match && { kind: match[1], value: match[2] || null, orderId: match[3] };
};

const handler = () => require('./WhatsAppMessageHandler');
const since = (ms) => new Date(Date.now() - ms);

const log = (prisma, order, action, description, metadata) => logOrderEvent({
  prisma, companyId: order.companyId, orderId: order.id, orderNumber: order.orderNumber,
  action, userId: ACTOR.id, userName: ACTOR.name, description, metadata,
});

const lastEvent = (prisma, orderId, actions) => prisma.activityLog.findFirst({
  where: {
    targetType: 'order', targetId: orderId, action: { in: actions }, createdAt: { gte: since(OPEN_HOURS * 60 * 60 * 1000) },
  },
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
});

/** The question this order still waits on, or null. */
const openQuestion = async (prisma, orderId) => {
  const last = await lastEvent(prisma, orderId, [CANCEL_ASKED, CANCEL_ANSWERED]);
  return last?.action === CANCEL_ASKED ? last : null;
};

const settle = (prisma, order, outcome, extra = {}) =>
  log(prisma, order, CANCEL_ANSWERED, OUTCOMES[outcome], { outcome, ...extra });

const setStatus = (order, status, note) => require('../orderService').updateOrderStatus(
  order.id, order.companyId, status, note, ACTOR.id, ACTOR.name, null, false,
  { skipCallAttemptGuard: true, skipTransitionValidation: true, source: 'whatsapp_bot' },
);

const withOrderLock = (prisma, orderId, work) => prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR NO KEY UPDATE`;
  return work(tx);
}, { maxWait: 10000, timeout: 20000 });

const ask = (prisma, order, place, description = 'العميل ضغط إلغاء في الواتساب، وسألناه لو يحب يغيّر أو يأجّل') =>
  log(prisma, order, CANCEL_ASKED, description, { ...place, status: upper(order.status) });

/**
 * Two server processes do this, and the customer may press twice: only the one that closes the question
 * cancels. A cancel that fails opens it again, so the order is never quietly kept.
 */
const closeAndCancel = async (prisma, order, outcome, place, suffix = '') => {
  const mine = await withOrderLock(prisma, order.id, async (tx) =>
    (await openQuestion(tx, order.id)) && settle(tx, order, outcome));
  if (!mine) {
    if (outcome === 'NO_ANSWER') return null;
    await settle(prisma, order, outcome); // changed their mind after a change or a delay
  }
  try {
    return await setStatus(order, 'CANCELLED', `العميل طلب إلغاء الطلب عبر الواتساب ❌${suffix}`);
  } catch (error) {
    await ask(prisma, order, place, 'الإلغاء ما تمّش، وهيتحاول تاني لوحده');
    throw error;
  }
};

/** Somebody has to look at it before it is prepared, so a confirmed order waits for a confirmation again. */
const holdForReview = async (order, note) => {
  if (upper(order.status) !== 'CONFIRMED') return;
  await setStatus(order, 'PENDING', note)
    .catch((error) => console.error(`❌ [CANCEL-OFFER] ${order.orderNumber} not held:`, error.message));
};

const hasStarted = async (prisma, order) => {
  const invoice = await prisma.orderInvoice.findFirst({ where: { orderId: order.id }, select: { printCount: true } });
  return Boolean(policy.startedStage(order, invoice?.printCount));
};

const tellStaff = (order, title) => {
  require('../preparationRequests/notify').tellOrderStaff({ order, title, body: 'افتح المحادثة وكمّل مع العميل' });
};

/** Returns an answer when the customer was asked; null means: cancel as before. */
const offer = async ({ prisma = getSharedPrismaClient(), companyId, sessionId, remoteJid, order }) => {
  try {
    if (!(await policy.hasSetting(companyId, 'cancelOffer', prisma))) return null;
    if (!['PENDING', 'CONFIRMED'].includes(upper(order.status))) return null;
    const session = await prisma.whatsAppSession.findUnique({ where: { id: sessionId }, select: { provider: true } });
    if (session?.provider !== 'META_CLOUD') return null; // the other connection has no real buttons
    if (await hasStarted(prisma, order)) return null;

    const asked = await withOrderLock(prisma, order.id, async (tx) => {
      // Pressing "cancel" again, or after a change or a delay, is an answer in itself: no second question.
      if (await lastEvent(tx, order.id, [CANCEL_ASKED, CANCEL_ANSWERED])) return null;
      return ask(tx, order, { sessionId, remoteJid });
    });
    if (!asked) return null;
    const id = ids(order.id);
    try {
      await handler().sendButtons(sessionId, remoteJid, TEXTS.question({ name: firstName(order), number: order.orderNumber }), [
        { id: id.change, text: TEXTS.change },
        { id: id.later, text: TEXTS.later },
        { id: id.cancel, text: TEXTS.cancel },
      ]);
    } catch (error) {
      console.error(`❌ [CANCEL-OFFER] question not sent for ${order.orderNumber}:`, error.message);
      await settle(prisma, order, 'NOT_SENT');
      return null;
    }
    return { success: true, asked: true, orderId: order.id };
  } catch (error) {
    console.error(`❌ [CANCEL-OFFER] order ${order?.orderNumber}:`, error.message);
    return null;
  }
};

const postpone = async (prisma, order, days) => {
  const date = new Date(Date.now() + days * DAY_MS);
  const status = upper(order.status);
  const metadata = policy.parseObject(order.metadata);
  // On its day an order nobody confirmed goes back to waiting for a confirmation, not to the warehouse.
  if (status !== 'SCHEDULED') metadata.scheduledReturnStatus = status === 'CONFIRMED' ? null : 'PENDING';
  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: 'SCHEDULED',
      customStatusCode: null,
      isScheduled: true,
      autoTransitionEnabled: true,
      scheduledTransitionedAt: null,
      scheduledDeliveryDate: date,
      scheduledNotes: 'العميل طلب التأجيل من الواتساب',
      metadata: JSON.stringify(metadata),
      statusHistory: {
        create: {
          status: 'SCHEDULED', oldStatus: order.status, changedBy: ACTOR.id, userName: ACTOR.name,
          reason: `العميل أجّل الأوردر ليوم ${dayText(date)}`,
        },
      },
    },
  });
  return date;
};

const askWhy = (sessionId, remoteJid, order) => handler().sendList(sessionId, remoteJid, TEXTS.why, TEXTS.whyButton, [{
  title: 'السبب',
  rows: Object.entries(REASONS).map(([code, title]) => ({ id: `cxl_why${code}_${order.id}`, title })),
}]).catch((error) => console.error(`❌ [CANCEL-OFFER] reasons not sent for ${order.orderNumber}:`, error.message));

/** A press on one of our own buttons. Returns null when the button is not ours. */
const handleAnswer = async ({ prisma = getSharedPrismaClient(), companyId, sessionId, remoteJid, id }) => {
  const pressed = parseId(id);
  if (!pressed) return null;
  let order = await prisma.order.findFirst({ where: { id: pressed.orderId, companyId } });
  if (!order) return { success: false, reason: 'order_not_found' };
  const say = (text) => handler().sendText(sessionId, remoteJid, text);

  if (pressed.kind === 'why') {
    if (!REASONS[pressed.value] || await lastEvent(prisma, order.id, [CANCEL_REASON])) return { success: true };
    await log(prisma, order, CANCEL_REASON, `سبب الإلغاء من العميل: ${REASONS[pressed.value]}`, { reason: pressed.value });
    return { success: true };
  }

  const last = await lastEvent(prisma, order.id, [CANCEL_ASKED, CANCEL_ANSWERED]);
  const outcome = last?.action === CANCEL_ANSWERED ? policy.parseObject(last.metadata).outcome : null;
  // The answer came after the half hour: the order comes back when the customer wants to keep it.
  const lateYes = outcome === 'NO_ANSWER' && upper(order.status) === 'CANCELLED' && pressed.kind !== 'cancel';
  if (lateYes) {
    await setStatus(order, 'PENDING', 'العميل رد بعد الإلغاء وعايز يكمّل الأوردر');
    order = await prisma.order.findFirst({ where: { id: order.id, companyId } });
  }
  const status = upper(order.status);
  const moved = pressed.kind === 'later' && status === 'SCHEDULED';
  const started = await hasStarted(prisma, order);
  if (!started && !['PENDING', 'CONFIRMED', 'SCHEDULED'].includes(status)) {
    await say(require('./WhatsAppInteractionService').buildStaleButtonReply(order, status));
    return { success: false, rejected: true, currentStatus: status };
  }

  if (pressed.kind === 'cancel') {
    const result = await closeAndCancel(prisma, order, 'CANCELLED', { sessionId, remoteJid });
    await askWhy(sessionId, remoteJid, order);
    return result;
  }
  if (pressed.kind === 'change') {
    if (outcome === 'CHANGE') return { success: true };
    await settle(prisma, order, 'CHANGE');
    if (!started) await holdForReview(order, OUTCOMES.CHANGE);
    await say(TEXTS.changeAnswer);
    tellStaff(order, `العميل عايز يغيّر أوردر #${order.orderNumber} بدل ما يلغيه`);
    return { success: true, outcome: 'CHANGE' };
  }

  if (started) {
    await settle(prisma, order, 'LATER');
    await say(TEXTS.checking);
    tellStaff(order, `العميل عايز يأجّل أوردر #${order.orderNumber} والمخزن بدأ فيه`);
    return { success: true, outcome: 'LATER' };
  }
  const days = Math.min(30, Number(pressed.value) || FIRST_DAYS);
  const date = dayText(await postpone(prisma, order, days));
  await settle(prisma, order, 'LATER', { days });
  const id2 = ids(order.id);
  if (moved) await say(TEXTS.laterMoved({ date }));
  else {
    await handler().sendButtons(sessionId, remoteJid, TEXTS.laterAnswer({ date }), [
      { id: id2.week, text: TEXTS.week }, { id: id2.twoWeeks, text: TEXTS.twoWeeks },
    ]);
  }
  return { success: true, outcome: 'LATER' };
};

/** The customer pressed "confirm" after all. */
const keep = async ({ prisma = getSharedPrismaClient(), order }) => {
  try {
    if (!(await policy.hasSetting(order.companyId, 'cancelOffer', prisma))) return;
    if (await openQuestion(prisma, order.id)) await settle(prisma, order, 'KEPT');
  } catch (error) {
    console.error(`❌ [CANCEL-OFFER] keep ${order?.orderNumber}:`, error.message);
  }
};

// "بلاش إلغاء" and "مش عايز ألغي" have the word as well: those are left to a person.
const saysCancel = (text) => /[اإأ]لغ|كنسل|cancel/i.test(text || '') && !/بلاش|مش|متلغ|ماتلغ|ما تلغ/.test(text || '');

const closeOne = async (prisma, question) => {
  const order = await prisma.order.findUnique({ where: { id: question.targetId } });
  if (!order || !(await openQuestion(prisma, order.id))) return null;
  const asked = policy.parseObject(question.metadata);
  const status = upper(order.status);
  const closeAs = (outcome) => withOrderLock(prisma, order.id, async (tx) =>
    (await openQuestion(tx, order.id)) && settle(tx, order, outcome));

  if (policy.DEAD_STATUSES.has(status)) return (await closeAs('CANCELLED')) && 'CANCELLED';
  if (policy.OUT_STATUSES.has(status)) {
    if (!(await closeAs('KEPT'))) return null;
    tellStaff(order, `العميل طلب إلغاء أوردر #${order.orderNumber} والطرد خرج`);
    return 'KEPT';
  }

  // The warehouse moving it along is not an answer to the customer: that order goes on to the cancel below,
  // which stops it. Confirmed again, or edited by staff, is.
  if (!(await hasStarted(prisma, order))) {
    const byStaff = await prisma.orderStatusHistory.findFirst({
      where: {
        orderId: order.id,
        createdAt: { gt: question.createdAt },
        changedBy: { not: null },
        // The AI service only tidies the address of a new order.
        NOT: [{ changedBy: { startsWith: 'SYSTEM' } }, { userName: 'AI Service' }],
      },
      select: { id: true },
    });
    if (byStaff || (status === 'CONFIRMED' && asked.status !== 'CONFIRMED')) return (await closeAs('KEPT')) && 'KEPT';
  }

  const wrote = await prisma.whatsAppMessage.findMany({
    where: {
      sessionId: asked.sessionId, remoteJid: asked.remoteJid, fromMe: false, createdAt: { gt: question.createdAt },
      messageType: { notIn: ['BUTTON', 'INTERACTIVE', 'REACTION'] },
    },
    select: { content: true },
  });
  const unclear = wrote.length > 0 && !wrote.some((message) => saysCancel(message.content));
  if (unclear && ['PENDING', 'CONFIRMED'].includes(status)) {
    if (!(await closeAs('WROTE'))) return null;
    await holdForReview(order, OUTCOMES.WROTE);
    tellStaff(order, `العميل ضغط إلغاء على أوردر #${order.orderNumber} وكتب رسالة`);
    return 'WROTE';
  }
  const place = { sessionId: asked.sessionId, remoteJid: asked.remoteJid };
  const suffix = unclear ? ' (وكتب رسالة: راجعوا المحادثة)' : ' (ما ردش على عرض التغيير)';
  return (await closeAndCancel(prisma, order, 'NO_ANSWER', place, suffix)) && 'NO_ANSWER';
};

/** Every minute: the questions that waited long enough. */
const closeUnanswered = async ({ prisma = getSharedPrismaClient() } = {}) => {
  const questions = await prisma.activityLog.findMany({
    where: {
      action: CANCEL_ASKED,
      createdAt: { lte: since(WAIT_MINUTES * 60 * 1000), gte: since(OPEN_HOURS * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  let closed = 0;
  for (const question of questions) {
    try {
      if (await closeOne(prisma, question)) closed += 1;
    } catch (error) {
      console.error(`❌ [CANCEL-OFFER] order ${question.targetId} not closed:`, error.message);
    }
  }
  return closed;
};

module.exports = { offer, handleAnswer, keep, closeUnanswered, parseId, TEXTS, REASONS, OUTCOMES, WAIT_MINUTES };
