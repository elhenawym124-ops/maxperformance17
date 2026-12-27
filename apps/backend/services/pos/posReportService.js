const { getSharedPrismaClient } = require('../sharedDatabase');
const { toCents, fromCents, PosError } = require('./posMoney');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 100;
const number = (value) => Number(value || 0);

function readRange({ from, to }) {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new PosError(400, 'INVALID_RANGE', 'الفترة غير صحيحة');
  }
  if (end - start > MAX_DAYS * DAY_MS) throw new PosError(400, 'RANGE_TOO_LONG', `أقصى فترة ${MAX_DAYS} يوم`);
  return { gte: start, lt: end };
}

/**
 * UTC hours as hours of the day, or days, in Cairo. Whole hours are enough: Cairo is always
 * a whole number of them away, summer time included.
 */
function inCairo(rows, byHour) {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
  });
  const found = new Map();
  for (const { hour, count, total } of rows) {
    const part = Object.fromEntries(format.formatToParts(hour).map(({ type, value }) => [type, value]));
    const label = byHour ? `${part.hour}:00` : `${part.year}-${part.month}-${part.day}`;
    const sum = found.get(label) || { label, count: 0, total: 0 };
    found.set(label, { label, count: sum.count + count, total: fromCents(toCents(sum.total) + toCents(total)) });
  }
  return [...found.values()];
}

/**
 * What happened at the registers between two moments. Sales count on the day they were sold,
 * returns on the day the money went back, so a day's report never changes afterwards.
 */
async function getReport(companyId, query = {}) {
  const prisma = getSharedPrismaClient();
  const range = readRange(query);
  const registerId = query.registerId ? String(query.registerId) : null;
  const sales = { companyId, soldAt: range, ...(registerId ? { registerId } : {}) };
  // A return belongs to the register that paid it, which may not be the one that sold.
  const returns = { companyId, createdAt: range, ...(registerId ? { shift: { registerId } } : {}) };
  const byHour = range.lt - range.gte <= DAY_MS + 60 * 60 * 1000;

  const [totals, payments, refunds, soldBy, returnedBy, shifts, voids, products, hours] = await Promise.all([
    prisma.posSale.aggregate({
      where: sales, _count: true, _sum: { subtotal: true, discount: true, serviceCharge: true, tax: true, total: true },
    }),
    prisma.posPayment.groupBy({ by: ['method'], where: { companyId, sale: sales }, _sum: { amount: true } }),
    prisma.posReturn.groupBy({ by: ['method'], where: returns, _sum: { amount: true }, _count: true }),
    prisma.posSale.groupBy({ by: ['cashierId'], where: sales, _count: true, _sum: { total: true, discount: true } }),
    prisma.posReturn.groupBy({ by: ['cashierId'], where: returns, _sum: { amount: true } }),
    prisma.posShift.findMany({
      where: { companyId, openedAt: range, ...(registerId ? { registerId } : {}) },
      orderBy: { openedAt: 'desc' },
      take: 300,
      include: { register: { select: { name: true, code: true } } },
    }),
    // Voids are written per order, not per register.
    prisma.posVoid.findMany({ where: { companyId, createdAt: range }, orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.$queryRaw`
      SELECT i."productId" AS id, COALESCE(MAX(p."name"), MAX(i."productName")) AS name,
             SUM(i."quantity")::float AS quantity, SUM(i."total")::float AS total, COALESCE(SUM(r.quantity), 0)::float AS returned
      FROM "pos_sales" s
      JOIN "order_items" i ON i."orderId" = s."orderId"
      LEFT JOIN "products" p ON p."id" = i."productId" AND p."companyId" = ${companyId}
      LEFT JOIN (SELECT "orderItemId", SUM("quantity") AS quantity FROM "pos_return_items" GROUP BY 1) r ON r."orderItemId" = i."id"
      WHERE s."companyId" = ${companyId} AND s."soldAt" >= ${range.gte} AND s."soldAt" < ${range.lt}
        AND (${registerId}::text IS NULL OR s."registerId" = ${registerId})
      GROUP BY i."productId", CASE WHEN i."productId" IS NULL THEN i."productName" END
      ORDER BY SUM(i."total") DESC LIMIT 30`,
    prisma.$queryRaw`
      SELECT date_trunc('hour', "soldAt") AS hour, COUNT(*)::int AS count, SUM("total")::float AS total
      FROM "pos_sales"
      WHERE "companyId" = ${companyId} AND "soldAt" >= ${range.gte} AND "soldAt" < ${range.lt}
        AND (${registerId}::text IS NULL OR "registerId" = ${registerId})
      GROUP BY 1 ORDER BY 1`,
  ]);

  const ids = [...new Set([...soldBy, ...returnedBy].map((row) => row.cashierId).filter(Boolean))];
  const people = new Map((await prisma.user.findMany({
    where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true, email: true },
  })).map((row) => [row.id, [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email]));
  const cashiers = new Map();
  const cashier = (id) => {
    if (!cashiers.has(id)) cashiers.set(id, { id, name: people.get(id) || 'غير معروف', count: 0, total: 0, discount: 0, returned: 0 });
    return cashiers.get(id);
  };
  soldBy.forEach((row) => Object.assign(cashier(row.cashierId), {
    count: row._count, total: number(row._sum.total), discount: number(row._sum.discount),
  }));
  returnedBy.forEach((row) => Object.assign(cashier(row.cashierId), { returned: number(row._sum.amount) }));

  const methods = new Map();
  const method = (name) => {
    if (!methods.has(name)) methods.set(name, { method: name, sold: 0, returned: 0 });
    return methods.get(name);
  };
  payments.forEach((row) => Object.assign(method(row.method), { sold: number(row._sum.amount) }));
  refunds.forEach((row) => Object.assign(method(row.method), { returned: number(row._sum.amount) }));

  const returned = refunds.reduce((sum, row) => sum + toCents(row._sum.amount), 0);
  return {
    totals: {
      salesCount: totals._count,
      subtotal: number(totals._sum.subtotal),
      discount: number(totals._sum.discount),
      serviceCharge: number(totals._sum.serviceCharge),
      tax: number(totals._sum.tax),
      total: number(totals._sum.total),
      returnsCount: refunds.reduce((sum, row) => sum + row._count, 0),
      returned: fromCents(returned),
      net: fromCents(toCents(totals._sum.total) - returned),
    },
    methods: [...methods.values()].sort((a, b) => b.sold - a.sold),
    cashiers: [...cashiers.values()].sort((a, b) => b.total - a.total),
    shifts,
    voids: voids.map(({ id, name, quantity, amount, reason, userName, createdAt }) => ({
      id, name, quantity, amount: number(amount), reason, userName, createdAt,
    })),
    products,
    times: inCairo(hours, byHour),
  };
}

/** The last receipts of one register, for a customer who lost theirs. */
async function recentSales(companyId, registerId) {
  const rows = await getSharedPrismaClient().posSale.findMany({
    where: { companyId, registerId: String(registerId || '') },
    orderBy: { soldAt: 'desc' },
    take: 30,
    select: {
      receiptNumber: true, orderNo: true, total: true, soldAt: true,
      order: { select: { orderItems: { select: { productName: true, quantity: true }, take: 3 } } },
    },
  });
  return rows.map(({ order, total, ...row }) => ({
    ...row, total: number(total), items: order.orderItems.map((item) => `${item.quantity} × ${item.productName}`).join('، '),
  }));
}

module.exports = { getReport, recentSales };
