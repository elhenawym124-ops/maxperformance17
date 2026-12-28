/** Restaurant orders that were changed or paid while their device was offline. */
const { getSharedPrismaClient } = require('../sharedDatabase');
const { fromCents, toCents, PosError } = require('./posMoney');
const { resolveLines } = require('./posCart');
const { getSettings } = require('./posSettingsService');
const { cashierNameOf, offlineActor } = require('./posAccess');
const {
  TX, SERVICE_TYPES, checkedId, text, readLines, writeLines, toClient, fromResolved, totalsOf, recordOp,
} = require('./posTabService');

/** A line added offline. Its price counts as checked only when it is still the catalogue's. */
async function readOfflineLine(prisma, companyId, line) {
  const review = new Set();
  const [resolved] = await resolveLines(prisma, {
    companyId,
    offline: true,
    canManage: false,
    review,
    cart: [{
      lineId: checkedId(line?.lineId), productId: line.productId, variantId: line.variantId, qty: 1, price: line.price,
      name: line.name, itemNotes: line.notes, selectedModifiers: Array.isArray(line.modifiers) ? line.modifiers : [],
    }],
  });
  if (resolved.product && !review.size) return fromResolved(resolved);
  return {
    lineId: resolved.lineId,
    productId: String(line.productId || ''),
    variantId: line.variantId ? String(line.variantId) : null,
    name: text(line.name, 200) || 'صنف',
    price: fromCents(resolved.unitCents),
    modifiers: (Array.isArray(line.modifiers) ? line.modifiers : []).slice(0, 30)
      .map((row) => ({ id: String(row?.id || ''), name: text(row?.name, 100) || '', additionalPrice: Number(row?.additionalPrice) || 0 })),
    notes: text(line.notes, 500) || '',
    categoryId: line.categoryId ? String(line.categoryId) : null,
    priced: false,
  };
}

/**
 * What a device did to an order while it was offline, as differences: "two more of this,
 * one of that taken back". Added to whatever the order is now, so nobody's work is lost.
 */
async function syncTab({ companyId, user: sender, id: rawId, body = {} }) {
  const prisma = getSharedPrismaClient();
  const id = checkedId(rawId);
  const opId = checkedId(body.opId);
  const user = await offlineActor(companyId, sender, { ...body, offline: true });
  const done = async () => {
    const applied = await prisma.posSyncOp.findUnique({ where: { companyId_opId: { companyId, opId } } });
    if (!applied) return null;
    const now = await prisma.cafeTableTab.findFirst({ where: { id, companyId } });
    return { tab: now && now.status === 'OPEN' ? toClient(now) : null, merged: false };
  };
  const before = await done();
  if (before) return before;

  const settings = await getSettings(companyId);
  const details = body.details || {};
  const serviceType = SERVICE_TYPES.includes(details.serviceType) ? details.serviceType : 'DINE_IN';
  const openedAt = new Date(body.openedAt);
  const changes = [];
  for (const change of Array.isArray(body.changes) ? body.changes.slice(0, 500) : []) {
    const qty = Number(change?.qty);
    const sent = Number(change?.sent);
    if (!Number.isInteger(qty) || !Number.isInteger(sent) || Math.abs(qty) > 100000 || Math.abs(sent) > 100000) {
      throw new PosError(400, 'INVALID_QUANTITY', 'الكمية غير صحيحة');
    }
    changes.push({ line: await readOfflineLine(prisma, companyId, change.line), qty, sent });
  }
  const reasons = new Map((Array.isArray(body.voids) ? body.voids : []).map((row) => [row?.lineId, text(row?.reason, 200)]));

  const apply = () => prisma.$transaction(async (tx) => {
    await recordOp(tx, companyId, opId);
    const found = await tx.cafeTableTab.findFirst({ where: { id, companyId } });
    const fields = {
      tableName: text(details.tableName, 60) || 'طاولة',
      serviceType,
      customerName: text(details.customerName, 100),
      customerPhone: text(details.customerPhone, 30),
      customerAddress: text(details.customerAddress, 300),
    };
    const tab = found || await tx.cafeTableTab.create({
      data: {
        id, companyId, ...fields, items: [], openedBy: user.id || null, serverName: cashierNameOf(user),
        orderNo: text(body.orderNo, 20), ...(openedAt <= new Date() ? { createdAt: openedAt } : {}),
      },
    });
    // Paid elsewhere meanwhile: only what was added here is still owed, on a reopened order.
    const lines = tab.status === 'OPEN' ? readLines(tab) : [];
    const voids = [];
    for (const { line, qty, sent } of changes) {
      const known = lines.find((row) => row.lineId === line.lineId);
      if (known) {
        const kept = Math.max(0, known.sentQty + sent);
        if (kept < known.sentQty) voids.push({ line: known, quantity: known.sentQty - kept });
        known.qty = Math.max(0, known.qty + qty);
        known.sentQty = Math.min(kept, known.qty);
      } else if (qty > 0) lines.push({ ...line, qty, sentQty: Math.min(Math.max(0, sent), qty) });
    }
    const left = lines.filter((line) => line.qty > 0);
    const merged = Boolean(found) && found.version !== Number(body.baseVersion);
    if (tab.status !== 'OPEN' && !left.length) return { tab: null, merged: true };
    const { count } = await tx.cafeTableTab.updateMany({
      where: { id, companyId, version: tab.version },
      data: {
        // Someone else's move or customer change is not undone by an older one.
        ...(merged ? {} : fields),
        items: writeLines(left),
        ...totalsOf(left, settings, merged ? tab.serviceType : serviceType),
        ...(left.some((line) => line.sentQty) && !tab.kotPrintedAt ? { kotPrintedAt: new Date() } : {}),
        status: left.length ? 'OPEN' : 'CANCELLED',
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    if (!count) throw new PosError(409, 'TRY_AGAIN', 'الطلب بيتعدل من جهاز تاني');
    if (voids.length) {
      await tx.posVoid.createMany({
        data: voids.map(({ line, quantity }) => ({
          companyId, tabId: id, productId: line.productId, name: line.name, quantity,
          amount: fromCents(toCents(line.price) * quantity), reason: reasons.get(line.lineId) || 'من غير سبب (من غير نت)',
          userId: user.id || null, userName: cashierNameOf(user),
        })),
      });
    }
    const saved = await tx.cafeTableTab.findFirst({ where: { id, companyId } });
    return { tab: left.length ? toClient(saved) : null, merged };
  }, TX);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await apply();
    } catch (error) {
      if (error.code === 'P2002') {
        const other = await done();
        if (other) return other;
      }
      if (attempt >= 5 || !['P2002', 'TRY_AGAIN'].includes(error.code)) throw error;
    }
  }
}

/** An order paid offline: takes the paid part off whatever is there. False when it was not all there. */
async function settleOffline(tx, { companyId, request, settings }) {
  const paid = new Map((Array.isArray(request?.lines) ? request.lines : []).map((row) => [row?.lineId, Number(row?.qty) || 0]));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const tab = await tx.cafeTableTab.findFirst({ where: { id: String(request?.id || ''), companyId, status: 'OPEN' } });
    if (!tab) return false;
    const stored = readLines(tab);
    const complete = [...paid].every(([lineId, qty]) => (stored.find((line) => line.lineId === lineId)?.qty || 0) >= qty);
    const left = stored.map((line) => {
      const qty = paid.get(line.lineId) || 0;
      return { ...line, qty: Math.max(0, line.qty - qty), sentQty: Math.max(0, line.sentQty - qty) };
    }).filter((line) => line.qty > 0);
    const { count } = await tx.cafeTableTab.updateMany({
      where: { id: tab.id, companyId, version: tab.version, status: 'OPEN' },
      data: {
        ...(left.length ? { items: writeLines(left), ...totalsOf(left, settings, tab.serviceType) } : { status: 'CLOSED' }),
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    if (count) return complete;
  }
  return false;
}

module.exports = { syncTab, settleOffline };
