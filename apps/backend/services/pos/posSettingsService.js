const { getSharedPrismaClient } = require('../sharedDatabase');
const { filterActiveCompanyAppSlugs } = require('../../middleware/checkAppAccess');
const { PosError } = require('./posMoney');

/** What the cashier charged everyone before the rate became a setting. */
const LEGACY_TAX_RATE = 14;
const CODE_PATTERN = /^[A-Z0-9]{1,8}$/;

/** First read creates the row: companies already selling keep 14%, new ones start without tax. */
async function getSettings(companyId) {
  const prisma = getSharedPrismaClient();
  const existing = await prisma.posSettings.findUnique({ where: { companyId } });
  if (existing) return existing;

  const soldBefore = await prisma.order.findFirst({
    where: { companyId, sourceType: 'pos' },
    select: { id: true },
  });
  try {
    return await prisma.posSettings.create({ data: { companyId, taxRate: soldBefore ? LEGACY_TAX_RATE : 0 } });
  } catch (error) {
    if (error.code !== 'P2002') throw error; // another register got here first
    return prisma.posSettings.findUnique({ where: { companyId } });
  }
}

const percent = (value, name) => {
  const number = Number(value);
  if (value === null || value === '' || !Number.isFinite(number) || number < 0 || number > 100) {
    throw new PosError(400, 'INVALID_SETTING', `قيمة ${name} لازم تكون من 0 إلى 100`);
  }
  return number;
};

async function updateSettings(companyId, body = {}) {
  await getSettings(companyId);
  const data = {};
  if (body.taxRate !== undefined) data.taxRate = percent(body.taxRate, 'الضريبة');
  if (body.serviceChargeRate !== undefined) data.serviceChargeRate = percent(body.serviceChargeRate, 'رسم الخدمة');
  if (body.maxCashierDiscountPercent !== undefined) {
    data.maxCashierDiscountPercent = percent(body.maxCashierDiscountPercent, 'حد الخصم');
  }
  for (const key of ['pricesIncludeTax', 'allowOfflineSales', 'allowNegativeStock', 'cashierCanReturn']) {
    if (typeof body[key] === 'boolean') data[key] = body[key];
  }
  for (const key of ['receiptHeader', 'receiptFooter']) {
    if (body[key] !== undefined) data[key] = String(body[key] || '').trim().slice(0, 500) || null;
  }
  if (Array.isArray(body.tableNames)) {
    data.tableNames = [...new Set(body.tableNames.map((name) => String(name || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 300);
  }
  if (body.treasuryAccountId !== undefined) {
    if (body.treasuryAccountId) {
      const account = await getSharedPrismaClient().treasuryAccount.findFirst({
        where: { id: String(body.treasuryAccountId), companyId, isActive: true },
        select: { id: true },
      });
      if (!account) throw new PosError(400, 'TREASURY_NOT_FOUND', 'الخزنة غير موجودة');
    }
    data.treasuryAccountId = body.treasuryAccountId || null;
  }
  return getSharedPrismaClient().posSettings.update({ where: { companyId }, data });
}

/** RETAIL for everyone; CAFE too, and first, for companies with the restaurant app. */
async function getModes(companyId) {
  const prisma = getSharedPrismaClient();
  const [company, installed] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId } }),
    prisma.companyApp.findMany({ where: { companyId }, include: { app: true } }),
  ]);
  const slugs = filterActiveCompanyAppSlugs(installed, company);
  return slugs.includes('cafe-restaurant-pro') ? ['CAFE', 'RETAIL'] : ['RETAIL'];
}

const listRegisters = (companyId) =>
  getSharedPrismaClient().posRegister.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' } });

async function saveRegister(companyId, id, body = {}) {
  const prisma = getSharedPrismaClient();
  const data = {};
  if (!id || body.name !== undefined) {
    data.name = String(body.name || '').trim().slice(0, 80);
    if (!data.name) throw new PosError(400, 'NAME_REQUIRED', 'اسم الكاشير مطلوب');
  }
  if (!id || body.code !== undefined) {
    data.code = String(body.code || '').trim().toUpperCase();
    if (!CODE_PATTERN.test(data.code)) {
      throw new PosError(400, 'INVALID_CODE', 'كود الكاشير حروف إنجليزية وأرقام، بحد أقصى 8');
    }
  }
  if (!id || body.mode !== undefined) {
    const modes = await getModes(companyId);
    data.mode = body.mode || modes[0];
    if (!modes.includes(data.mode)) {
      throw new PosError(400, 'MODE_NOT_AVAILABLE', 'الوضع ده محتاج تطبيق الكافيهات والمطاعم');
    }
  }
  if (body.warehouseId !== undefined) {
    if (body.warehouseId) {
      const warehouse = await prisma.warehouse.findFirst({
        where: { id: String(body.warehouseId), companyId, isActive: true },
        select: { id: true },
      });
      if (!warehouse) throw new PosError(400, 'WAREHOUSE_NOT_FOUND', 'المخزن غير موجود');
    }
    data.warehouseId = body.warehouseId || null;
  }
  if (typeof body.isActive === 'boolean') data.isActive = body.isActive;

  try {
    if (!id) return await prisma.posRegister.create({ data: { ...data, companyId } });
    const { count } = await prisma.posRegister.updateMany({ where: { id, companyId }, data });
    if (!count) throw new PosError(404, 'REGISTER_NOT_FOUND', 'الكاشير غير موجود');
    return await prisma.posRegister.findFirst({ where: { id, companyId } });
  } catch (error) {
    if (error.code === 'P2002') throw new PosError(409, 'CODE_TAKEN', 'الكود ده مستخدم لكاشير تاني');
    throw error;
  }
}

/** `any`: work done offline is recorded even if the register was switched off meanwhile. */
async function getRegister(companyId, registerId, { any = false } = {}) {
  const register = await getSharedPrismaClient().posRegister.findFirst({
    where: { id: String(registerId), companyId, ...(any ? {} : { isActive: true }) },
  });
  if (!register) throw new PosError(404, 'REGISTER_NOT_FOUND', 'الكاشير غير موجود أو متوقف');
  return register;
}

module.exports = {
  LEGACY_TAX_RATE, getSettings, updateSettings, getModes, listRegisters, saveRegister, getRegister,
};
