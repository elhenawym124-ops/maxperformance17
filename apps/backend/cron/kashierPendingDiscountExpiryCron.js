const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { safeParseJson } = require('../utils/orderDiscountUtils');
const {
  confirmOnlineOrderPayment,
  revokePendingOnlineDiscount,
  onlineAmountDue,
} = require('../services/onlineDiscountLifecycleService');

let isRunning = false;
let scheduledTask = null;

const PAID_GATEWAY_STATUSES = new Set(['SUCCESS', 'CAPTURED', 'PAID', 'APPROVED']);

async function runKashierPendingDiscountExpiry({
  prismaClient = null,
  kashierClient = null,
  expiryMinutes = Math.max(1, Number(process.env.KASHIER_DISCOUNT_EXPIRY_MINUTES || 60)),
  batchSize = 100,
} = {}) {
  if (isRunning) {
    return { skippedRun: true, scanned: 0, confirmed: 0, expired: 0, skipped: 0, failed: 0 };
  }
  isRunning = true;

  const stats = {
    scanned: 0,
    confirmed: 0,
    expired: 0,
    skipped: 0,
    failed: 0,
  };

  try {
    const prisma = prismaClient || getSharedPrismaClient();
    const now = new Date();
    const cutoff = new Date(now.getTime() - expiryMinutes * 60 * 1000);

    const candidates = await prisma.order.findMany({
      where: {
        paymentStatus: 'PENDING',
        discountStatus: 'PENDING',
        paymentMethod: { in: ['CREDIT_CARD', 'WALLET'] },
        onlineDiscountExpiresAt: { lte: now },
      },
      orderBy: { onlineDiscountExpiresAt: 'asc' },
      take: batchSize,
    });

    stats.scanned = candidates.length;

    for (const order of candidates) {
      try {
        const meta = safeParseJson(order.metadata, {});
        const sessionId = meta?.kashierSessionId;
        const hasManualWalletProof = Boolean(meta?.walletPaymentProof?.imageUrl);
        const walletMeta = meta?.walletDiscount && typeof meta.walletDiscount === 'object' ? meta.walletDiscount : null;
        const hasPendingOnlineDiscount =
          order.discountStatus === 'PENDING' ||
          meta?.discountStatus === 'PENDING' ||
          walletMeta?.status === 'PENDING' ||
          (Number(order.discount || 0) > 0 && Boolean(walletMeta));

        // Manual wallet transfer receipts are verified by staff, not Kashier gateway sessions
        if (hasManualWalletProof || !hasPendingOnlineDiscount) {
          stats.skipped += 1;
          continue;
        }

        if (sessionId) {
          const resolvedKashierClient = kashierClient || require('../services/kashierService');
          const liveCheck = await resolvedKashierClient.getSessionStatus(
            sessionId,
            order.companyId,
            meta?.kashierMode || null,
          );

          if (liveCheck?.success) {
            const liveStatus = String(liveCheck.status || '').toUpperCase();
            if (PAID_GATEWAY_STATUSES.has(liveStatus)) {
              const expectedPayable = onlineAmountDue(order, meta, { keepCancelledDiscount: true });
              const capturedAmt = Number(liveCheck.capturedAmount || 0);
              if (capturedAmt > 0 && expectedPayable > 0 && capturedAmt + 0.01 < expectedPayable) {
                stats.skipped += 1;
                continue;
              }
              const rawMethod = String(liveCheck.method || '').toLowerCase();
              const resolvedPaymentMethod = rawMethod.includes('wallet') ? 'WALLET' : 'CREDIT_CARD';
              const res = await confirmOnlineOrderPayment({
                prisma,
                orderId: order.id,
                companyId: order.companyId,
                sessionId,
                resolvedPaymentMethod,
                kashierPayment: {
                  transactionId: liveCheck.transactionId || null,
                  orderReference: liveCheck.orderReference || null,
                  kashierOrderId: sessionId,
                  status: liveStatus,
                  method: rawMethod || (resolvedPaymentMethod === 'WALLET' ? 'wallet' : 'card'),
                  amount: capturedAmt || expectedPayable,
                  currency: liveCheck.currency || order.currency || 'EGP',
                  transactionResponseMessage: 'Approved (Cron Recovery)',
                  confirmedAt: new Date().toISOString(),
                },
                source: 'CRON',
              });
              if (res?.found && !res?.alreadyCompleted) {
                stats.confirmed += 1;
              } else {
                stats.skipped += 1;
              }
              continue;
            }
          } else if (liveCheck?.isTransientError) {
            // Network/timeout/5xx error — fail-safe skip so we never revoke a paid customer's discount
            stats.skipped += 1;
            continue;
          }
        }

        const revokeRes = await revokePendingOnlineDiscount({
          prisma,
          orderId: order.id,
          companyId: order.companyId,
          reason: `انتهاء مهلة الدفع الإلكتروني (${expiryMinutes} دقيقة)`,
          triggeredBy: 'CRON',
          markPaymentFailed: true,
          notifyTeam: true,
        });

        if (revokeRes?.found && !revokeRes?.skipped) {
          stats.expired += 1;
        } else {
          stats.skipped += 1;
        }
      } catch (orderErr) {
        stats.failed += 1;
        console.error(`[KASHIER-EXPIRY-CRON] Error processing order ${order?.orderNumber || order?.id}:`, orderErr?.message);
      }
    }

    if (stats.scanned > 0) {
      console.log('[KASHIER-EXPIRY-CRON] Run summary:', JSON.stringify(stats));
    }
    return stats;
  } finally {
    isRunning = false;
  }
}

function startKashierPendingDiscountExpiryCron() {
  if (process.env.NODE_ENV === 'test' || process.env.KASHIER_EXPIRY_CRON === 'false') {
    return null;
  }
  if (scheduledTask) return scheduledTask;
  const cron = require('node-cron');
  scheduledTask = cron.schedule('*/5 * * * *', () => {
    runKashierPendingDiscountExpiry().catch((err) => {
      console.error('[KASHIER-EXPIRY-CRON] Unhandled cron error:', err?.message);
    });
  });
  return scheduledTask;
}

module.exports = {
  startKashierPendingDiscountExpiryCron,
  runKashierPendingDiscountExpiry,
};
