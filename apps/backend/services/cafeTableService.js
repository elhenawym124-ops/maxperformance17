const { getSharedPrismaClient } = require('./sharedDatabase');

/**
 * Cloud-synchronized Table Tabs Service for Cafe & Restaurant Suite
 * Enables cross-device real-time sync for dine-in tables, takeaway tickets, and KOT fire.
 */

/**
 * MaxP Cashier shares these rows. A device cannot say that a price was checked, nor change what
 * the kitchen is known to have. A line not stored yet may have been printed before its table was
 * opened, so for that one the device is believed.
 */
function keepServerFields(items, stored) {
  const before = new Map((Array.isArray(stored?.items) ? stored.items : []).map((item) => [item.id, item]));
  return (Array.isArray(items) ? items : []).map(({ priced, sentQty, ...item }) => {
    const known = before.get(item.id);
    const claimed = Math.min(Math.max(0, Number(sentQty) || 0), Number(item.qty) || 0);
    return { ...item, sentQty: known ? Number(known.sentQty ?? (stored.kotPrintedAt ? known.qty : 0)) : claimed };
  });
}

async function listActiveTabs(companyId) {
  const prisma = getSharedPrismaClient();
  const tabs = await prisma.cafeTableTab.findMany({
    where: {
      companyId,
      status: 'OPEN'
    },
    orderBy: { updatedAt: 'desc' }
  });

  return tabs.map((tab) => ({
    id: tab.id,
    tableName: tab.tableName,
    tableNumber: tab.tableNumber,
    serverName: tab.serverName,
    serviceType: tab.serviceType,
    status: tab.status,
    items: typeof tab.items === 'string' ? JSON.parse(tab.items) : tab.items,
    subtotal: Number(tab.subtotal || 0),
    tax: Number(tab.tax || 0),
    total: Number(tab.total || 0),
    kotPrintedAt: tab.kotPrintedAt,
    customerName: tab.customerName,
    customerPhone: tab.customerPhone,
    openedBy: tab.openedBy,
    createdAt: tab.createdAt,
    updatedAt: tab.updatedAt
  }));
}

async function saveOrUpdateTab({
  companyId,
  tabId,
  tableName,
  tableNumber,
  serverName,
  serviceType = 'DINE_IN',
  items = [],
  subtotal = 0,
  tax = 0,
  total = 0,
  customerName,
  customerPhone,
  openedBy
}) {
  const prisma = getSharedPrismaClient();

  if (tabId) {
    const existing = await prisma.cafeTableTab.findFirst({
      where: { id: tabId, companyId }
    });

    if (existing) {
      return await prisma.cafeTableTab.update({
        where: { id: tabId },
        data: {
          tableName: tableName || existing.tableName,
          tableNumber: tableNumber !== undefined ? tableNumber : existing.tableNumber,
          serverName: serverName !== undefined ? serverName : existing.serverName,
          serviceType: serviceType || existing.serviceType,
          items: keepServerFields(items, existing),
          version: { increment: 1 },
          subtotal,
          tax,
          total,
          customerName: customerName !== undefined ? customerName : existing.customerName,
          customerPhone: customerPhone !== undefined ? customerPhone : existing.customerPhone,
          updatedAt: new Date()
        }
      });
    }
  }

  // Create new tab
  return await prisma.cafeTableTab.create({
    data: {
      companyId,
      tableName: tableName || 'طاولة جديدة',
      tableNumber,
      serverName,
      serviceType,
      status: 'OPEN',
      items: keepServerFields(items, null),
      subtotal,
      tax,
      total,
      customerName,
      customerPhone,
      openedBy
    }
  });
}

async function markKotFired(companyId, tabId) {
  const prisma = getSharedPrismaClient();
  const tab = await prisma.cafeTableTab.findFirst({ where: { id: tabId, companyId } });
  if (!tab) return { count: 0 };
  const items = (Array.isArray(tab.items) ? tab.items : []).map((item) => ({ ...item, sentQty: item.qty }));
  return await prisma.cafeTableTab.updateMany({
    where: { id: tabId, companyId, version: tab.version },
    data: { kotPrintedAt: new Date(), items, version: { increment: 1 } }
  });
}

async function closeTab(companyId, tabId) {
  const prisma = getSharedPrismaClient();
  return await prisma.cafeTableTab.updateMany({
    where: { id: tabId, companyId },
    data: { status: 'CLOSED' }
  });
}

async function deleteTab(companyId, tabId) {
  const prisma = getSharedPrismaClient();
  return await prisma.cafeTableTab.deleteMany({
    where: { id: tabId, companyId }
  });
}

module.exports = {
  listActiveTabs,
  saveOrUpdateTab,
  markKotFired,
  closeTab,
  deleteTab
};
