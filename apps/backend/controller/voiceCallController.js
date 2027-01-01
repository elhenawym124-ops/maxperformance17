/**
 * Voice Call Controller
 * Handles HTTP endpoints for manual trigger, webhook ingress, and call log queries.
 */

const voiceCallService = require('../services/voice/voiceCallService');
const { callsEnabled, resolveRealCalling } = require('../services/voice/voiceCallHelpers');
const { SECRET_HEADER, readEvent, secretMatches } = require('../services/voice/vapiCall');
const tenantContext = require('../services/tenantContext');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const getCompanyId = (req) =>
  req.user?.companyId || req.headers['x-company-id'] || req.headers['X-Company-Id'];

/**
 * Manually trigger an AI confirmation call for an order
 */
async function triggerOrderCall(req, res) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'معرف الشركة مفقود' });
    }

    const { orderId, guestOrderId, orderNumber, force } = req.body || {};
    if (!orderId && !guestOrderId && !orderNumber) {
      return res.status(400).json({ success: false, message: 'رقم أو معرف الطلب مطلوب' });
    }

    const result = await voiceCallService.dispatchOrderConfirmationCall({
      companyId,
      orderId: orderId || null,
      guestOrderId: guestOrderId || null,
      orderNumber: orderNumber || null,
      force: Boolean(force),
      userId: req.user?.id || null,
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('[VOICE-CONTROLLER] triggerOrderCall error:', error.message);
    const status = error.message.includes('غير موجود') ? 404 : 400;
    return res.status(status).json({ success: false, message: error.message });
  }
}

/**
 * Get call attempt logs and audio records for an order (Order or GuestOrder)
 */
async function getOrderCallLogs(req, res) {
  try {
    const companyId = getCompanyId(req);
    const { orderId } = req.params;

    if (!companyId || !orderId) {
      return res.status(400).json({ success: false, message: 'معرف الشركة والطلب مطلوبان' });
    }

    const prisma = getSharedPrismaClient();
    const logs = await prisma.callAttemptLog.findMany({
      where: {
        companyId,
        OR: [
          { orderId },
          { guestOrderId: orderId },
          { order: { orderNumber: orderId } },
          { guestOrder: { orderNumber: orderId } },
        ],
      },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
        order: { select: { id: true, orderNumber: true, status: true } },
        guestOrder: { select: { id: true, orderNumber: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const sanitizedLogs = logs.map((log) => {
      const u = log.user;
      return {
        ...log,
        user: u
          ? {
              ...u,
              name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || 'مستخدم',
            }
          : null,
      };
    });

    return res.json({ success: true, data: sanitizedLogs });
  } catch (error) {
    console.error('[VOICE-CONTROLLER] getOrderCallLogs error:', error.message);
    return res.status(500).json({ success: false, message: error.message });
  }
}

/** One answer per request of the agent. A failed one must not lose the others, the customer is on the line. */
async function runCallTool(call, { id, name, parameters }) {
  try {
    const result = await voiceCallService.handleVoiceToolCall({
      companyId: call.companyId,
      orderId: call.orderId,
      guestOrderId: call.guestOrderId,
      orderNumber: call.orderNumber,
      toolName: name,
      parameters,
    });
    return result.success
      ? { toolCallId: id, name, result: JSON.stringify(result) }
      : { toolCallId: id, name, error: result.error };
  } catch (error) {
    console.error(`[VOICE-CONTROLLER] ${name} failed for order ${call.orderNumber}:`, error.message);
    return { toolCallId: id, name, error: 'تعذر تنفيذ الطلب الآن، برجاء التواصل مع خدمة العملاء' };
  }
}

/**
 * Messages from the call provider: what the customer asked for during the call, and the report after it.
 * Public address. The order comes from our own record of the call, never from the message.
 */
async function handleVapiWebhook(req, res) {
  try {
    const event = readEvent(req.body);
    const prisma = getSharedPrismaClient();
    const record = event.callId
      ? await prisma.aiRuntimeLedger.findUnique({ where: { idempotencyKey: `callid:${event.callId}` } })
      : null;
    const call = JSON.parse(record?.metadata || '{}');

    // The same answer for an unknown call and a wrong secret, so nobody can find out which calls exist.
    if (!call.companyId || !secretMatches(req.headers[SECRET_HEADER], call.secretHash)) {
      return res.status(401).json({ error: 'INVALID_SIGNATURE' });
    }
    if (!['tool-calls', 'end-of-call-report'].includes(event.type)) {
      return res.json({ success: true, ignored: true });
    }

    // Each message is handled once, also when the provider sends it again.
    const messageKey = [event.callId, event.type, ...event.toolCalls.map((item) => item.id)].join(':');
    try {
      await prisma.aiRuntimeLedger.create({
        data: {
          companyId: call.companyId,
          channel: 'VOICE_CALL',
          status: 'COMPLETED',
          idempotencyKey: `callevent:${messageKey}`,
          metadata: JSON.stringify({ type: event.type, callId: event.callId, receivedAt: new Date().toISOString() }),
        },
      });
    } catch (error) {
      if (error.code === 'P2002') return res.json({ success: true, duplicate: true });
      throw error;
    }

    return await tenantContext.run(call.companyId, async () => {
      if (event.type === 'tool-calls') {
        const results = [];
        for (const item of event.toolCalls) results.push(await runCallTool(call, item));
        return res.json({ results });
      }
      await voiceCallService.handleVoiceCallCompleted({
        callId: event.callId,
        provider: call.provider,
        status: event.report.outcome,
        durationSeconds: event.report.durationSeconds,
        recordingUrl: event.report.recordingUrl,
        transcript: event.report.transcript,
        summary: event.report.summary,
        metadata: call,
      });
      return res.json({ success: true, processed: true });
    });
  } catch (error) {
    console.error('[VOICE-CONTROLLER] handleVapiWebhook error:', error.message);
    return res.status(500).json({ success: false, error: 'INTERNAL_ERROR' });
  }
}

/**
 * Get merchant voice confirmation settings
 */
async function getVoiceSettings(req, res) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'معرف الشركة مفقود' });
    }

    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });

    const parsed = typeof company?.settings === 'string' ? JSON.parse(company.settings) : (company?.settings || {});
    const realCallsReady = Boolean(await resolveRealCalling(companyId));
    const { startHour, endHour } = { ...voiceCallService.DEFAULT_SETTINGS, ...parsed.voiceSettings };
    const voiceSettings = { enabled: realCallsReady && callsEnabled(parsed.voiceSettings), startHour, endHour, realCallsReady };

    return res.json({ success: true, data: voiceSettings });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Update merchant voice confirmation settings
 */
async function updateVoiceSettings(req, res) {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) {
      return res.status(400).json({ success: false, message: 'معرف الشركة مفقود' });
    }

    const allowedFields = [
      'enabled',
      'startHour',
      'endHour',
      'phoneNumberId',
    ];

    const payload = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        payload[key] = req.body[key];
      }
    }

    if (payload.startHour !== undefined) {
      payload.startHour = Math.max(0, Math.min(23, Number(payload.startHour)));
    }
    if (payload.endHour !== undefined) {
      payload.endHour = Math.max(0, Math.min(23, Number(payload.endHour)));
    }
    if (payload.enabled !== undefined) {
      payload.enabled = payload.enabled === true;
      if (payload.enabled) {
        if (!(await resolveRealCalling(companyId))) {
          return res.status(409).json({ success: false, message: 'المكالمات لسه مش متاحة' });
        }
        payload.provider = 'VAPI';
      }
    }

    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });

    const parsed = typeof company?.settings === 'string' ? JSON.parse(company.settings) : (company?.settings || {});
    parsed.voiceSettings = {
      ...(parsed.voiceSettings || voiceCallService.DEFAULT_SETTINGS),
      ...payload,
    };

    await prisma.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(parsed) },
    });

    return await getVoiceSettings(req, res);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * Postpone an order confirmation call to a future date
 */
async function postponeOrderCall(req, res) {
  try {
    const companyId = getCompanyId(req);
    const { orderNumber, orderId, guestOrderId, untilDate, until_date, reason } = req.body || {};
    const effectiveUntilDate = untilDate || until_date;

    if (!companyId || (!orderNumber && !orderId && !guestOrderId)) {
      return res.status(400).json({ success: false, message: 'companyId and order identifier are required' });
    }
    if (!effectiveUntilDate || !reason) {
      return res.status(400).json({ success: false, message: 'until_date and reason are required' });
    }

    const result = await voiceCallService.handleVoiceToolCall({
      companyId,
      orderId: orderId || null,
      guestOrderId: guestOrderId || null,
      orderNumber: orderNumber || null,
      toolName: 'order_postpone',
      parameters: { until_date: effectiveUntilDate, reason },
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('[VOICE-CONTROLLER] postponeOrderCall error:', error.message);
    const status = error.message?.includes('غير موجود') ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message });
  }
}

module.exports = {
  triggerOrderCall,
  postponeOrderCall,
  getOrderCallLogs,
  handleVapiWebhook,
  getVoiceSettings,
  updateVoiceSettings,
};
