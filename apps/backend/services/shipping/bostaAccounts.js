/** Which Bosta account answers for a parcel. See carrierAccounts.js. */
const { loadCarrierAccounts } = require('./carrierAccounts');

const PROVIDER_KEY = 'BOSTA';

/**
 * Bosta client for a parcel already shipped, named by its shipment row or by its Bosta id or
 * tracking number. Null `apiKey` means the default account, as with a single one.
 */
async function bostaServiceForShipped(prisma, { companyId, shipment = null, code = null, apiKey = null }) {
  const BostaService = require('../bostaService');
  const { multi, accounts, primaryAccount } = await loadCarrierAccounts(prisma, companyId, PROVIDER_KEY);
  if (!multi) return new BostaService(apiKey, companyId);

  let holderId = shipment?.shippingCompanyId || null;
  if (!holderId && code) {
    const row = await prisma.shipment.findFirst({
      where: {
        companyId,
        carrierType: PROVIDER_KEY,
        OR: [{ trackingNumber: String(code) }, { externalShipmentId: String(code) }],
      },
      orderBy: { createdAt: 'desc' },
      select: { shippingCompanyId: true },
    });
    holderId = row?.shippingCompanyId || null;
  }
  // A parcel that names no account was shipped before the second one existed.
  const account = accounts.find((item) => item.id === holderId) || primaryAccount;
  return new BostaService(account.apiKey, companyId);
}

/** A cancelled parcel must not move an order that was shipped again on another account. */
async function isReplacedBostaParcel(prisma, shipment) {
  if (!shipment?.orderId || String(shipment.status || '').toUpperCase() !== 'CANCELLED') return false;
  const { multi } = await loadCarrierAccounts(prisma, shipment.companyId, PROVIDER_KEY);
  if (!multi) return false;
  const newer = await prisma.shipment.findFirst({
    where: {
      companyId: shipment.companyId,
      orderId: shipment.orderId,
      id: { not: shipment.id },
      status: { notIn: ['CANCELLED', 'FAILED'] },
      createdAt: { gt: shipment.createdAt },
    },
    select: { id: true },
  });
  return Boolean(newer);
}

module.exports = { bostaServiceForShipped, isReplacedBostaParcel };
