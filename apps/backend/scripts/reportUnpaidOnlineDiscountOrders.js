/**
 * Read-Only Audit Script: Unpaid Online Payment Orders with Discount > 0
 *
 * Strictly READ-ONLY: performs zero DB writes (no create/update/delete).
 * Detects affected orders using canonical DB columns rather than fragile metadata filters:
 *   - companyId (mandatory, fail-closed)
 *   - paymentMethod IN ('CREDIT_CARD', 'WALLET')
 *   - paymentStatus IN ('PENDING', 'FAILED')  (i.e. paymentStatus !== 'COMPLETED')
 *   - discount > 0
 *   - createdAt window (--days=30 by default, or --from / --to)
 *
 * Usage:
 *   node scripts/reportUnpaidOnlineDiscountOrders.js --company-id=cmleybpf70028juo2wwpmp8rt --days=30
 *   node scripts/reportUnpaidOnlineDiscountOrders.js --company-id=cmleybpf70028juo2wwpmp8rt --from=2026-11-01 --to=2026-12-01 --out=./reports
 *   node scripts/reportUnpaidOnlineDiscountOrders.js --company-id=cmleybpf70028juo2wwpmp8rt --days=30 --check-kashier
 */

const fs = require('fs');
const path = require('path');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const ONLINE_PAYMENT_METHODS = ['CREDIT_CARD', 'WALLET'];
const UNPAID_PAYMENT_STATUSES = ['PENDING', 'FAILED'];
const CANCELLED_OR_RETURNED_STATUSES = new Set([
  'CANCELLED',
  'RETURNED',
  'REFUNDED',
  'DUPLICATE_ORDER',
  'TRASH',
  'PARTIALLY_RETURNED',
]);
const DISPATCHED_OR_DELIVERED_STATUSES = new Set([
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'PARTIALLY_DELIVERED',
]);

function round2(val) {
  return Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;
}

function safeParseJson(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function csvEscape(val) {
  const str = String(val ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function maskPhone(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw) return '';
  if (/\*{3,}/.test(raw)) return raw;
  if (raw.length <= 4) return '****';
  if (raw.length <= 8) return `${raw.slice(0, 2)}****${raw.slice(-2)}`;
  return `${raw.slice(0, 3)}****${raw.slice(-4)}`;
}

function parseCliArgs(argv) {
  const opts = {
    companyId: null,
    days: 30,
    from: null,
    to: null,
    out: null,
    checkKashier: false,
  };

  for (const arg of argv) {
    if (arg.startsWith('--company-id=')) {
      opts.companyId = arg.slice('--company-id='.length).trim();
    } else if (arg.startsWith('--days=')) {
      const parsed = Number(arg.slice('--days='.length));
      if (Number.isFinite(parsed) && parsed > 0) opts.days = parsed;
    } else if (arg.startsWith('--from=')) {
      opts.from = new Date(arg.slice('--from='.length).trim());
    } else if (arg.startsWith('--to=')) {
      opts.to = new Date(arg.slice('--to='.length).trim());
    } else if (arg.startsWith('--out=')) {
      opts.out = arg.slice('--out='.length).trim();
    } else if (arg === '--check-kashier') {
      opts.checkKashier = true;
    }
  }
  return opts;
}

function classifyOrderBucket(order, kashierLiveStatus) {
  const liveUpper = String(kashierLiveStatus || '').toUpperCase();
  if (['SUCCESS', 'CAPTURED', 'PAID', 'APPROVED'].includes(liveUpper)) {
    return 'A_PAID_MISSING_WEBHOOK';
  }
  if (CANCELLED_OR_RETURNED_STATUSES.has(String(order.status || '').toUpperCase())) {
    return 'D_CANCELLED_OR_RETURNED';
  }
  if (DISPATCHED_OR_DELIVERED_STATUSES.has(String(order.status || '').toUpperCase())) {
    return 'C_SHIPPED_OR_DELIVERED';
  }
  return 'B_OPEN_NOT_SHIPPED';
}

async function generateUnpaidOnlineDiscountReport({
  companyId,
  days = 30,
  from = null,
  to = null,
  checkKashier = false,
  prismaClient = null,
  kashierClient = null,
} = {}) {
  if (!companyId) {
    throw new Error('companyId is required (--company-id=<id>) — fail-closed tenant isolation');
  }

  const prisma = prismaClient || getSharedPrismaClient();
  const endDate = to instanceof Date && !Number.isNaN(to.getTime()) ? to : new Date();
  const startDate =
    from instanceof Date && !Number.isNaN(from.getTime())
      ? from
      : new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

  const orders = await prisma.order.findMany({
    where: {
      companyId,
      paymentMethod: { in: ONLINE_PAYMENT_METHODS },
      paymentStatus: { in: UNPAID_PAYMENT_STATUSES },
      discount: { gt: 0 },
      createdAt: {
        gte: startDate,
        lte: endDate,
      },
    },
    select: {
      id: true,
      orderNumber: true,
      companyId: true,
      status: true,
      paymentMethod: true,
      paymentStatus: true,
      subtotal: true,
      shipping: true,
      tax: true,
      discount: true,
      total: true,
      customerName: true,
      customerPhone: true,
      turboTrackingNumber: true,
      createdAt: true,
      metadata: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const rows = [];
  const summary = {
    companyId,
    window: { from: startDate.toISOString(), to: endDate.toISOString() },
    totalOrders: 0,
    totalUnearnedDiscountEgp: 0,
    buckets: {
      A_PAID_MISSING_WEBHOOK: { count: 0, discountEgp: 0 },
      B_OPEN_NOT_SHIPPED: { count: 0, discountEgp: 0 },
      C_SHIPPED_OR_DELIVERED: { count: 0, discountEgp: 0 },
      D_CANCELLED_OR_RETURNED: { count: 0, discountEgp: 0 },
    },
  };

  for (const order of orders) {
    const meta = safeParseJson(order.metadata, {});
    const subtotal = round2(order.subtotal);
    const shipping = round2(order.shipping);
    const tax = round2(order.tax);
    const discount = round2(order.discount);
    const total = round2(order.total);
    const expectedFullTotal = round2(subtotal + shipping + tax);
    const kashierSessionId = meta.kashierSessionId || '';
    const kashierMode = meta.kashierMode || '';
    const hasWalletProof = Boolean(meta.walletPaymentProof?.imageUrl);

    let kashierLiveStatus = 'NOT_CHECKED';
    if (checkKashier && kashierSessionId) {
      const resolvedKashierClient = kashierClient || require('../services/kashierService');
      if (typeof resolvedKashierClient?.getSessionStatus === 'function') {
        try {
          const res = await resolvedKashierClient.getSessionStatus(kashierSessionId, companyId);
          kashierLiveStatus = res?.success ? String(res.status || 'UNKNOWN') : `ERR:${res?.error || 'FAILED'}`;
        } catch (err) {
          kashierLiveStatus = `ERR:${err?.message || 'EXCEPTION'}`;
        }
      }
    }

    const bucket = classifyOrderBucket(order, kashierLiveStatus);
    summary.totalOrders += 1;
    summary.totalUnearnedDiscountEgp = round2(summary.totalUnearnedDiscountEgp + discount);
    summary.buckets[bucket].count += 1;
    summary.buckets[bucket].discountEgp = round2(summary.buckets[bucket].discountEgp + discount);

    rows.push({
      bucket,
      orderNumber: order.orderNumber,
      orderId: order.id,
      createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : '',
      orderStatus: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      customerName: order.customerName || '',
      customerPhone: maskPhone(order.customerPhone),
      subtotal,
      shipping,
      tax,
      discount,
      total,
      expectedFullTotal,
      discountDiffFromFullTotal: round2(expectedFullTotal - total),
      discountReason: meta.discountReason || '',
      discountApprovalStatus: meta.discountApprovalStatus || '',
      needsDiscountApproval: Boolean(meta.needsDiscountApproval),
      walletDiscountPercent: meta.walletDiscount?.percent ?? '',
      walletDiscountAmount: meta.walletDiscount?.discountAmount ?? '',
      kashierSessionId,
      kashierMode,
      hasWalletProof,
      kashierLiveStatus,
      turboTrackingNumber: order.turboTrackingNumber || '',
    });
  }

  return { summary, rows };
}

function buildCsv(rows) {
  const headers = [
    'bucket',
    'orderNumber',
    'orderId',
    'createdAt',
    'orderStatus',
    'paymentMethod',
    'paymentStatus',
    'customerName',
    'customerPhone',
    'subtotal',
    'shipping',
    'tax',
    'discount',
    'total',
    'expectedFullTotal',
    'discountDiffFromFullTotal',
    'discountReason',
    'discountApprovalStatus',
    'needsDiscountApproval',
    'walletDiscountPercent',
    'walletDiscountAmount',
    'kashierSessionId',
    'kashierMode',
    'hasWalletProof',
    'kashierLiveStatus',
    'turboTrackingNumber',
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(
      headers
        .map((h) => csvEscape(h === 'customerPhone' ? maskPhone(row[h]) : row[h]))
        .join(','),
    );
  }
  return lines.join('\n');
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const { summary, rows } = await generateUnpaidOnlineDiscountReport(opts);
  const csv = buildCsv(rows);

  if (opts.out) {
    fs.mkdirSync(opts.out, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    const csvPath = path.join(opts.out, `swan-unpaid-online-discount-${stamp}.csv`);
    const summaryPath = path.join(opts.out, `swan-unpaid-online-discount-${stamp}.json`);
    fs.writeFileSync(csvPath, csv, 'utf8');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`[READ-ONLY REPORT] Wrote CSV: ${csvPath}`);
    console.log(`[READ-ONLY REPORT] Wrote Summary: ${summaryPath}`);
  } else {
    console.log('=== SUMMARY ===');
    console.log(JSON.stringify(summary, null, 2));
    console.log('=== CSV ===');
    console.log(csv);
  }
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[READ-ONLY REPORT] Failed:', err.message);
      process.exit(1);
    });
}

module.exports = {
  ONLINE_PAYMENT_METHODS,
  UNPAID_PAYMENT_STATUSES,
  classifyOrderBucket,
  generateUnpaidOnlineDiscountReport,
  buildCsv,
  maskPhone,
  parseCliArgs,
};
