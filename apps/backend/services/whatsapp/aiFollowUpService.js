/**
 * 🤖 AI Follow-Up Service
 * Schedules ONE free-form WhatsApp follow-up for the AI customer-channel agent.
 * The row lands in WhatsAppNotificationQueue (GENERAL / AI_FOLLOWUP) and is delivered
 * by processNotificationQueue through the same session/notification infra.
 * Called by apps/ai-service via POST /api/v1/whatsapp/followups (no JWT — service auth).
 */

const { getSharedPrismaClient, safeQuery } = require('../sharedDatabase');
const { isSessionNotificationEligible } = require('./sessionChannelPolicy');
const { computeWindowStatus } = require('./WhatsAppWindowService');

const MIN_DELAY_MINUTES = 5;
const MAX_DELAY_MINUTES = 24 * 60;
const MAX_MESSAGE_LENGTH = 1000;
const DAILY_CAP = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function fail(errorCode, error) {
  return { success: false, errorCode, error };
}

class AiFollowUpService {
  get prisma() {
    return getSharedPrismaClient();
  }

  async _findContact(companyId, phone) {
    return this.prisma.whatsAppContact.findFirst({
      where: { phoneNumber: phone, whatsAppSession: { companyId } },
      orderBy: [{ lastCustomerMessageAt: 'desc' }, { lastMessageAt: 'desc' }],
      select: { id: true, sessionId: true, customerId: true, lastCustomerMessageAt: true },
    });
  }

  // Same session-picking ladder as LeadFollowUpService.sendFollowUp.
  async _resolveSession(companyId, contact) {
    const prisma = this.prisma;

    if (contact?.sessionId) {
      const candidate = await prisma.whatsAppSession.findFirst({
        where: { id: contact.sessionId, companyId, status: 'CONNECTED' },
      });
      if (candidate && isSessionNotificationEligible(candidate)) return candidate;
    }

    const notifSettings = await safeQuery(() => prisma.whatsAppNotificationSettings.findUnique({
      where: { companyId },
      select: { defaultSessionId: true },
    }));
    if (notifSettings?.defaultSessionId) {
      const candidate = await prisma.whatsAppSession.findFirst({
        where: { id: notifSettings.defaultSessionId, companyId, status: 'CONNECTED' },
      });
      if (candidate && isSessionNotificationEligible(candidate)) return candidate;
    }

    const companySessions = await prisma.whatsAppSession.findMany({
      where: { companyId },
      orderBy: [{ isDefault: 'desc' }, { lastConnectedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const eligible = (companySessions || []).filter(isSessionNotificationEligible);
    return eligible.find((s) => s.isDefault && s.status === 'CONNECTED')
      || eligible.find((s) => s.status === 'CONNECTED')
      || eligible.find((s) => s.isDefault)
      || eligible[0]
      || null;
  }

  // Mirror of LeadFollowUpService business-hour rules, applied to the TARGET date.
  _clampToBusinessHours(date, settings) {
    if (!settings || settings.businessHourStart == null || settings.businessHourEnd == null) return date;
    const { businessHourStart: start, businessHourEnd: end } = settings;
    let hour;
    try {
      hour = parseInt(date.toLocaleTimeString('en-US', { timeZone: settings.timezone || 'UTC', hour12: false }), 10);
    } catch {
      hour = date.getUTCHours();
    }
    const within = start <= end ? hour >= start && hour < end : hour >= start || hour < end;
    if (within) return date;
    const next = new Date(date);
    next.setHours(start, 0, 0, 0);
    if (next.getTime() <= date.getTime()) next.setDate(next.getDate() + 1);
    return next;
  }

  /**
   * @returns {{success:true, followupId:string, scheduledAt:Date}
   *   | {success:false, errorCode:string, error:string}}
   */
  async scheduleFollowUp({ companyId, phone, message, delayMinutes, customerId, templateName, reason } = {}) {
    // 1. Trust-boundary validation
    if (!companyId || typeof companyId !== 'string' || !companyId.trim()) {
      return fail('INVALID_COMPANY', 'companyId is required');
    }
    const content = typeof message === 'string' ? message.trim() : '';
    if (!content || content.length > MAX_MESSAGE_LENGTH) {
      return fail('INVALID_MESSAGE', `message must be 1..${MAX_MESSAGE_LENGTH} characters`);
    }
    const delay = Number(delayMinutes);
    if (!Number.isInteger(delay) || delay < MIN_DELAY_MINUTES || delay > MAX_DELAY_MINUTES) {
      return fail('INVALID_DELAY', `delayMinutes must be an integer between ${MIN_DELAY_MINUTES} and ${MAX_DELAY_MINUTES}`);
    }

    try {
      const prisma = this.prisma;

      // The AI model usually only knows customerId — resolve the WhatsApp phone from CRM.
      let normalizedPhone = normalizePhone(phone);
      if (!normalizedPhone && customerId) {
        const customer = await safeQuery(() => prisma.customer.findFirst({
          where: { id: customerId, companyId },
          select: { phone: true },
        }));
        normalizedPhone = normalizePhone(customer?.phone);
      }
      if (normalizedPhone.length < 8 || normalizedPhone.length > 15) {
        return fail('INVALID_PHONE', 'phone (or a customerId with a valid phone) must contain 8..15 digits');
      }

      const contact = await this._findContact(companyId, normalizedPhone);

      // 2. Session — without a connected session the queued row could never send.
      const session = await this._resolveSession(companyId, contact);
      if (!session) {
        return fail('NO_SESSION', 'no connected WhatsApp session for this company');
      }

      // 3. Business hours clamp (LeadFollowUpSettings carries the platform business-hours config).
      const settings = await safeQuery(() => prisma.leadFollowUpSettings.findUnique({ where: { companyId } }));
      const scheduledAt = this._clampToBusinessHours(new Date(Date.now() + delay * 60 * 1000), settings);

      // 4. Meta Cloud 24h customer window: free text only, no AI template send path yet.
      //    Baileys sessions have no window restriction (same law as WhatsAppWindowPolicyService).
      if (String(session.provider || '').toUpperCase() === 'META_CLOUD') {
        const windowStatus = computeWindowStatus(contact);
        const insideWindow = windowStatus.isOpen
          && scheduledAt.getTime() <= new Date(windowStatus.windowExpiresAt).getTime();
        if (!insideWindow) {
          return fail(
            'TEMPLATE_REQUIRED',
            templateName
              ? `WhatsApp template "${templateName}" is not supported for AI follow-ups yet — schedule inside the 24h customer window instead`
              : 'scheduled time is outside the 24h WhatsApp customer window — schedule inside it or send an approved template manually'
          );
        }
      }

      // 5. Caps: one PENDING follow-up per phone, max DAILY_CAP created per 24h.
      const existingPending = await prisma.whatsAppNotificationQueue.findFirst({
        where: { companyId, recipientPhone: normalizedPhone, eventType: 'AI_FOLLOWUP', status: 'PENDING' },
        select: { id: true },
      });
      if (existingPending) {
        return fail('CAP_EXCEEDED', 'a pending AI follow-up already exists for this phone');
      }
      const createdLast24h = await prisma.whatsAppNotificationQueue.count({
        where: {
          companyId,
          recipientPhone: normalizedPhone,
          eventType: 'AI_FOLLOWUP',
          createdAt: { gte: new Date(Date.now() - DAY_MS) },
        },
      });
      if (createdLast24h >= DAILY_CAP) {
        return fail('CAP_EXCEEDED', `maximum ${DAILY_CAP} AI follow-ups per phone per 24h reached`);
      }

      // 6. Queue the row — the existing notification worker delivers it.
      const followup = await prisma.whatsAppNotificationQueue.create({
        data: {
          companyId,
          sessionId: session.id,
          recipientPhone: normalizedPhone,
          recipientType: 'CUSTOMER',
          category: 'GENERAL',
          eventType: 'AI_FOLLOWUP',
          content,
          scheduledAt,
          priority: 5,
          customerId: customerId || contact?.customerId || null,
        },
      });

      console.log(`🤖 [AI-FOLLOWUP] Scheduled ${followup.id} for ${normalizedPhone} at ${scheduledAt.toISOString()}${reason ? ` (${reason})` : ''}`);
      return { success: true, followupId: followup.id, scheduledAt };
    } catch (error) {
      console.error('❌ [AI-FOLLOWUP] scheduleFollowUp failed:', error.message);
      return fail('INTERNAL_ERROR', error.message);
    }
  }

  /** Customer replied → drop every pending AI follow-up for that phone (caller catches). */
  async cancelPendingForPhone(companyId, phone, reason = 'CUSTOMER_REPLIED') {
    const normalizedPhone = normalizePhone(phone);
    if (!companyId || !normalizedPhone) return { success: false, cancelled: 0 };
    const result = await this.prisma.whatsAppNotificationQueue.updateMany({
      where: { companyId, recipientPhone: normalizedPhone, eventType: 'AI_FOLLOWUP', status: 'PENDING' },
      data: { status: 'CANCELLED', processedAt: new Date() },
    });
    const cancelled = result?.count || 0;
    if (cancelled > 0) {
      console.log(`⏭️ [AI-FOLLOWUP] Cancelled ${cancelled} pending follow-up(s) for ${normalizedPhone} (${reason})`);
    }
    return { success: true, cancelled };
  }

  /** Company-wide variant keyed by customerId. */
  async cancelForCustomer(companyId, customerId, reason = 'CUSTOMER_REPLIED') {
    if (!companyId || !customerId) return { success: false, cancelled: 0 };
    const result = await this.prisma.whatsAppNotificationQueue.updateMany({
      where: { companyId, customerId, eventType: 'AI_FOLLOWUP', status: 'PENDING' },
      data: { status: 'CANCELLED', processedAt: new Date() },
    });
    const cancelled = result?.count || 0;
    if (cancelled > 0) {
      console.log(`⏭️ [AI-FOLLOWUP] Cancelled ${cancelled} pending follow-up(s) for customer ${customerId} (${reason})`);
    }
    return { success: true, cancelled };
  }
}

module.exports = new AiFollowUpService();
