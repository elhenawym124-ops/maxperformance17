const {
  safeParseJson,
  buildCompositeDiscountReason,
  resolveDiscountApproval,
  DISCOUNT_SOURCE,
  PAID_PAYMENT_STATUSES,
} = require('../utils/orderDiscountUtils');
const { logOrderEvent, ORDER_EVENT_ACTIONS } = require('./orderEventLogger');
const { ONLINE_PAYMENT } = require('./orderConfirmationSource');

const TERMINAL_ORDER_STATUSES = [
  'CANCELLED',
  'CANCELED',
  'REFUNDED',
  'DELIVERED',
  'EXCHANGED',
  'RETURNED',
  'COMPLETED',
  'FAILED',
];

const CONFIRMABLE_ORDER_STATUSES = ['PENDING', 'PENDING_APPROVAL'];

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * What is left to pay online: the total, or the discounted total, minus a deposit already paid.
 * Payment links ask for this amount. Confirmations pass keepCancelledDiscount, so a payment
 * started before the discount was cancelled is still recorded.
 */
function onlineAmountDue(order, meta, { keepCancelledDiscount = false } = {}) {
  const wallet = meta?.walletDiscount;
  const discounted = Number(wallet?.payableOnlineAmount);
  const useDiscounted = discounted > 0 && (keepCancelledDiscount || wallet.status !== 'CANCELLED');
  const deposit = order?.codDepositPaid ? Math.max(0, Number(order.codDepositAmount) || 0) : 0;
  return round2(Math.max(0, (useDiscounted ? discounted : Number(order?.total) || 0) - deposit));
}

function buildBaseDiscountReason(meta, baseDiscount) {
  if (baseDiscount <= 0) return 'بدون خصم';
  return (
    buildCompositeDiscountReason({
      coupon: meta?.coupon,
      promoLabel: meta?.storePromotion?.label,
      promoDiscount: meta?.storePromotion?.discount || 0,
      loyaltyTierTitle: meta?.loyalty?.tierNameAr || meta?.loyalty?.tierName,
      loyaltyDiscount: meta?.loyalty?.discountAmount || 0,
      hasAutoDiscount: Boolean(meta?.autoDiscount?.usedVoucherId),
      walletDiscountPercent: 0,
      walletDiscount: 0,
      pointsUsed: meta?.pointsRedemption?.pointsUsed || 0,
      pointsApplied: meta?.pointsRedemption?.value || 0,
      totalDiscount: baseDiscount,
    }) || 'خصم مطبق'
  );
}

function computeBaseDiscountFromOrder(order, meta) {
  const currentDiscount = round2(order?.discount || 0);
  const walletAmt = round2(order?.onlineDiscountAmount ?? meta?.walletDiscount?.discountAmount ?? 0);
  const wasAppliedToTotal = Boolean(meta?.walletDiscount?.appliedToTotal);

  if (wasAppliedToTotal && currentDiscount >= walletAmt && walletAmt > 0) {
    return round2(Math.max(0, currentDiscount - walletAmt));
  }
  if (meta?.walletDiscount?.status === 'PENDING' || meta?.discountStatus === 'PENDING') {
    return currentDiscount;
  }
  if (!wasAppliedToTotal && walletAmt > 0 && currentDiscount === 0) {
    return 0;
  }
  // Legacy fallback: if walletDiscount was baked in before appliedToTotal flag existed
  if (meta?.walletDiscount && currentDiscount >= walletAmt && walletAmt > 0 && meta?.walletDiscount?.status !== 'CANCELLED') {
    return round2(Math.max(0, currentDiscount - walletAmt));
  }
  return currentDiscount;
}

async function lockOrderRowIfSupported(tx, orderId) {
  if (typeof tx?.$queryRaw === 'function') {
    try {
      await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`;
    } catch (_) {
      // Ignore in mocked/non-Postgres unit test environments
    }
  }
}

async function syncInvoiceAndGuestTwin(tx, { order, companyId, nextDiscount, nextTotal, nextDiscountReason, nextDiscountStatus, nextDiscountSource, nextApprovalStatus, nextNeedsApproval, nextPaymentStatus, nextPaymentMethod, nextOrderStatus, nextMetadataJson }) {
  // 1. Sync OrderInvoice if present
  if (tx?.orderInvoice?.updateMany) {
    const invoicePaymentStatus =
      nextPaymentStatus === 'COMPLETED'
        ? 'PAID'
        : nextPaymentStatus === 'REFUNDED'
        ? 'REFUNDED'
        : nextPaymentStatus === 'FAILED'
        ? 'CANCELLED'
        : 'PENDING';

    await tx.orderInvoice.updateMany({
      where: { orderId: order.id },
      data: {
        subtotal: round2(order.subtotal),
        tax: round2(order.tax || 0),
        shipping: round2(order.shipping || 0),
        discount: round2(nextDiscount),
        totalAmount: round2(nextTotal),
        paymentStatus: invoicePaymentStatus,
        ...(nextPaymentMethod ? { paymentMethod: nextPaymentMethod } : {}),
      },
    }).catch(() => {});
  }

  // 2. Sync twin GuestOrder if present
  if (tx?.guestOrder?.findFirst && tx?.guestOrder?.update && order.orderNumber) {
    const twinGuest = await tx.guestOrder.findFirst({
      where: { companyId: companyId || order.companyId, orderNumber: order.orderNumber },
    }).catch(() => null);

    if (twinGuest) {
      await tx.guestOrder.update({
        where: { id: twinGuest.id },
        data: {
          discountAmount: round2(nextDiscount),
          finalTotal: round2(nextTotal),
          discountReason: nextDiscountReason,
          discountStatus: nextDiscountStatus,
          discountSource: nextDiscountSource,
          discountApprovalStatus: nextApprovalStatus,
          needsDiscountApproval: Boolean(nextNeedsApproval),
          ...(nextOrderStatus ? { status: nextOrderStatus } : {}),
          metadata: nextMetadataJson,
        },
      }).catch(() => {});
    }
  }
}

/**
 * Atomically confirms an online payment (Kashier webhook / verify-session / cron recovery / manual wallet proof verify).
 * Applies any pending walletDiscount to Order.discount & Order.total and syncs OrderInvoice + GuestOrder.
 */
async function confirmOnlineOrderPayment({
  prisma,
  orderId,
  orderNumber,
  companyId,
  sessionId = null,
  kashierPayment = null,
  resolvedPaymentMethod = null,
  source = 'KASHIER_WEBHOOK',
} = {}) {
  if (!prisma) throw new Error('prisma client is required');

  const runInTx = async (tx) => {
    const whereLookup = orderId
      ? { id: orderId }
      : { ...(companyId ? { companyId } : {}), orderNumber };
    const existing = await tx.order.findFirst({ where: whereLookup });
    if (!existing) {
      return { found: false, alreadyCompleted: false, order: null };
    }

    await lockOrderRowIfSupported(tx, existing.id);

    const order = typeof tx?.order?.findUnique === 'function'
      ? (await tx.order.findUnique({ where: { id: existing.id } })) || existing
      : existing;
    const meta = safeParseJson(order.metadata, {});
    const isAlreadyPaid = PAID_PAYMENT_STATUSES.has(String(order.paymentStatus || '').toUpperCase());
    const walletMeta = meta.walletDiscount && typeof meta.walletDiscount === 'object' ? meta.walletDiscount : null;
    const pendingAmt = round2(order.onlineDiscountAmount ?? walletMeta?.discountAmount ?? 0);

    if (isAlreadyPaid && (!walletMeta || walletMeta.status === 'CONFIRMED')) {
      return { found: true, alreadyCompleted: true, order, metadata: meta };
    }

    const baseDiscount = computeBaseDiscountFromOrder(order, meta);
    const subtotal = round2(order.subtotal);
    const shipping = round2(order.shipping || 0);
    const tax = round2(order.tax || 0);
    const walletAppliedCredit = round2(meta.walletApplied || 0);
    const pointsAppliedCredit = round2(meta.pointsRedemption?.value || 0);

    const shouldApplyOnlineDiscount = pendingAmt > 0 && walletMeta?.status !== 'CANCELLED';
    const nextDiscount = shouldApplyOnlineDiscount
      ? round2(Math.min(subtotal, baseDiscount + pendingAmt))
      : baseDiscount;
    const nextTotal = round2(Math.max(0, subtotal + shipping + tax - nextDiscount - walletAppliedCredit - pointsAppliedCredit));

    const nowIso = new Date().toISOString();
    if (shouldApplyOnlineDiscount && walletMeta) {
      meta.walletDiscount = {
        ...walletMeta,
        status: 'CONFIRMED',
        appliedToTotal: true,
        confirmedAt: nowIso,
        cancelledAt: null,
        cancelReason: null,
      };
    }

    const discountSource = meta.discountSource || order.discountSource || DISCOUNT_SOURCE.SYSTEM;
    const approval = resolveDiscountApproval({
      discountAmount: nextDiscount,
      requireDiscountApproval: Boolean(meta.needsDiscountApproval ?? order.needsDiscountApproval),
      discountSource,
      paymentStatus: 'COMPLETED',
    });

    const isAutoApproved = approval.discountApprovalStatus === 'AUTO_APPROVED_PAID';
    const nextApprovalStatus = isAutoApproved
      ? 'AUTO_APPROVED_PAID'
      : (approval.discountApprovalStatus || order.discountApprovalStatus || null);
    const nextNeedsApproval = isAutoApproved ? false : Boolean(approval.needsDiscountApproval);
    const nextDiscountStatus = nextDiscount > 0 ? 'CONFIRMED' : (order.discountStatus || null);
    const nextDiscountReason = nextDiscount > 0
      ? (meta.discountReason || order.discountReason || buildBaseDiscountReason(meta, nextDiscount))
      : (order.discountReason || null);

    if (isAutoApproved) {
      meta.needsDiscountApproval = false;
      meta.discountApprovalStatus = 'AUTO_APPROVED_PAID';
      meta.discountAutoApprovedAt = nowIso;
      meta.discountAutoApprovedReason = 'دفع إلكتروني مكتمل — خصم نظام لا يطلب اعتماد';
    }
    meta.discountSource = discountSource;
    meta.discountStatus = nextDiscountStatus;
    if (nextDiscountReason) meta.discountReason = nextDiscountReason;
    if (sessionId && !meta.kashierSessionId) meta.kashierSessionId = sessionId;
    if (kashierPayment) {
      meta.kashierTransactionId = kashierPayment.transactionId || meta.kashierTransactionId || null;
      meta.kashierWebhookStatus = kashierPayment.status || 'SUCCESS';
      meta.kashierConfirmedAt = nowIso;
      meta.kashierPayment = kashierPayment;
    }

    const isTerminal = TERMINAL_ORDER_STATUSES.includes(String(order.status || '').toUpperCase());
    const canConfirmStatus = !isTerminal && CONFIRMABLE_ORDER_STATUSES.includes(String(order.status || '').toUpperCase()) && !nextNeedsApproval;
    const nextOrderStatus = canConfirmStatus ? 'CONFIRMED' : order.status;
    const nextPaymentMethod = resolvedPaymentMethod || order.paymentMethod;
    const nextMetadataJson = JSON.stringify(meta);

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        paymentStatus: 'COMPLETED',
        paymentMethod: nextPaymentMethod,
        discount: nextDiscount,
        total: nextTotal,
        discountReason: nextDiscountReason,
        discountStatus: nextDiscountStatus,
        discountSource,
        discountApprovalStatus: nextApprovalStatus,
        needsDiscountApproval: nextNeedsApproval,
        status: nextOrderStatus,
        ...(canConfirmStatus && !order.confirmedAt ? { confirmedAt: new Date(), confirmedBy: source, confirmationSource: ONLINE_PAYMENT } : {}),
        metadata: nextMetadataJson,
      },
    });

    await syncInvoiceAndGuestTwin(tx, {
      order: updatedOrder,
      companyId: updatedOrder.companyId,
      nextDiscount,
      nextTotal,
      nextDiscountReason,
      nextDiscountStatus,
      nextDiscountSource: discountSource,
      nextApprovalStatus,
      nextNeedsApproval,
      nextPaymentStatus: 'COMPLETED',
      nextPaymentMethod,
      nextOrderStatus,
      nextMetadataJson,
    });

    if (tx?.orderNote?.create) {
      const noteContent = shouldApplyOnlineDiscount
        ? `✅ تم تأكيد الدفع الإلكتروني (${source}) وتفعيل خصم ${pendingAmt} ج.م — الإجمالي النهائي ${nextTotal} ج.م`
        : `✅ تم تأكيد الدفع الإلكتروني (${source}) — الإجمالي ${nextTotal} ج.م`;
      await tx.orderNote.create({
        data: {
          orderId: updatedOrder.id,
          authorId: null,
          authorName: source === 'CRON' ? 'نظام الأتمتة' : 'بوابة الدفع الإلكتروني',
          content: noteContent,
        },
      }).catch(() => {});
    }

    if (canConfirmStatus && tx?.orderStatusHistory?.create) {
      await tx.orderStatusHistory.create({
        data: {
          orderId: updatedOrder.id,
          status: 'CONFIRMED',
          oldStatus: order.status,
          changedBy: source,
          userName: source === 'CRON' ? 'System Automation' : 'Payment Verification',
          reason: 'تأكيد تلقائي بعد إتمام الدفع الإلكتروني',
        },
      }).catch(() => {});
    }

    return {
      found: true,
      alreadyCompleted: false,
      promotedToConfirmed: canConfirmStatus,
      discountApplied: shouldApplyOnlineDiscount ? pendingAmt : 0,
      order: updatedOrder,
      metadata: meta,
    };
  };

  const result = typeof prisma.$transaction === 'function'
    ? await prisma.$transaction(runInTx)
    : await runInTx(prisma);

  if (result.found && !result.alreadyCompleted) {
    logOrderEvent({
      companyId: result.order.companyId,
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      userId: source,
      action: ORDER_EVENT_ACTIONS.PAYMENT_SUCCEEDED,
      details: {
        source,
        discountApplied: result.discountApplied,
        total: Number(result.order.total),
        paymentStatus: 'COMPLETED',
      },
    }).catch(() => {});
  }

  return result;
}

/**
 * Atomically revokes a pending (or erroneously pre-applied) online payment discount
 * when payment fails, expires after 60 minutes, or switches to COD.
 * Preserves Order.status = PENDING and tags order with "بدون خصم".
 */
async function revokePendingOnlineDiscount({
  prisma,
  orderId,
  orderNumber,
  companyId,
  reason = 'لم يتم إتمام الدفع الإلكتروني خلال المهلة المحددة',
  triggeredBy = 'CRON',
  markPaymentFailed = true,
  convertToCod = false,
  kashierPayment = null,
  notifyTeam = false,
} = {}) {
  if (!prisma) throw new Error('prisma client is required');

  const runInTx = async (tx) => {
    const whereLookup = orderId
      ? { id: orderId }
      : { ...(companyId ? { companyId } : {}), orderNumber };
    const existing = await tx.order.findFirst({ where: whereLookup });
    if (!existing) {
      return { found: false, skipped: true, skipReason: 'NOT_FOUND', order: null };
    }

    await lockOrderRowIfSupported(tx, existing.id);

    const order = typeof tx?.order?.findUnique === 'function'
      ? (await tx.order.findUnique({ where: { id: existing.id } })) || existing
      : existing;
    if (PAID_PAYMENT_STATUSES.has(String(order.paymentStatus || '').toUpperCase())) {
      return { found: true, skipped: true, skipReason: 'ALREADY_PAID', order };
    }

    const meta = safeParseJson(order.metadata, {});
    const walletMeta = meta.walletDiscount && typeof meta.walletDiscount === 'object' ? meta.walletDiscount : null;

    if (walletMeta?.status === 'CANCELLED' && (!markPaymentFailed || order.paymentStatus === 'FAILED') && !convertToCod) {
      return { found: true, skipped: true, skipReason: 'ALREADY_CANCELLED', order };
    }

    const baseDiscount = computeBaseDiscountFromOrder(order, meta);
    const subtotal = round2(order.subtotal);
    const shipping = round2(order.shipping || 0);
    const tax = round2(order.tax || 0);
    const walletAppliedCredit = round2(meta.walletApplied || 0);
    const pointsAppliedCredit = round2(meta.pointsRedemption?.value || 0);

    const restoredTotal = round2(Math.max(0, subtotal + shipping + tax - baseDiscount - walletAppliedCredit - pointsAppliedCredit));
    const nowIso = new Date().toISOString();

    if (walletMeta) {
      meta.walletDiscount = {
        ...walletMeta,
        status: 'CANCELLED',
        appliedToTotal: false,
        cancelledAt: nowIso,
        cancelReason: reason,
      };
    } else {
      meta.walletDiscount = {
        percent: 0,
        discountAmount: round2(order.onlineDiscountAmount || 0),
        status: 'CANCELLED',
        appliedToTotal: false,
        cancelledAt: nowIso,
        cancelReason: reason,
      };
    }

    const nextDiscountStatus = baseDiscount > 0 ? 'CONFIRMED' : 'CANCELLED';
    const nextDiscountReason = baseDiscount > 0 ? buildBaseDiscountReason(meta, baseDiscount) : 'بدون خصم';
    const nextDiscountSource = baseDiscount > 0 ? (meta.discountSource || order.discountSource || DISCOUNT_SOURCE.SYSTEM) : null;
    const nextApprovalStatus = baseDiscount > 0 ? (meta.discountApprovalStatus || order.discountApprovalStatus || null) : null;
    const nextNeedsApproval = baseDiscount > 0 ? Boolean(meta.needsDiscountApproval ?? order.needsDiscountApproval) : false;

    meta.discountStatus = nextDiscountStatus;
    meta.discountReason = nextDiscountReason;
    meta.discountSource = nextDiscountSource;
    meta.needsDiscountApproval = nextNeedsApproval;
    meta.discountApprovalStatus = nextApprovalStatus;
    meta.kashierSessionUrl = null;
    meta.kashierSessionExpired = true;
    if (kashierPayment) {
      meta.kashierPayment = kashierPayment;
      meta.kashierWebhookStatus = kashierPayment.status || 'FAILED';
    }

    const nextPaymentStatus = convertToCod
      ? 'PENDING'
      : markPaymentFailed
      ? 'FAILED'
      : order.paymentStatus;
    const nextPaymentMethod = convertToCod ? 'CASH' : order.paymentMethod;
    const nextMetadataJson = JSON.stringify(meta);

    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: {
        discount: baseDiscount,
        total: restoredTotal,
        discountReason: nextDiscountReason,
        discountStatus: nextDiscountStatus,
        discountSource: nextDiscountSource,
        discountApprovalStatus: nextApprovalStatus,
        needsDiscountApproval: nextNeedsApproval,
        paymentStatus: nextPaymentStatus,
        paymentMethod: nextPaymentMethod,
        metadata: nextMetadataJson,
      },
    });

    await syncInvoiceAndGuestTwin(tx, {
      order: updatedOrder,
      companyId: updatedOrder.companyId,
      nextDiscount: baseDiscount,
      nextTotal: restoredTotal,
      nextDiscountReason,
      nextDiscountStatus,
      nextDiscountSource,
      nextApprovalStatus,
      nextNeedsApproval,
      nextPaymentStatus,
      nextPaymentMethod,
      nextOrderStatus: null,
      nextMetadataJson,
    });

    if (tx?.orderNote?.create) {
      await tx.orderNote.create({
        data: {
          orderId: updatedOrder.id,
          authorId: null,
          authorName: triggeredBy === 'CRON' ? 'نظام الأتمتة' : 'النظام',
          content: `⚠️ تم إلغاء خصم الدفع الإلكتروني (${reason}) — الإجمالي الحالي ${restoredTotal} ج.م (${nextDiscountReason})`,
        },
      }).catch(() => {});
    }

    if (notifyTeam && tx?.notification?.create) {
      await tx.notification.create({
        data: {
          companyId: updatedOrder.companyId,
          type: 'ORDER_PAYMENT_EXPIRED',
          title: `انتهت مهلة الدفع الإلكتروني للأوردر ${updatedOrder.orderNumber}`,
          message: `تمت إزالة خصم الدفع الإلكتروني وتحديث الإجمالي إلى ${restoredTotal} ج.م (بدون خصم). يرجى متابعة العميل.`,
          metadata: JSON.stringify({
            orderId: updatedOrder.id,
            orderNumber: updatedOrder.orderNumber,
            restoredTotal,
          }),
        },
      }).catch(() => {});
    }

    return {
      found: true,
      skipped: false,
      restoredTotal,
      baseDiscount,
      order: updatedOrder,
      metadata: meta,
    };
  };

  const result = typeof prisma.$transaction === 'function'
    ? await prisma.$transaction(runInTx)
    : await runInTx(prisma);

  if (result.found && !result.skipped) {
    logOrderEvent({
      companyId: result.order.companyId,
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      userId: triggeredBy,
      action: ORDER_EVENT_ACTIONS.PAYMENT_FAILED,
      details: {
        triggeredBy,
        reason,
        restoredTotal: result.restoredTotal,
        discountReason: result.order.discountReason,
      },
    }).catch(() => {});
  }

  return result;
}

module.exports = {
  confirmOnlineOrderPayment,
  revokePendingOnlineDiscount,
  computeBaseDiscountFromOrder,
  onlineAmountDue,
  TERMINAL_ORDER_STATUSES,
  CONFIRMABLE_ORDER_STATUSES,
};
