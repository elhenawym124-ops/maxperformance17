/**
 * Turbo Webhook Routes
 * استقبال تحديثات من Turbo
 *
 * 🔒 SECURITY (turbo-webhook-tenant-isolation):
 * الهوية تُثبت من التوكن فقط — لا من الطلب.
 * وندعم الحسابات المشتركة (أكثر من شركة تشارك نفس حساب/توكن تربو مثل Flora و Swan و H2m):
 * نسترجع كل الشركات المطابقة للتوكن (findMany)، ثم نقصر البحث عن الطلب على تلك الشركات فقط.
 * وبدون توكن صالح: الـ payload يُهمَل (مع تسجيل الحدث) لحين مزامنة الـ scheduler الدورية.
 * مفتاح رجوع طارئ: TURBO_WEBHOOK_ALLOW_UNTOKENED=true
 */

const express = require('express');
const router = express.Router();
const { getSharedPrismaClient, safeQuery } = require('../services/sharedDatabase');
const { addTurboWebhook } = require('../services/turboWebhookQueue');
const { isAccountRow } = require('../services/shipping/carrierAccounts');

const allowUntokenedWebhook = () =>
  String(process.env.TURBO_WEBHOOK_ALLOW_UNTOKENED || '').toLowerCase() === 'true';

const extractWebhookToken = (req) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  const headerToken = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : null;
  return (
    headerToken ||
    req.headers['x-webhook-token'] ||
    req.headers['X-Webhook-Token'] ||
    req.query?.token ||
    req.query?.secret ||
    null
  );
};

/** Companies whose extra Turbo account signs with this token. */
const findCompaniesByAccountKey = async (prisma, token) => {
  if (typeof prisma.shippingCompany?.findMany !== 'function') return [];
  const rows = await safeQuery(
    () =>
      prisma.shippingCompany.findMany({
        where: { providerKey: 'TURBO', apiKey: token },
        select: { providerKey: true, settings: true, company: { select: { id: true, name: true } } },
      }),
    3
  );
  return (rows || []).filter(isAccountRow).map((row) => row.company);
};

const collectOrderRefs = (webhookData) => {
  const remoteOrderId = webhookData.remote_order_id;
  const orderNumber = webhookData.order_number;
  const searchOrderNumber =
    remoteOrderId && remoteOrderId !== '0' && remoteOrderId !== 0 && remoteOrderId !== 'undefined'
      ? remoteOrderId
      : orderNumber;
  return { searchOrderNumber, turboOrderNumber: orderNumber };
};

const buildLookupCandidates = (webhookData) =>
  [webhookData.remote_order_id, webhookData.order_number, webhookData.bar_code].filter(
    (v) => v !== null && v !== undefined && v !== '' && v !== '0' && v !== 0 && v !== 'undefined'
  );

const findOrderForCompanies = async (prisma, companyIds, candidates) => {
  if (!candidates.length) return null;
  const orClauses = candidates.flatMap((val) => [
    { orderNumber: String(val) },
    { turboTrackingNumber: String(val) },
    { turboShipmentId: String(val) },
    { id: String(val) }
  ]);
  // 🛡️ companyId شرط إلزامي في المسار الموثّق: لا مطابقة خارج الشركات المصرح لها بالتوكن
  const where = Array.isArray(companyIds)
    ? { companyId: { in: companyIds }, OR: orClauses }
    : companyIds
      ? { companyId: companyIds, OR: orClauses }
      : { OR: orClauses };

  const order = await safeQuery(
    () => prisma.order.findFirst({ where, select: { id: true, orderNumber: true, companyId: true } }),
    3
  );
  if (order) return { kind: 'order', record: order };

  const guestOrder = await safeQuery(
    () => prisma.guestOrder.findFirst({ where, select: { id: true, orderNumber: true, companyId: true } }),
    3
  );
  if (guestOrder) return { kind: 'guestOrder', record: guestOrder };

  return null;
};

const enqueueSync = async ({ searchOrderNumber, turboOrderNumber, companyId, webhookData }) => {
  const statusCode = webhookData.status;
  const jobPayload = {
    orderId: searchOrderNumber,
    orderNumber: searchOrderNumber,
    companyId,
    turboShipmentId: turboOrderNumber,
    rawStatus: statusCode,
    payload: { ...webhookData, isWebhook: true, source: 'webhook' },
    isGuestOrder: false
  };

  const job = await addTurboWebhook(jobPayload);
  if (job) {
    console.log(`✅ [TURBO-WEBHOOK] Queued job ${job.id} for order ${searchOrderNumber}`);
    return;
  }

  console.warn('⚠️ [TURBO-WEBHOOK] Queue not available, processing synchronously');
  const { syncTurboStatusToOrder } = require('../services/turboStatusSyncService');
  await syncTurboStatusToOrder(jobPayload);
};

/**
 * POST /api/turbo/webhook
 * استقبال webhooks من Turbo
 */
router.post(['/webhook', '/'], async (req, res) => {
  try {
    const webhookData = req.body || {};

    // الرد فوراً لـ Turbo (يجب أن يكون خلال 5 ثوان)
    res.status(200).json({ success: true, received: true });

    const { searchOrderNumber, turboOrderNumber } = collectOrderRefs(webhookData);
    const statusCode = webhookData.status;

    if (!searchOrderNumber) {
      console.warn('⚠️ [TURBO-WEBHOOK] Missing order_number and remote_order_id in webhook');
      return;
    }

    const token = extractWebhookToken(req);
    const prisma = getSharedPrismaClient();

    // 1️⃣ إثبات هوية الشركات المصرح لها من التوكن (يدعم الحسابات المشتركة بأمان)
    const companiesByToken = token
      ? await safeQuery(
          () =>
            prisma.company.findMany({
              where: { OR: [{ turboWebhookToken: token }, { turboApiKey: token }] },
              select: { id: true, name: true }
            }),
          3
        )
      : [];

    const authorizedCompanies = token
      ? [...companiesByToken, ...(await findCompaniesByAccountKey(prisma, token))]
      : [];

    if (!authorizedCompanies.length) {
      if (!allowUntokenedWebhook()) {
        console.warn(
          `🔒 [TURBO-WEBHOOK] Rejected unauthenticated webhook for order "${searchOrderNumber}" (no valid tenant token). Periodic Turbo scheduler will reconcile status.`
        );
        return;
      }

      console.warn(
        `⚠️ [TURBO-WEBHOOK] TURBO_WEBHOOK_ALLOW_UNTOKENED=true — accepting unauthenticated webhook for order "${searchOrderNumber}" (legacy mode)`
      );
      const legacyMatch = await findOrderForCompanies(prisma, undefined, buildLookupCandidates(webhookData));
      if (!legacyMatch) {
        console.warn(`🔒 [TURBO-WEBHOOK] Dropping untrusted webhook for order "${searchOrderNumber}": no matching order.`);
        return;
      }
      await enqueueSync({
        searchOrderNumber,
        turboOrderNumber,
        companyId: legacyMatch.record.companyId,
        webhookData
      });
      return;
    }

    const authorizedIds = authorizedCompanies.map((c) => c.id);
    const companyById = new Map(authorizedCompanies.map((c) => [c.id, c]));

    // 2️⃣ الطلب لازم يكون تابع لإحدى الشركات المثبتة بالتوكن فقط
    const match = await findOrderForCompanies(prisma, authorizedIds, buildLookupCandidates(webhookData));
    if (!match) {
      const names = authorizedCompanies.map((c) => `${c.name} (${c.id})`).join(', ');
      console.warn(
        `🔒 [TURBO-WEBHOOK] Token is valid for [${names}] but order "${searchOrderNumber}" does not belong to any of them — dropped.`
      );
      return;
    }

    const matchedCompany = companyById.get(match.record.companyId);
    console.log(
      `📦 [TURBO-WEBHOOK] ${matchedCompany?.name || match.record.companyId} → ${match.kind} ${match.record.orderNumber} | turbo=${turboOrderNumber || '-'} status=${statusCode}`
    );

    await enqueueSync({
      searchOrderNumber,
      turboOrderNumber,
      companyId: match.record.companyId,
      webhookData
    });
  } catch (error) {
    console.error('❌ [TURBO-WEBHOOK] Error processing webhook:', error?.message || error);
  }
});

/**
 * GET /api/turbo/webhook/verify
 * التحقق من webhook (لـ Turbo verification)
 */
router.get('/webhook/verify', (req, res) => {
  const challenge = req.query.challenge;

  if (challenge) {
    res.status(200).send(challenge);
  } else {
    res.status(200).json({ verified: true });
  }
});

module.exports = router;
