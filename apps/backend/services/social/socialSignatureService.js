/**
 * Reusable post signatures (appended to a post body by choice).
 * Kept company-scoped and intentionally tiny; the composer decides when to apply.
 */

function getDb() {
  return require('../sharedDatabase').getSharedPrismaClient();
}

function normalizeText(value) {
  return String(value || '').trim();
}

async function listSignatures(companyId) {
  const db = getDb();
  return db.socialSignature.findMany({
    where: { companyId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  });
}

async function createSignature(companyId, input = {}) {
  const text = normalizeText(input.text);
  if (!text) {
    const error = new Error('نص التوقيع مطلوب');
    error.code = 'VALIDATION';
    throw error;
  }
  const db = getDb();
  const isDefault = input.isDefault === true;
  if (isDefault) {
    await db.socialSignature.updateMany({ where: { companyId }, data: { isDefault: false } });
  }
  return db.socialSignature.create({
    data: { companyId, text: text.slice(0, 500), isDefault },
  });
}

async function updateSignature(companyId, id, input = {}) {
  const db = getDb();
  const existing = await db.socialSignature.findFirst({ where: { id, companyId } });
  if (!existing) {
    const error = new Error('التوقيع غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  const text = input.text === undefined ? existing.text : normalizeText(input.text);
  if (!text) {
    const error = new Error('نص التوقيع مطلوب');
    error.code = 'VALIDATION';
    throw error;
  }
  const isDefault = input.isDefault === undefined ? existing.isDefault : input.isDefault === true;
  if (isDefault) {
    await db.socialSignature.updateMany({ where: { companyId }, data: { isDefault: false } });
  }
  return db.socialSignature.update({
    where: { id },
    data: { text: text.slice(0, 500), isDefault },
  });
}

async function deleteSignature(companyId, id) {
  const db = getDb();
  const deleted = await db.socialSignature.deleteMany({ where: { id, companyId } });
  if (!deleted.count) {
    const error = new Error('التوقيع غير موجود');
    error.code = 'NOT_FOUND';
    throw error;
  }
  return { id };
}

module.exports = {
  listSignatures,
  createSignature,
  updateSignature,
  deleteSignature,
};
