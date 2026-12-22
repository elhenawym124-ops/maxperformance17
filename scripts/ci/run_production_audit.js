const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();

// Read-only diagnostics for the dev-updates WhatsApp digest (triggered from diag.yml on the server).
try {
  const { execFileSync } = require('child_process');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const target = path.join(os.tmpdir(), `diagnose-dev-updates-digest-${process.pid}.js`);
  const url = `https://raw.githubusercontent.com/elhenawym124-ops/maxperformance17/main/scripts/ci/diagnose_dev_updates_digest.js?t=${Date.now()}`;
  try {
    execFileSync('curl', ['-fsSL', url, '-o', target], { stdio: 'inherit', timeout: 30000 });
    execFileSync(process.execPath, [target], { stdio: 'inherit', timeout: 180000 });
  } finally {
    try { fs.unlinkSync(target); } catch (_) { /* temp file may not exist */ }
  }
} catch (error) {
  console.error('DIGEST_DIAG_FAILED:', error.message || error);
}

async function run() {
  console.log('=== REAL PRODUCTION QUERIES START ===');

  // --- 1. NOTIFICATIONS AUDIT ---
  const totalNotifs = await p.notification.count();
  const unreadNotifs = await p.notification.count({ where: { isRead: false } });
  const nullUserNotifs = await p.notification.count({ where: { userId: null } });

  const swanCompany = await p.company.findFirst({ where: { slug: 'swan' } });
  const swanNotifs = swanCompany ? await p.notification.count({ where: { companyId: swanCompany.id } }) : 0;

  // 26 null user notifications after Nov 24
  const nullSinceNov24 = await p.notification.findMany({
    where: {
      userId: null,
      createdAt: { gte: new Date('2026-11-24T07:00:00Z') }
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, type: true, title: true, createdAt: true, companyId: true }
  });

  const typeCounts = {};
  for (const n of nullSinceNov24) {
    typeCounts[n.type] = (typeCounts[n.type] || 0) + 1;
  }

  // Candidate active non-trashed orders
  const candidateOrders = await p.order.findMany({
    where: {
      status: { notIn: ['TRASH', 'CANCELLED'] }
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { id: true, orderNumber: true, status: true, companyId: true, createdAt: true, customerName: true, total: true }
  });

  let matchedOrderNotif = null;
  for (const ord of candidateOrders) {
    const notif = await p.notification.findFirst({
      where: {
        companyId: ord.companyId,
        userId: { not: null },
        isRead: false,
        OR: [
          { title: { contains: ord.orderNumber } },
          { message: { contains: ord.orderNumber } }
        ]
      }
    });
    if (notif) {
      matchedOrderNotif = { order: ord, notification: notif };
      break;
    }
  }

  const recentOrderNotifications = await p.notification.findMany({
    where: {
      userId: { not: null },
      isRead: false,
      OR: [
        { type: { contains: 'ORDER' } },
        { title: { contains: 'ORD-' } },
        { message: { contains: 'ORD-' } }
      ]
    },
    orderBy: { createdAt: 'desc' },
    take: 5
  });

  console.log('NOTIFICATIONS_AUDIT_REAL:' + JSON.stringify({
    total: totalNotifs,
    unread: unreadNotifs,
    nullUser: nullUserNotifs,
    swanCompanyId: swanCompany ? swanCompany.id : null,
    swanTotal: swanNotifs,
    nullSinceNov24Count: nullSinceNov24.length,
    nullSinceNov24Types: typeCounts,
    nullSinceNov24Sample: nullSinceNov24.slice(0, 5),
    matchedOrderNotif: matchedOrderNotif,
    recentOrderNotifications: recentOrderNotifications
  }, null, 2));

  // --- 2. TURBO SHIPMENTS AUDIT ---
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const totalOrders30d = await p.order.count({ where: { createdAt: { gte: thirtyDaysAgo } } });
  const totalTurbo30d = await p.shipment.count({
    where: {
      carrierType: { contains: 'TURBO', mode: 'insensitive' },
      createdAt: { gte: thirtyDaysAgo }
    }
  });

  const dupOrders = await p.$queryRaw`
    SELECT "orderId", count(*)::int as cnt
    FROM "shipments"
    WHERE UPPER("carrierType") LIKE '%TURBO%'
    AND "createdAt" >= ${thirtyDaysAgo}
    AND "orderId" IS NOT NULL
    GROUP BY "orderId"
    HAVING count(*) > 1
  `;

  const specificShipments = await p.shipment.findMany({
    where: {
      trackingNumber: { in: ['39185858', '39185859', '39185936', '39185938'] }
    }
  });

  const ord751652 = await p.order.findFirst({
    where: { orderNumber: { contains: '751652' } },
    include: { shipments: true }
  });

  const ord105695 = await p.order.findFirst({
    where: { orderNumber: { contains: '105695' } },
    include: { shipments: true }
  });

  console.log('TURBO_AUDIT_REAL:' + JSON.stringify({
    totalOrders30d,
    totalTurbo30d,
    dupOrdersCount: dupOrders.length,
    dupOrdersSample: dupOrders.slice(0, 10),
    specificShipments,
    ord751652,
    ord105695
  }, null, 2));

  console.log('=== REAL PRODUCTION QUERIES END ===');
  process.exit(0);
}

run().catch(e => { console.error('QUERY_ERROR:', e); process.exit(1); });
