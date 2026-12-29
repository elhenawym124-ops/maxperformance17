/**
 * Shared helpers for Turbo Ticket & Shipment Conversation controllers:
 * tenant-isolated company resolution and MaxP order matching.
 */
const { getSharedPrismaClient, safeQuery } = require('../../services/sharedDatabase');
const { loadTurboAccounts } = require('../../services/turbo/turboAccounts');

const isTurboConfigError = (error) => {
  const msg = String(error?.message || '');
  return (
    msg.includes('Turbo is not enabled') ||
    msg.includes('not configured') ||
    msg.includes('غير مفعّلة') ||
    msg.includes('غير مفعلة') ||
    msg.includes('مفتاح API') ||
    msg.includes('إعدادات Turbo')
  );
};

const resolveCompanyId = (req) => {
  return (
    req.user?.companyId ||
    req.headers['x-company-id'] ||
    req.headers['X-Company-Id'] ||
    req.query?.companyId ||
    req.companyId ||
    null
  );
};

// 🔒 Tenant Isolation: تُقرأ بيانات Turbo من الشركة النشطة فقط (req.user.companyId)
const resolveAccessibleTurboCompanies = async (req) => {
  const prisma = getSharedPrismaClient();
  const activeCompanyId = req.user?.companyId || req.companyId || resolveCompanyId(req);
  if (!activeCompanyId) return [];

  const companies = await safeQuery(
    () =>
      prisma.company.findMany({
        where: {
          id: activeCompanyId,
          turboApiKey: { not: null },
          turboMainClientCode: { not: null },
        },
        select: {
          id: true,
          name: true,
          turboApiKey: true,
          turboMainClientCode: true,
        },
        take: 1,
      }),
    2
  ).catch(() => []);

  if (!Array.isArray(companies) || companies.length === 0) return [];

  // Several Turbo accounts in one company: one entry each, `id` stays the company.
  const { multi, accounts } = await loadTurboAccounts(prisma, activeCompanyId);
  if (!multi) return companies;
  return [...accounts]
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((account) => ({
      id: activeCompanyId,
      name: account.name,
      turboMainClientCode: account.mainClientCode,
      account,
    }));
};

/** Id shown to the client for an entry: the company, or the account when there are several. */
const entryId = (entry) => entry.account?.id || entry.id;
const isCurrentEntry = (entry, companyId) => (entry.account ? entry.account.isDefault : entry.id === companyId);

/**
 * Batch-match Turbo shipment/ticket codes to MaxP orders for list rows.
 */
async function buildMatchedOrderSummaryMap(codesList, companyIds) {
  const orderMap = new Map();
  if (!Array.isArray(codesList) || codesList.length === 0 || !Array.isArray(companyIds) || companyIds.length === 0) {
    return orderMap;
  }

  const prisma = getSharedPrismaClient();
  const matchedOrders = await safeQuery(
    () =>
      prisma.order.findMany({
        where: {
          companyId: { in: companyIds },
          OR: [
            { turboTrackingNumber: { in: codesList } },
            { turboShipmentId: { in: codesList } },
            { orderNumber: { in: codesList } },
          ],
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          turboShipmentStatus: true,
          turboTrackingNumber: true,
          turboShipmentId: true,
          customerName: true,
        },
      }),
    2
  ).catch(() => []);

  matchedOrders.forEach((ord) => {
    if (ord.turboTrackingNumber) orderMap.set(String(ord.turboTrackingNumber).trim(), ord);
    if (ord.turboShipmentId) orderMap.set(String(ord.turboShipmentId).trim(), ord);
    if (ord.orderNumber) orderMap.set(String(ord.orderNumber).trim(), ord);
  });

  return orderMap;
}

/**
 * Format full order details for the Turbo chat order sidebar.
 */
async function findMatchedOrderDetail(codeCandidates, companyId) {
  const cleanCodes = (codeCandidates || []).filter(Boolean).map((c) => String(c).trim());
  if (cleanCodes.length === 0 || !companyId) return null;

  const prisma = getSharedPrismaClient();
  const matchedOrder = await safeQuery(
    () =>
      prisma.order.findFirst({
        where: {
          companyId,
          OR: [
            { turboTrackingNumber: { in: cleanCodes } },
            { turboShipmentId: { in: cleanCodes } },
            { orderNumber: { in: cleanCodes } },
          ],
        },
        include: {
          customer: true,
          orderItems: {
            include: {
              product: { select: { id: true, name: true, images: true, sku: true } },
              productVariant: { select: { id: true, name: true, sku: true } },
            },
          },
        },
      }),
    2
  ).catch(() => null);

  if (!matchedOrder) return null;

  let formattedAddress =
    matchedOrder.shippingAddress ||
    matchedOrder.customerAddress ||
    matchedOrder.customer?.address ||
    '';
  if (typeof formattedAddress === 'string' && formattedAddress.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(formattedAddress);
      formattedAddress = [parsed.address, parsed.area, parsed.city, parsed.governorate]
        .filter(Boolean)
        .join(' - ');
    } catch {
      // keep raw string
    }
  }

  return {
    id: matchedOrder.id,
    orderNumber: matchedOrder.orderNumber,
    status: matchedOrder.status,
    turboStatus: matchedOrder.turboShipmentStatus || matchedOrder.shippingStatus || null,
    turboTrackingNumber: matchedOrder.turboTrackingNumber || null,
    turboShipmentId: matchedOrder.turboShipmentId || null,
    turboCaptainName: matchedOrder.turboCaptainName || null,
    turboCaptainPhone: matchedOrder.turboCaptainPhone || null,
    customer: {
      name:
        matchedOrder.customerName ||
        matchedOrder.customer?.name ||
        `${matchedOrder.customer?.firstName || ''} ${matchedOrder.customer?.lastName || ''}`.trim(),
      phone: matchedOrder.customerPhone || matchedOrder.customer?.phone || '',
      address: formattedAddress,
      city: matchedOrder.city || matchedOrder.customer?.city || '',
      governorate: matchedOrder.governorate || matchedOrder.customer?.governorate || '',
    },
    items: (matchedOrder.orderItems || []).map((item) => ({
      id: item.id,
      productName: item.productName || item.product?.name || 'منتج',
      variantName: item.variantName || item.productVariant?.name || null,
      quantity: item.quantity,
      unitPrice: Number(item.price || item.unitPrice || 0),
      total: Number(item.total || (item.quantity || 1) * (item.price || 0)),
    })),
    financials: {
      subtotal: Number(matchedOrder.subtotal || matchedOrder.subTotal || 0),
      shippingFee: Number(matchedOrder.shippingFee || matchedOrder.shippingCost || 0),
      discount: Number(matchedOrder.discount || 0),
      total: Number(matchedOrder.total || matchedOrder.totalAmount || 0),
    },
    total: Number(matchedOrder.total || matchedOrder.totalAmount || 0),
    createdAt: matchedOrder.createdAt,
  };
}

module.exports = {
  isTurboConfigError,
  resolveCompanyId,
  resolveAccessibleTurboCompanies,
  entryId,
  isCurrentEntry,
  buildMatchedOrderSummaryMap,
  findMatchedOrderDetail,
};
