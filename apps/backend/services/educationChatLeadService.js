/**
 * A phone number in a chat always opens a follow-up request for the team.
 *
 * The number used to stop at the customer card while the agent said "sales will
 * call you", so nobody called (codetreps, 2026-12-30). Every path that sees a
 * number — live message, recovered message, agent tool — goes through here.
 * Nothing is sent to the customer.
 */
const { toCanonicalE164, getPhoneVariants } = require('../utils/phoneNormalization');

// The list needs a child name and the number usually comes first. Later saves replace it.
const PENDING_CHILD_NAME = 'بانتظار اسم الطفل';
const REGISTERED_BY = 'تسجيل تلقائي من المحادثة';
const NOTE_LIMIT = 400;

const phoneDigits = (phone) => Array.from(new Set(
  getPhoneVariants(phone).map((v) => String(v).replace(/\D/g, '')).filter(Boolean)
));

const isPendingChild = (row) => row?.studentName === PENDING_CHILD_NAME;

/** What the customer wrote last, so whoever calls knows why. */
async function chatNote(prisma, conversationId) {
  if (!conversationId) return '';
  const rows = await prisma.message.findMany({
    where: { conversationId, isFromCustomer: true, type: 'TEXT' },
    orderBy: { createdAt: 'desc' },
    take: 6,
    select: { content: true },
  }).catch(() => []);
  const text = rows.reverse()
    .map((row) => String(row.content || '').replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' | ');
  return text ? `من المحادثة: ${text.slice(-NOTE_LIMIT)}` : '';
}

/** Fill in the child on a request that was opened by the number alone. */
async function nameChatLead(prisma, companyId, row, { childName, childAge }) {
  const name = String(childName || '').trim() || null;
  const age = Number(childAge) > 0 ? Math.trunc(Number(childAge)) : null;
  if (!name && !age) return;
  await prisma.$executeRawUnsafe(
    `UPDATE "education_demo_requests"
     SET "studentName" = COALESCE($1, "studentName"), "age" = COALESCE($2, "age"), "updatedAt" = NOW()
     WHERE "id" = $3 AND "companyId" = $4`,
    name,
    age,
    row.id,
    companyId
  );
}

/**
 * Returns { status, requestId? }: created / open_request / booked / enrolled, or
 * skipped for a company without the education app.
 */
async function ensureChatLeadRequest(prisma, {
  companyId,
  phone,
  conversationId = null,
  customerId = null,
  channel = 'facebook',
  childName = '',
  childAge = null,
} = {}) {
  const canonical = toCanonicalE164(phone);
  if (!companyId || !/^\+201[0125]\d{8}$/.test(canonical || '')) return { status: 'skipped' };
  const { hasEducationApp } = require('../middleware/requireEducationAppInstalled');
  if (!(await hasEducationApp(prisma, companyId))) return { status: 'skipped' };

  const { ensureTablesExist } = require('./educationDemoDayService');
  await ensureTablesExist(prisma);
  const digits = phoneDigits(canonical);

  return prisma.$transaction(async (tx) => {
    // The message hook and the agent tool can see the same number at once, in two processes.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `education_chat_lead:${companyId}:${canonical}`
    );

    const open = await tx.$queryRawUnsafe(
      `SELECT "id", "studentName", "phone", "notes" FROM "education_demo_requests"
       WHERE "companyId" = $1
         AND "assignedAttendeeId" IS NULL
         AND COALESCE("followUpStatus", 'NEW') <> 'CANCELLED'
         AND (regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($2::text[])
           OR "conversationId" = $3)
       ORDER BY "createdAt" DESC`,
      companyId,
      digits,
      conversationId
    );
    if (open.length) {
      const pending = open.find(isPendingChild);
      if (pending) await nameChatLead(tx, companyId, pending, { childName, childAge });
      const row = pending || open[0];
      const local = `0${canonical.slice(3)}`;
      const known = open.some((r) => digits.includes(String(r.phone).replace(/\D/g, '')) || String(r.notes || '').includes(`رقم تاني: ${local}`));
      if (!known) {
        await tx.$executeRawUnsafe(
          `UPDATE "education_demo_requests" SET "notes" = CONCAT_WS(E'\\n', $1::text, "notes"), "updatedAt" = NOW()
           WHERE "id" = $2 AND "companyId" = $3`,
          `رقم تاني: ${local}`,
          row.id,
          companyId
        );
      }
      return { status: 'open_request', requestId: row.id };
    }

    const [booked] = await tx.$queryRawUnsafe(
      `SELECT a."id" FROM "education_demo_attendees" a
       JOIN "education_demo_days" d ON d."id" = a."demoDayId" AND d."companyId" = a."companyId"
       WHERE a."companyId" = $1
         AND COALESCE(a."attendanceStatus", 'REGISTERED') <> 'CANCELLED'
         AND COALESCE(d."status", '') NOT IN ('CANCELLED', 'COMPLETED')
         AND d."scheduledAt" > NOW()
         AND (regexp_replace(COALESCE(a."phone", ''), '\\D', '', 'g') = ANY($2::text[])
           OR regexp_replace(COALESCE(a."phone2", ''), '\\D', '', 'g') = ANY($2::text[])
           OR a."conversationId" = $3)
       LIMIT 1`,
      companyId,
      digits,
      conversationId
    );
    if (booked) return { status: 'booked' };

    const [enrolled] = await tx.$queryRawUnsafe(
      `SELECT e."id" FROM "education_enrollments" e
       JOIN "education_students" s ON s."id" = e."studentId"
       WHERE e."companyId" = $1 AND e."isActive" = true
         AND (regexp_replace(COALESCE(s."phone", ''), '\\D', '', 'g') = ANY($2::text[])
           OR regexp_replace(COALESCE(s."phone2", ''), '\\D', '', 'g') = ANY($2::text[]))
       LIMIT 1`,
      companyId,
      digits
    );
    if (enrolled) return { status: 'enrolled' };

    const customer = customerId
      ? await prisma.customer.findFirst({
        where: { id: customerId, companyId },
        select: { firstName: true, lastName: true },
      })
      : null;

    const { saveDemoDayRequest } = require('../controller/educationRegistrationsController');
    const { body } = await saveDemoDayRequest(
      {
        body: {
          studentName: String(childName || '').trim() || PENDING_CHILD_NAME,
          guardianName: [customer?.firstName, customer?.lastName].filter(Boolean).join(' '),
          phone: `0${canonical.slice(3)}`,
          age: childAge,
          notes: await chatNote(prisma, conversationId),
          sourceChannel: channel,
          conversationId,
        },
      },
      { companyId, registeredByType: 'API', registeredByName: REGISTERED_BY, fromChat: true, chatCustomerId: customer ? customerId : null }
    );
    if (!body.success) throw new Error(body.error || 'chat lead request was not saved');
    return { status: 'created', requestId: body.data.id };
  }, { timeout: 20000, maxWait: 10000 });
}

/** A child who is booked no longer waits on the list. */
async function closeChatLeadRequests(prisma, { companyId, phone, studentName, demoDayId, attendeeId }) {
  const { isSameChildName } = require('./educationDemoBookingRules');
  const open = await prisma.$queryRawUnsafe(
    `SELECT "id", "studentName" FROM "education_demo_requests"
     WHERE "companyId" = $1
       AND "assignedAttendeeId" IS NULL
       AND COALESCE("followUpStatus", 'NEW') <> 'CANCELLED'
       AND "registeredByName" = $3
       AND regexp_replace(COALESCE("phone", ''), '\\D', '', 'g') = ANY($2::text[])`,
    companyId,
    phoneDigits(phone),
    REGISTERED_BY
  );
  for (const row of open || []) {
    if (!isPendingChild(row) && !isSameChildName(row.studentName, studentName)) continue;
    await prisma.$executeRawUnsafe(
      `UPDATE "education_demo_requests"
       SET "assignedDemoDayId" = $1, "assignedAttendeeId" = $2, "assignedAt" = NOW(), "updatedAt" = NOW()
       WHERE "id" = $3 AND "companyId" = $4`,
      demoDayId,
      attendeeId,
      row.id,
      companyId
    );
  }
}

module.exports = {
  PENDING_CHILD_NAME,
  REGISTERED_BY,
  isPendingChild,
  ensureChatLeadRequest,
  closeChatLeadRequests,
};
