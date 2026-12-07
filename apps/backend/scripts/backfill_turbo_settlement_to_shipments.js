/**
 * Backfill legacy Turbo settlement state onto the canonical Shipment rows.
 *
 * Why: Turbo shipments used to be settled by writing `turboMetadata.settlementStatus`
 * on the Order. Shipments that also have a Shipment row therefore show two different
 * states for the same shipment (Order = SETTLED, Shipment = PENDING), and the orders
 * appear twice on /shipping-settlement before the dedupe filter hides the duplicate.
 *
 * This script copies that legacy state onto the Shipment row so the Shipment stays the
 * single source of truth. It never un-settles anything and is safe to run repeatedly.
 *
 * Usage (production server, from /var/www/backend2):
 *   node scripts/backfill_turbo_settlement_to_shipments.js                 # dry run
 *   node scripts/backfill_turbo_settlement_to_shipments.js --apply         # write
 *   node scripts/backfill_turbo_settlement_to_shipments.js --companyId=xxx # scope to one tenant
 */
const path = require('path');
const { PrismaClient } = require('../prisma/generated/postgresql_v2');

require('dotenv').config({ path: path.join(__dirname, '..', '.env.production'), quiet: true });
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.POSTGRES_URL || process.env.DATABASE_URL } },
  log: ['error'],
});

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const companyArg = args.find((arg) => arg.startsWith('--companyId='));
const COMPANY_ID = companyArg ? companyArg.split('=')[1] : null;

const parseMeta = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

const main = async () => {
  const where = { turboMetadata: { not: null } };
  if (COMPANY_ID) where.companyId = COMPANY_ID;

  const orders = await prisma.order.findMany({
    where,
    select: {
      id: true,
      companyId: true,
      turboMetadata: true,
      shipments: { select: { id: true, settlementStatus: true, carrierType: true } },
    },
  });

  let legacySettled = 0;
  let alreadyOnShipment = 0;
  let withoutShipment = 0;
  let pendingShipments = 0;
  let migrated = 0;

  for (const order of orders) {
    const meta = parseMeta(order.turboMetadata);
    if (meta.settlementStatus !== 'SETTLED') continue;
    legacySettled += 1;

    const shipments = (order.shipments || []).filter((s) => s.carrierType !== 'INTERNAL_COURIER');
    if (shipments.length === 0) {
      withoutShipment += 1;
      continue;
    }

    const pending = shipments.filter((s) => s.settlementStatus !== 'SETTLED');
    if (pending.length === 0) {
      alreadyOnShipment += 1;
      continue;
    }

    pendingShipments += pending.length;
    if (!APPLY) continue;

    const settledAt = meta.settledAt ? new Date(meta.settledAt) : new Date();
    const result = await prisma.shipment.updateMany({
      where: { id: { in: pending.map((s) => s.id) } },
      data: {
        settlementStatus: 'SETTLED',
        settledAt: Number.isNaN(settledAt.getTime()) ? new Date() : settledAt,
        settledBy: meta.settledBy || null,
      },
    });
    migrated += result.count;
  }

  console.log(`mode: ${APPLY ? 'APPLY (write)' : 'DRY RUN'}`);
  if (COMPANY_ID) console.log(`company: ${COMPANY_ID}`);
  console.log(`orders scanned            : ${orders.length}`);
  console.log(`legacy SETTLED orders      : ${legacySettled}`);
  console.log(`  already settled on Shipment : ${alreadyOnShipment}`);
  console.log(`  no Shipment row (kept as is) : ${withoutShipment}`);
  console.log(`  shipments to settle        : ${pendingShipments}`);
  if (APPLY) console.log(`  shipments updated          : ${migrated}`);
  else console.log('nothing written — rerun with --apply to persist');
};

main()
  .catch((error) => {
    console.error('backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
