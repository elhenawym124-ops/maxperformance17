// Low-level helpers for the Demo Day confirmation call cycle.
const crypto = require('crypto');
const { createHttpError } = require('./access');

const CALL_RESULTS = new Set(['unreached', 'busy', 'reached', 'callback', 'wrong_number']);
const CALL_CHANNELS = new Set(['PHONE', 'TELEPHONY', 'WHATSAPP']);
const NO_ANSWER_RESULTS = new Set(['unreached', 'busy']);
const MAX_CALLBACK_DAYS = 60;

function kindTable(kind) {
  return kind === 'DEMO_REQUEST' ? 'education_demo_requests' : 'education_demo_attendees';
}

function runInTransaction(prisma, fn) {
  if (typeof prisma.$transaction === 'function') return prisma.$transaction(fn);
  return fn(prisma);
}

async function lockLeadRow(tx, companyId, kind, id) {
  const table = kindTable(kind);
  const rows = await tx.$queryRawUnsafe(
    `SELECT * FROM "${table}" WHERE "id" = $1 AND "companyId" = $2 FOR UPDATE`,
    id,
    companyId
  );
  return Array.isArray(rows) ? (rows[0] || null) : (rows || null);
}

function generateCallLogId() {
  return `demo_call_${crypto.randomBytes(8).toString('hex')}`;
}

function cleanText(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function parseCallbackAt(value, now) {
  if (value === undefined || value === null || value === '') {
    throw createHttpError(400, 'موعد معاودة الاتصال مطلوب', 'CALLBACK_REQUIRED');
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, 'موعد معاودة الاتصال غير صالح', 'INVALID_CALLBACK_AT');
  }
  if (date.getTime() <= now.getTime()) {
    throw createHttpError(400, 'موعد معاودة الاتصال يجب أن يكون في المستقبل', 'CALLBACK_IN_PAST');
  }
  if (date.getTime() > now.getTime() + MAX_CALLBACK_DAYS * 24 * 60 * 60 * 1000) {
    throw createHttpError(400, 'موعد معاودة الاتصال يجب ألا يتجاوز 60 يوماً', 'CALLBACK_TOO_FAR');
  }
  return date;
}

function parseDurationSeconds(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

async function touchCustomerFirstContact(tx, companyId, customerId, now) {
  if (!customerId || !tx.customer?.updateMany) return;
  await tx.customer.updateMany({
    where: { id: customerId, companyId, firstContactAt: null },
    data: { firstContactAt: now },
  });
}

async function getLastNoAnswerAt(tx, companyId, kind, recordId) {
  const rows = await tx.$queryRawUnsafe(
    `SELECT "createdAt" FROM "education_demo_call_logs"
     WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3
       AND "result" IN ('unreached', 'busy')
     ORDER BY "createdAt" DESC
     LIMIT 1`,
    companyId,
    kind,
    recordId
  );
  const value = Array.isArray(rows) ? rows[0]?.createdAt : null;
  return value ? new Date(value) : null;
}

async function getLastResetAt(tx, companyId, kind, recordId) {
  const rows = await tx.$queryRawUnsafe(
    `SELECT "createdAt" FROM "education_demo_call_logs"
     WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3
       AND "result" IN ('reached', 'callback')
     ORDER BY "createdAt" DESC
     LIMIT 1`,
    companyId,
    kind,
    recordId
  );
  const value = Array.isArray(rows) ? rows[0]?.createdAt : null;
  return value ? new Date(value) : null;
}

async function countNoAnswerSince(tx, companyId, kind, recordId, since) {
  const rows = since
    ? await tx.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "education_demo_call_logs"
       WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3
         AND "result" IN ('unreached', 'busy') AND "createdAt" > $4`,
      companyId,
      kind,
      recordId,
      since
    )
    : await tx.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS cnt FROM "education_demo_call_logs"
       WHERE "companyId" = $1 AND "kind" = $2 AND "recordId" = $3
         AND "result" IN ('unreached', 'busy')`,
      companyId,
      kind,
      recordId
    );
  return Number((Array.isArray(rows) ? rows[0]?.cnt : 0) || 0);
}

async function insertCallLog(tx, {
  companyId,
  kind,
  id,
  userId,
  userName,
  channel,
  result,
  durationSeconds,
  notes,
  nextCallbackAt,
  telephonySessionId,
}) {
  const logId = generateCallLogId();
  await tx.$executeRawUnsafe(
    `INSERT INTO "education_demo_call_logs" (
      "id", "companyId", "kind", "recordId", "userId", "userName", "channel", "result",
      "durationSeconds", "notes", "nextCallbackAt", "telephonySessionId", "createdAt"
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())`,
    logId,
    companyId,
    kind,
    id,
    userId || null,
    userName || null,
    channel,
    result || null,
    durationSeconds,
    notes,
    nextCallbackAt,
    telephonySessionId || null
  );
  return logId;
}

function leadStatusOf(kind, lead) {
  return kind === 'DEMO_REQUEST'
    ? String(lead?.followUpStatus || 'NEW').toUpperCase()
    : String(lead?.attendanceStatus || 'REGISTERED').toUpperCase();
}

module.exports = {
  CALL_RESULTS,
  CALL_CHANNELS,
  NO_ANSWER_RESULTS,
  MAX_CALLBACK_DAYS,
  kindTable,
  runInTransaction,
  lockLeadRow,
  generateCallLogId,
  cleanText,
  parseCallbackAt,
  parseDurationSeconds,
  touchCustomerFirstContact,
  getLastNoAnswerAt,
  getLastResetAt,
  countNoAnswerSince,
  insertCallLog,
  leadStatusOf,
};
