// Demo Day lead calling from the paired employee phone (part B).
const socketService = require('../socketService');
const { upcomingEventSql } = require('./openLeads');

const DEMO_ORDER_RE = /^DEMO_(REQ|ATT):(.+)$/;

function demoTelephonyError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.status = statusCode;
  return err;
}

function parseDemoOrderId(orderId) {
  const raw = String(orderId || '').trim();
  const match = raw.match(DEMO_ORDER_RE);
  if (!match) return null;
  const leadId = String(match[2] || '').trim();
  if (!leadId) return null;
  const variant = match[1];
  return {
    variant,
    leadId,
    marker: `DEMO_${variant}:${leadId}`,
    kind: variant === 'REQ' ? 'DEMO_REQUEST' : 'DEMO_BOOKING',
  };
}

function parseDemoCallNote(notes) {
  return parseDemoOrderId(notes);
}

async function loadOpenDemoLead(prisma, companyId, parsed) {
  if (parsed.kind === 'DEMO_REQUEST') {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "education_demo_requests"
       WHERE "companyId" = $1 AND "id" = $2
         AND "assignedAttendeeId" IS NULL
         AND COALESCE("followUpStatus", 'NEW') IN ('NEW', 'PHONE_CONFIRMED')
       LIMIT 1`,
      companyId,
      parsed.leadId
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return rows.find((r) => String(r.id) === String(parsed.leadId)) || rows[0];
  }
  const rows = await prisma.$queryRawUnsafe(
    `SELECT a.* FROM "education_demo_attendees" a
     WHERE a."companyId" = $1 AND a."id" = $2
       AND COALESCE(a."attendanceStatus", 'REGISTERED') IN ('REGISTERED', 'CONFIRMED')
       AND ${upcomingEventSql('a')}
     LIMIT 1`,
    companyId,
    parsed.leadId
  );
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows.find((r) => String(r.id) === String(parsed.leadId)) || rows[0];
}

// Only the caller's own phone. Order calls fall back to any phone in the company; here that
// would ring a colleague and show them a parent's number.
async function findOwnPhone(prisma, companyId, userId) {
  const where = {
    companyId,
    userId,
    isOnline: true,
    lastSeenAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
  };
  const orderBy = { lastSeenAt: 'desc' };
  return (await prisma.employeeDevice.findFirst({ where: { ...where, appVersion: { not: 'MaxP Mobile Agent' } }, orderBy }))
    || prisma.employeeDevice.findFirst({ where, orderBy });
}

async function getDemoLeadName(prisma, companyId, demo) {
  const table = demo.kind === 'DEMO_REQUEST' ? 'education_demo_requests' : 'education_demo_attendees';
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "studentName" FROM "${table}" WHERE "id" = $1 AND "companyId" = $2`,
    demo.leadId,
    companyId
  );
  return rows?.[0]?.studentName || 'عميل';
}

async function initiateDemoCall({
  prisma,
  companyId,
  userId,
  orderId,
  parsed = null,
  isSupervisor = false,
  normalizePhone,
}) {
  const demo = parsed || parseDemoOrderId(orderId);
  if (!demo) {
    throw demoTelephonyError('معرف طلب ديمو داي غير صالح', 400);
  }
  const lead = await loadOpenDemoLead(prisma, companyId, demo);
  if (!lead) {
    throw demoTelephonyError('الليد غير موجود', 404);
  }
  if (!isSupervisor && String(lead.assignedToId || '') !== String(userId || '')) {
    throw demoTelephonyError('الليد غير موجود', 404);
  }
  if (!lead.phone) {
    throw demoTelephonyError('الليد لا يحتوي على رقم هاتف مسجل', 400);
  }
  const cleanPhone = normalizePhone(lead.phone);
  const device = await findOwnPhone(prisma, companyId, userId);
  if (!device) {
    throw demoTelephonyError(
      'لا يوجد هاتف أندرويد متصل حالياً لحسابك. يرجى فتح تطبيق MaxP على الهاتف لربط الاتصال أولاً.',
      400
    );
  }

  const sessionId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  await prisma.callAttemptLog.create({
    data: {
      sessionId,
      userId,
      companyId,
      direction: 'OUTBOUND',
      callStatus: 'INITIATED',
      customerPhone: cleanPhone,
      startedAt: new Date(),
      notes: demo.marker,
    },
  });

  const io = socketService.getIO ? (socketService.getIO() || socketService.io) : socketService.io;
  if (io) {
    const dialPayload = {
      sessionId,
      orderId: demo.marker,
      orderNumber: demo.marker,
      customerName: lead.studentName || 'عميل',
      customerPhone: cleanPhone,
      deviceId: device.deviceId,
    };
    io.to(`user_${userId}`).emit('telephony:dial', dialPayload);
    io.to(`user:${userId}`).emit('telephony:dial', dialPayload);
    if (device.socketId) {
      io.to(device.socketId).emit('telephony:dial', dialPayload);
    }
  }

  return {
    success: true,
    sessionId,
    orderId: demo.marker,
    orderNumber: demo.marker,
    customerName: lead.studentName || 'عميل',
    customerPhone: cleanPhone,
    deviceName: device.deviceName,
  };
}

async function recordCompletedDemoCall({
  prisma,
  callLog,
  updatedLog,
  parsed,
  sessionId,
  durationSeconds,
  result,
  notes,
  userId,
}) {
  const demo = parsed || parseDemoCallNote(callLog?.notes);
  if (!demo) return null;
  const distributionService = require('../educationDemoLeadDistributionService');
  const callerId = callLog.userId || userId || null;
  const caller = callerId && prisma.user?.findUnique
    ? await prisma.user.findUnique({ where: { id: callerId }, select: { firstName: true, lastName: true, email: true } })
    : null;
  return distributionService.logLeadCall({
    companyId: callLog.companyId,
    kind: demo.kind,
    id: demo.leadId,
    result: result === undefined ? (updatedLog?.result ?? null) : result,
    channel: 'TELEPHONY',
    notes: notes || null,
    durationSeconds,
    telephonySessionId: sessionId,
    actor: {
      id: callerId,
      name: [caller?.firstName, caller?.lastName].filter(Boolean).join(' ') || caller?.email || null,
      role: null,
      service: true,
      isSupervisor: true,
    },
    prismaClient: prisma,
    bypassGuards: true,
  });
}

module.exports = {
  getDemoLeadName,
  parseDemoOrderId,
  parseDemoCallNote,
  initiateDemoCall,
  recordCompletedDemoCall,
};
