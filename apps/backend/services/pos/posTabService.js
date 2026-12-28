/**
 * Open restaurant orders. They live in cafe_table_tabs, which the web cashier uses too.
 * Two devices may have the same table open, so every change names the version it started
 * from. What the kitchen already has (sentQty) is decided here, never by a device.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { fromCents, toCents, PosError, computeTotals } = require('./posMoney');
const { resolveLines } = require('./posCart');
const { getSettings } = require('./posSettingsService');
const { cashierNameOf } = require('./posAccess');

const TX = { maxWait: 10000, timeout: 20000 };
const SERVICE_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'];
const CLIENT_ID = /^[\w-]{8,64}$/;
const text = (value, max) => String(value || '').trim().slice(0, max) || null;

const checkedId = (value) => {
  if (!CLIENT_ID.test(String(value || ''))) throw new PosError(400, 'INVALID_ID', 'رقم الطلب غير صحيح');
  return String(value);
};

/** One line, whichever program wrote it. Web lines carry the product id before "_". */
function readLines(tab) {
  const items = typeof tab.items === 'string' ? JSON.parse(tab.items) : tab.items;
  return (Array.isArray(items) ? items : []).map((item) => {
    const qty = Number(item.qty) || 1;
    return {
      lineId: item.lineId || String(item.id),
      productId: item.productId || String(item.id).split('_')[0],
      variantId: item.variantId || null,
      name: item.name,
      price: Number(item.price) || 0,
      qty,
      sentQty: Math.min(Number(item.sentQty ?? (tab.kotPrintedAt ? qty : 0)), qty),
      modifiers: item.selectedModifiers || [],
      notes: item.itemNotes || '',
      categoryId: item.categoryId || null,
      priced: item.priced === true,
    };
  });
}

/** Written so the web cashier can still open the order. `priced` = the price is the server's own. */
const writeLines = (lines) => lines.map((line) => ({
  id: `${line.productId}_${line.lineId}`,
  lineId: line.lineId,
  productId: line.productId,
  variantId: line.variantId,
  name: line.name,
  price: line.price,
  qty: line.qty,
  sentQty: line.sentQty,
  selectedModifiers: line.modifiers,
  itemNotes: line.notes,
  categoryId: line.categoryId,
  priced: line.priced,
  images: [],
  sku: '',
  category: '',
  stock: 0,
  trackInventory: false,
}));

const toClient = (tab) => ({
  id: tab.id,
  version: tab.version,
  orderNo: tab.orderNo,
  tableName: tab.tableName,
  serviceType: tab.serviceType,
  customerName: tab.customerName,
  customerPhone: tab.customerPhone,
  customerAddress: tab.customerAddress,
  openedBy: tab.serverName || null,
  createdAt: tab.createdAt,
  total: Number(tab.total),
  lines: readLines(tab),
});

const fromResolved = (line, sentQty = 0) => ({
  lineId: line.lineId,
  productId: line.product.id,
  variantId: line.variant?.id || null,
  name: line.baseName,
  price: fromCents(line.unitCents),
  qty: line.quantity,
  sentQty,
  modifiers: line.modifiers.map((row) => ({
    id: row.id,
    name: row.name,
    additionalPrice: Number(row.additionalPrice),
    rawProductId: row.rawProductId || null,
    rawQuantity: row.rawQuantity == null ? null : Number(row.rawQuantity),
  })),
  notes: line.notes,
  categoryId: line.product.categoryId || null,
  priced: true,
});

const ticketLine = (line, qty) => ({
  name: line.name, qty, modifiers: line.modifiers.map((row) => row.name), notes: line.notes || '', categoryId: line.categoryId,
});
const buildTicket = (kind, id, tab, user, lines) => ({
  id,
  kind,
  orderNo: tab.orderNo,
  tableName: tab.tableName,
  serviceType: tab.serviceType,
  customerName: tab.customerName || null,
  by: cashierNameOf(user),
  at: new Date().toISOString(),
  lines,
});

/** 1, 2, 3… per register, starting over each day in Cairo. Holds the register row meanwhile. */
async function nextOrderNo(tx, registerId) {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const register = await tx.posRegister.update({ where: { id: registerId }, data: { lastSeenAt: new Date() } });
  const count = register.orderDay === day ? register.orderCount + 1 : 1;
  await tx.posRegister.update({ where: { id: registerId }, data: { orderDay: day, orderCount: count } });
  return `${register.code}-${count}`;
}

const listTabs = async (companyId) =>
  (await getSharedPrismaClient().cafeTableTab.findMany({
    where: { companyId, status: 'OPEN' }, orderBy: { createdAt: 'asc' },
  })).map(toClient);

const changed = (tab) => (tab.status === 'OPEN'
  ? new PosError(409, 'TAB_CHANGED', 'الطلب اتعدل من جهاز تاني', { tab: toClient(tab) })
  : new PosError(409, 'TAB_CLOSED', 'الطلب اتقفل من جهاز تاني'));

/** Remembers a change by its id, in the same transaction that makes it. */
const recordOp = (tx, companyId, opId) => (opId ? tx.posSyncOp.create({ data: { companyId, opId: checkedId(opId) } }) : null);

/** Changes the order only if nobody else did since `version`. */
async function writeTab(tx, tab, version, data) {
  const { count } = await tx.cafeTableTab.updateMany({
    where: { id: tab.id, companyId: tab.companyId, version, status: 'OPEN' },
    data: { ...data, version: { increment: 1 }, updatedAt: new Date() },
  });
  const now = await tx.cafeTableTab.findFirst({ where: { id: tab.id, companyId: tab.companyId } });
  if (!count) throw changed(now || { ...tab, status: 'CLOSED' });
  return now;
}

const totalsOf = (lines, settings, serviceType) => {
  const totals = computeTotals({
    lines: lines.map((line) => ({ unitCents: toCents(line.price), quantity: line.qty })),
    taxRate: Number(settings.taxRate),
    pricesIncludeTax: settings.pricesIncludeTax,
    serviceChargeRate: serviceType === 'DINE_IN' ? Number(settings.serviceChargeRate) : 0,
  });
  return { subtotal: fromCents(totals.subtotal), tax: fromCents(totals.tax), total: fromCents(totals.total) };
};

/** Lines the order already had keep the price and extras they were ordered with. */
async function mergeLines(prisma, { companyId, wanted, stored }) {
  if (!Array.isArray(wanted)) throw new PosError(400, 'EMPTY_CART', 'الطلب فاضي');
  const before = new Map(stored.map((line) => [line.lineId, line]));
  const fresh = [];
  const slots = wanted.map((line) => {
    const lineId = checkedId(line?.lineId);
    const qty = Number(line.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new PosError(400, 'INVALID_QUANTITY', 'الكمية غير صحيحة');
    const known = before.get(lineId);
    before.delete(lineId);
    if (known && qty < known.sentQty) {
      throw new PosError(409, 'ITEM_SENT', `${known.name} اتبعت للمطبخ، إلغاؤه بسبب`);
    }
    if (known?.priced) return { ...known, qty, notes: known.sentQty ? known.notes : text(line.notes, 500) || '' };
    fresh.push({
      lineId, productId: line.productId, variantId: line.variantId, qty, name: line.name, itemNotes: line.notes,
      selectedModifiers: (Array.isArray(line.modifierIds) ? line.modifierIds : []).map((id) => ({ id })),
    });
    return { lineId, sentQty: known?.sentQty || 0 };
  });
  const dropped = [...before.values()].find((line) => line.sentQty > 0);
  if (dropped) throw new PosError(409, 'ITEM_SENT', `${dropped.name} اتبعت للمطبخ، إلغاؤه بسبب`);
  if (new Set(slots.map((line) => line.lineId)).size !== slots.length) throw new PosError(400, 'INVALID_ID', 'صنف متكرر في الطلب');

  const resolved = new Map((fresh.length
    ? await resolveLines(prisma, { companyId, cart: fresh, offline: false, canManage: false, review: new Set() })
    : []).map((line) => [line.lineId, line]));
  return slots.map((line) => (line.priced ? line : fromResolved(resolved.get(line.lineId), line.sentQty)));
}

/** Creates or changes an order. With `ticketId`, also sends whatever the kitchen does not have yet. */
async function saveTab({ companyId, user, id: rawId, body = {} }) {
  const prisma = getSharedPrismaClient();
  const id = checkedId(rawId);
  const ticketId = body.ticketId ? checkedId(body.ticketId) : null;
  const serviceType = SERVICE_TYPES.includes(body.serviceType) ? body.serviceType : 'DINE_IN';
  const tableName = serviceType === 'DINE_IN' ? text(body.tableName, 60) : serviceType === 'DELIVERY' ? 'دليفري' : 'تيك أواي';
  if (!tableName) throw new PosError(400, 'TABLE_REQUIRED', 'اختار الطاولة');

  const existing = await prisma.cafeTableTab.findFirst({ where: { id, companyId } });
  // The same send again, after its answer was lost: the same ticket, not an empty one.
  if (ticketId && existing?.lastTicket?.id === ticketId) return { tab: toClient(existing), ticket: existing.lastTicket };
  const version = Number(body.version) || 0;
  if (existing && (existing.status !== 'OPEN' || existing.version !== version)) throw changed(existing);

  const settings = await getSettings(companyId);
  const register = await prisma.posRegister.findFirst({ where: { id: String(body.registerId || ''), companyId, isActive: true } });
  if (!register) throw new PosError(404, 'REGISTER_NOT_FOUND', 'الكاشير غير موجود أو متوقف');
  const lines = await mergeLines(prisma, { companyId, wanted: body.lines, stored: existing ? readLines(existing) : [] });
  if (!lines.length && !existing) throw new PosError(400, 'EMPTY_CART', 'الطلب فاضي');

  const details = {
    tableName,
    serviceType,
    customerName: text(body.customerName, 100),
    customerPhone: text(body.customerPhone, 30),
    customerAddress: text(body.customerAddress, 300),
  };
  try {
    return await prisma.$transaction(async (tx) => {
      await recordOp(tx, companyId, body.opId);
      const takesTable = serviceType === 'DINE_IN'
        && (!existing || existing.tableName !== tableName || existing.serviceType !== 'DINE_IN');
      if (takesTable) {
        // One at a time per company, so two waiters cannot open the same table together.
        await tx.posSettings.update({ where: { companyId }, data: { updatedAt: new Date() } });
        const busy = await tx.cafeTableTab.findFirst({
          where: { companyId, status: 'OPEN', serviceType: 'DINE_IN', tableName, id: { not: id } },
        });
        if (busy) throw new PosError(409, 'TABLE_BUSY', `${tableName} عليها طلب مفتوح`, { tab: toClient(busy) });
      }
      const tab = existing || await tx.cafeTableTab.create({
        data: { id, companyId, ...details, items: [], openedBy: user.id || null, serverName: cashierNameOf(user) },
      });
      const orderNo = tab.orderNo || await nextOrderNo(tx, register.id);
      const unsent = lines.filter((line) => line.qty > line.sentQty);
      const ticket = ticketId && unsent.length
        ? buildTicket('NEW', ticketId, { ...details, orderNo }, user, unsent.map((line) => ticketLine(line, line.qty - line.sentQty)))
        : null;
      const stored = ticket ? lines.map((line) => ({ ...line, sentQty: line.qty })) : lines;
      const saved = await writeTab(tx, tab, tab.version, {
        ...details,
        orderNo,
        items: writeLines(stored),
        ...totalsOf(stored, settings, serviceType),
        ...(ticket ? { lastTicket: ticket, kotPrintedAt: new Date() } : {}),
        ...(stored.length ? {} : { status: 'CANCELLED' }),
      });
      return { tab: toClient(saved), ticket };
    }, TX);
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    throw changed(await prisma.cafeTableTab.findFirst({ where: { id, companyId } }) || { status: 'CLOSED' });
  }
}

/** Takes back something the kitchen already has: with a reason, on record, and with a ticket saying so. */
async function voidLine({ companyId, user, canManage, id: rawId, body = {} }) {
  const prisma = getSharedPrismaClient();
  const id = checkedId(rawId);
  const ticketId = checkedId(body.ticketId);
  const settings = await getSettings(companyId);
  if (!canManage && !settings.cashierCanReturn) throw new PosError(403, 'VOID_NOT_ALLOWED', 'إلغاء صنف اتبعت للمطبخ محتاج صلاحية مدير');
  const reason = text(body.reason, 200);
  if (!reason) throw new PosError(400, 'REASON_REQUIRED', 'اكتب سبب الإلغاء');

  const tab = await prisma.cafeTableTab.findFirst({ where: { id, companyId } });
  if (!tab) throw new PosError(404, 'TAB_NOT_FOUND', 'الطلب غير موجود');
  if (tab.lastTicket?.id === ticketId) return { tab: toClient(tab), ticket: tab.lastTicket };
  if (tab.status !== 'OPEN' || tab.version !== Number(body.version)) throw changed(tab);
  const lines = readLines(tab);
  const line = lines.find((row) => row.lineId === body.lineId);
  const quantity = Number(body.quantity);
  if (!line || !Number.isInteger(quantity) || quantity < 1 || quantity > line.sentQty) {
    throw new PosError(400, 'INVALID_QUANTITY', 'كمية الإلغاء غير صحيحة');
  }
  const left = lines
    .map((row) => (row === line ? { ...row, qty: row.qty - quantity, sentQty: row.sentQty - quantity } : row))
    .filter((row) => row.qty > 0);
  const ticket = buildTicket('VOID', ticketId, tab, user, [{ ...ticketLine(line, quantity), notes: reason }]);

  return prisma.$transaction(async (tx) => {
    await recordOp(tx, companyId, body.opId);
    const saved = await writeTab(tx, tab, tab.version, {
      items: writeLines(left),
      ...totalsOf(left, settings, tab.serviceType),
      lastTicket: ticket,
      ...(left.length ? {} : { status: 'CANCELLED' }),
    });
    await tx.posVoid.create({
      data: {
        companyId, tabId: id, productId: line.productId, name: line.name, quantity,
        amount: fromCents(toCents(line.price) * quantity), reason, userId: user.id || null, userName: cashierNameOf(user),
      },
    });
    return { tab: toClient(saved), ticket };
  }, TX);
}

/** The part of an order being paid, as sale lines at the prices it was ordered with. */
async function linesToPay(prisma, { companyId, request }) {
  const tab = await prisma.cafeTableTab.findFirst({ where: { id: String(request.id || ''), companyId } });
  if (!tab) throw new PosError(404, 'TAB_NOT_FOUND', 'الطلب غير موجود');
  const stored = readLines(tab);
  // An order last saved by the web page has prices nobody checked: the device saves it once first.
  if (tab.status !== 'OPEN' || tab.version !== Number(request.version) || stored.some((line) => !line.priced)) throw changed(tab);

  const paid = new Map();
  for (const row of Array.isArray(request.lines) ? request.lines : []) {
    const line = stored.find((item) => item.lineId === row?.lineId);
    const qty = Number(row?.qty);
    if (!line || paid.has(line.lineId) || !Number.isInteger(qty) || qty < 1 || qty > line.qty) {
      throw new PosError(400, 'INVALID_QUANTITY', 'الكمية غير صحيحة');
    }
    paid.set(line.lineId, qty);
  }
  if (!paid.size) throw new PosError(400, 'EMPTY_CART', 'الطلب فاضي');

  const chosen = stored.filter((line) => paid.has(line.lineId));
  const products = new Map((await prisma.product.findMany({
    where: { companyId, id: { in: [...new Set(chosen.map((line) => line.productId))] } },
    include: { productVariants: true, recipes: { where: { isActive: true }, select: { id: true } } },
  })).map((product) => [product.id, product]));
  const lines = chosen.map((line) => {
    const product = products.get(line.productId) || null;
    return {
      lineId: line.lineId,
      product,
      variant: product?.productVariants.find((row) => row.id === line.variantId) || null,
      modifiers: line.modifiers,
      quantity: paid.get(line.lineId),
      unitCents: toCents(line.price),
      baseName: line.name,
      name: line.name + (line.modifiers.length ? ` (${line.modifiers.map((row) => row.name).join(', ')})` : ''),
      notes: line.notes,
    };
  });
  return { tab, stored, paid, lines };
}

/** Inside the sale: takes the paid part off the order, and closes it when nothing is left. */
async function settleTab(tx, { tab, stored, paid, settings }) {
  const unsent = [];
  const left = [];
  for (const line of stored) {
    const qty = paid.get(line.lineId) || 0;
    // What the kitchen already made is what is being paid first.
    const fresh = Math.max(0, qty - line.sentQty);
    if (fresh) unsent.push(ticketLine(line, fresh));
    if (line.qty > qty) left.push({ ...line, qty: line.qty - qty, sentQty: Math.max(0, line.sentQty - qty) });
  }
  await writeTab(tx, tab, tab.version, left.length
    ? { items: writeLines(left), ...totalsOf(left, settings, tab.serviceType) }
    : { status: 'CLOSED' });
  return unsent;
}

module.exports = {
  TX, SERVICE_TYPES, checkedId, text, readLines, writeLines, toClient, fromResolved, totalsOf, recordOp,
  listTabs, saveTab, voidLine, linesToPay, settleTab, nextOrderNo, buildTicket, ticketLine,
};
