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
const DAY_MS = 24 * 60 * 60 * 1000;
const POLICY_CACHE_TTL_MS = 60 * 1000;
const APPROVAL_MODES = new Set(['auto', 'approve', 'suggest']);

// Platform defaults when no policy row exists (pre-deploy / new tenant).
const POLICY_DEFAULTS = Object.freeze({
  enabled: true,
  dailyCap: 3,
  maxDelayMinutes: MAX_DELAY_MINUTES,
  businessHourStart: null,
  businessHourEnd: null,
  timezone: null,
  approvalMode: 'auto',
});

function normalizeApprovalMode(value) {
  const mode = String(value || '').trim().toLowerCase();
  return APPROVAL_MODES.has(mode) ? mode : POLICY_DEFAULTS.approvalMode;
}

function mapPolicyRow(row) {
  if (!row) return { ...POLICY_DEFAULTS, isDefault: true, agentId: null, agentSlug: null };
  return {
    enabled: !!row.enabled,
    dailyCap: row.dailyCap,
    maxDelayMinutes: row.maxDelayMinutes,
    businessHourStart: row.businessHourStart ?? null,
    businessHourEnd: row.businessHourEnd ?? null,
    timezone: row.timezone || null,
    approvalMode: normalizeApprovalMode(row.approvalMode),
    isDefault: false,
    agentId: row.agentId || null,
    agentSlug: row.agentSlug || null,
  };
}

/** Validates a policy patch from the API. Returns { ok, value } or { ok:false, error }. */
function validatePolicyPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, error: 'policy body must be an object' };
  }
  const value = {};
  const has = (key) => key in patch && patch[key] !== undefined;
  if (has('enabled')) {
    if (typeof patch.enabled !== 'boolean') return { ok: false, error: 'enabled must be a boolean' };
    value.enabled = patch.enabled;
  }
  if (has('dailyCap')) {
    const n = Number(patch.dailyCap);
    if (!Number.isInteger(n) || n < 1 || n > 10) return { ok: false, error: 'dailyCap must be an integer 1..10' };
    value.dailyCap = n;
  }
  if (has('maxDelayMinutes')) {
    const n = Number(patch.maxDelayMinutes);
    if (!Number.isInteger(n) || n < MIN_DELAY_MINUTES || n > MAX_DELAY_MINUTES) {
      return { ok: false, error: `maxDelayMinutes must be an integer ${MIN_DELAY_MINUTES}..${MAX_DELAY_MINUTES}` };
    }
    value.maxDelayMinutes = n;
  }
  if (has('approvalMode')) {
    const mode = String(patch.approvalMode || '').trim().toLowerCase();
    if (!APPROVAL_MODES.has(mode)) return { ok: false, error: 'approvalMode must be auto|approve|suggest' };
    value.approvalMode = mode;
  }
  if (has('businessHourStart') || has('businessHourEnd')) {
    const start = patch.businessHourStart;
    const end = patch.businessHourEnd;
    if (start == null && end == null) {
      value.businessHourStart = null;
      value.businessHourEnd = null;
    } else {
      const s = Number(start);
      const e = Number(end);
      if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || s > 23 || e < 0 || e > 23 || s === e) {
        return { ok: false, error: 'businessHourStart/End must be integers 0..23 and different' };
      }
      value.businessHourStart = s;
      value.businessHourEnd = e;
    }
  }
  if (has('timezone')) {
    const tz = patch.timezone == null ? null : String(patch.timezone).trim();
    if (tz && tz.length > 64) return { ok: false, error: 'timezone is too long' };
    value.timezone = tz || null;
  }
  return { ok: true, value };
}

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
  async scheduleFollowUp({ companyId, phone, message, delayMinutes, customerId, templateName, reason, agentId, agentSlug, conversationId } = {}) {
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

      // Per-agent policy (disabled / max delay / caps / approval mode). Missing table or
      // row falls back to platform defaults, so scheduling never breaks pre-deploy.
      const policy = await this.getPolicy({ companyId, agentId, agentSlug });
      if (!policy.enabled) {
        return fail('AGENT_FOLLOWUP_DISABLED', 'AI follow-ups are disabled for this agent');
      }
      if (delay > policy.maxDelayMinutes) {
        return fail('INVALID_DELAY', `delayMinutes exceeds this agent's limit of ${policy.maxDelayMinutes}`);
      }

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

      // 3. Business hours: the per-agent policy wins, otherwise platform lead-follow-up settings.
      const settings = await safeQuery(() => prisma.leadFollowUpSettings.findUnique({ where: { companyId } }));
      const hours = policy.businessHourStart != null && policy.businessHourEnd != null
        ? {
            businessHourStart: policy.businessHourStart,
            businessHourEnd: policy.businessHourEnd,
            timezone: policy.timezone || settings?.timezone || 'UTC',
          }
        : settings;
      const scheduledAt = this._clampToBusinessHours(new Date(Date.now() + delay * 60 * 1000), hours);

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

      // 5. Caps: one open follow-up per phone, max policy.dailyCap created per 24h.
      const existingPending = await prisma.whatsAppNotificationQueue.findFirst({
        where: {
          companyId,
          recipientPhone: normalizedPhone,
          eventType: 'AI_FOLLOWUP',
          status: { in: ['PENDING', 'PENDING_APPROVAL'] },
        },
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
      if (createdLast24h >= policy.dailyCap) {
        return fail('CAP_EXCEEDED', `maximum ${policy.dailyCap} AI follow-ups per phone per 24h reached`);
      }

      // 6. Queue the row — the existing notification worker delivers it. In approve/suggest
      //    mode it waits for the merchant (PENDING_APPROVAL is never swept by the worker).
      const needsApproval = policy.approvalMode === 'approve' || policy.approvalMode === 'suggest';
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
          status: needsApproval ? 'PENDING_APPROVAL' : 'PENDING',
          customerId: customerId || contact?.customerId || null,
          // Attribution for the agent-profile "المتابعات" tab
          agentId: agentId || null,
          agentSlug: agentSlug || null,
          conversationId: conversationId || null,
          reason: reason || null,
        },
      });

      console.log(`🤖 [AI-FOLLOWUP] ${needsApproval ? 'Proposed' : 'Scheduled'} ${followup.id} for ${normalizedPhone} at ${scheduledAt.toISOString()}${reason ? ` (${reason})` : ''}`);
      return {
        success: true,
        followupId: followup.id,
        scheduledAt,
        pendingApproval: needsApproval,
        approvalMode: policy.approvalMode,
      };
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
      where: { companyId, recipientPhone: normalizedPhone, eventType: 'AI_FOLLOWUP', status: { in: ['PENDING', 'PENDING_APPROVAL'] } },
      data: { status: 'CANCELLED', processedAt: new Date(), lastError: reason },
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
      where: { companyId, customerId, eventType: 'AI_FOLLOWUP', status: { in: ['PENDING', 'PENDING_APPROVAL'] } },
      data: { status: 'CANCELLED', processedAt: new Date(), lastError: reason },
    });
    const cancelled = result?.count || 0;
    if (cancelled > 0) {
      console.log(`⏭️ [AI-FOLLOWUP] Cancelled ${cancelled} pending follow-up(s) for customer ${customerId} (${reason})`);
    }
    return { success: true, cancelled };
  }

  /** Agent filter shared by list + counts (rows may carry agentId, agentSlug, or both). */
  _agentWhere(agentId, agentSlug) {
    const clauses = [];
    if (agentId) clauses.push({ agentId });
    if (agentSlug) clauses.push({ agentSlug });
    if (!clauses.length) return {};
    if (clauses.length === 1) return clauses[0];
    return { OR: clauses };
  }

  /**
   * Read-side for the agent-profile "المتابعات" tab.
   * @returns {{items: object[], counts: {pending:number,sent:number,cancelled:number,failed:number,total:number}, total:number}}
   */
  async listFollowUps({ companyId, agentId, agentSlug, status, limit = 50, offset = 0 } = {}) {
    const emptyCounts = () => ({ pending: 0, pendingApproval: 0, sent: 0, cancelled: 0, failed: 0, total: 0 });
    const empty = { items: [], counts: emptyCounts(), total: 0 };
    if (!companyId) return empty;

    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const skip = Math.max(Number(offset) || 0, 0);
    const baseWhere = { companyId, eventType: 'AI_FOLLOWUP', ...this._agentWhere(agentId, agentSlug) };
    const where = status && status !== 'ALL' ? { ...baseWhere, status } : baseWhere;

    const [rows, total, grouped] = await Promise.all([
      this.prisma.whatsAppNotificationQueue.findMany({
        where,
        orderBy: [{ scheduledAt: 'desc' }],
        take,
        skip,
        select: {
          id: true, agentId: true, agentSlug: true, conversationId: true, customerId: true,
          recipientName: true, recipientPhone: true, content: true, status: true,
          scheduledAt: true, createdAt: true, processedAt: true, reason: true, lastError: true,
        },
      }),
      this.prisma.whatsAppNotificationQueue.count({ where }),
      this.prisma.whatsAppNotificationQueue.groupBy({ by: ['status'], where: baseWhere, _count: { _all: true } }),
    ]);

    const counts = { pending: 0, pendingApproval: 0, sent: 0, cancelled: 0, failed: 0, total: 0 };
    for (const row of grouped || []) {
      const key = String(row.status || '').toLowerCase();
      const n = row?._count?._all || 0;
      if (key === 'pending_approval') counts.pendingApproval = n;
      else if (key in counts) counts[key] = n;
      counts.total += n;
    }
    return { items: rows, counts, total };
  }

  // ── Per-agent policy ──────────────────────────────────────────────────────

  _scopeKey(agentId, agentSlug) {
    return String(agentId || '').trim() || String(agentSlug || '').trim() || 'default';
  }

  _hoursSettingsFromPolicy(policy) {
    if (policy?.businessHourStart == null || policy?.businessHourEnd == null) return null;
    return {
      businessHourStart: policy.businessHourStart,
      businessHourEnd: policy.businessHourEnd,
      timezone: policy.timezone || 'UTC',
    };
  }

  /** Effective policy: agentId row -> agentSlug row -> company default row -> platform defaults. */
  async getPolicy({ companyId, agentId, agentSlug } = {}) {
    const fallback = { ...POLICY_DEFAULTS, isDefault: true, agentId: agentId || null, agentSlug: agentSlug || null };
    if (!companyId) return fallback;
    if (!this._policyCache) this._policyCache = new Map();
    const cacheKey = `${companyId}:${agentId || ''}:${agentSlug || ''}`;
    const cached = this._policyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.policy;

    try {
      const scopes = [];
      const idKey = String(agentId || '').trim();
      const slugKey = String(agentSlug || '').trim();
      if (idKey) scopes.push(idKey);
      if (slugKey) scopes.push(slugKey);
      scopes.push('default');
      const rows = await this.prisma.agentFollowUpPolicy.findMany({
        where: { companyId, scopeKey: { in: [...new Set(scopes)] } },
      });
      const byKey = new Map((rows || []).map((row) => [row.scopeKey, row]));
      const chosen = scopes.map((scope) => byKey.get(scope)).find(Boolean) || null;
      const policy = chosen ? mapPolicyRow(chosen) : fallback;
      this._policyCache.set(cacheKey, { policy, expiresAt: Date.now() + POLICY_CACHE_TTL_MS });
      return policy;
    } catch (error) {
      // Missing table before deploy / DB hiccup -> defaults; never break scheduling.
      return fallback;
    }
  }

  /** Create or update the policy row for this agent scope (or the company default). */
  async upsertPolicy({ companyId, agentId, agentSlug, patch = {} } = {}) {
    if (!companyId) return { success: false, errorCode: 'INVALID_COMPANY', error: 'companyId is required' };
    const validation = validatePolicyPatch(patch);
    if (!validation.ok) return { success: false, errorCode: 'INVALID_POLICY', error: validation.error };
    const scopeKey = this._scopeKey(agentId, agentSlug);
    const scope = {
      companyId,
      scopeKey,
      agentId: String(agentId || '').trim() || null,
      agentSlug: String(agentSlug || '').trim() || null,
    };
    try {
      const row = await this.prisma.agentFollowUpPolicy.upsert({
        where: { companyId_scopeKey: { companyId, scopeKey } },
        update: { ...validation.value, updatedAt: new Date() },
        create: { ...scope, ...validation.value },
      });
      if (this._policyCache) this._policyCache.clear();
      return { success: true, policy: mapPolicyRow(row) };
    } catch (error) {
      console.error('❌ [AI-FOLLOWUP] upsertPolicy failed:', error.message);
      return { success: false, errorCode: 'INTERNAL_ERROR', error: error.message };
    }
  }

  /** Merchant approves a PENDING_APPROVAL follow-up: re-arm it relative to the approval time. */
  async approveById({ companyId, id } = {}) {
    if (!companyId || !id) return { success: false, errorCode: 'NOT_FOUND', error: 'missing companyId or id' };
    const row = await this.prisma.whatsAppNotificationQueue.findFirst({
      where: { id, companyId, eventType: 'AI_FOLLOWUP', status: 'PENDING_APPROVAL' },
      select: { id: true, scheduledAt: true, createdAt: true, agentId: true, agentSlug: true },
    });
    if (!row) {
      const exists = await this.prisma.whatsAppNotificationQueue.findFirst({
        where: { id, companyId, eventType: 'AI_FOLLOWUP' },
        select: { status: true },
      });
      if (!exists) return { success: false, errorCode: 'NOT_FOUND', error: 'follow-up not found' };
      return { success: false, errorCode: 'NOT_PENDING_APPROVAL', error: `follow-up is ${exists.status}` };
    }

    const policy = await this.getPolicy({ companyId, agentId: row.agentId, agentSlug: row.agentSlug });
    const proposedMs = new Date(row.scheduledAt).getTime() - new Date(row.createdAt).getTime();
    const delayMs = Math.min(Math.max(proposedMs, MIN_DELAY_MINUTES * 60000), policy.maxDelayMinutes * 60000);
    let scheduledAt = new Date(Date.now() + delayMs);
    const hours = this._hoursSettingsFromPolicy(policy);
    if (hours) scheduledAt = this._clampToBusinessHours(scheduledAt, hours);

    const updated = await this.prisma.whatsAppNotificationQueue.updateMany({
      where: { id, companyId, eventType: 'AI_FOLLOWUP', status: 'PENDING_APPROVAL' },
      data: { status: 'PENDING', scheduledAt, processedAt: null, lastError: null },
    });
    if (!updated?.count) return { success: false, errorCode: 'NOT_PENDING_APPROVAL', error: 'follow-up is no longer awaiting approval' };
    console.log(`✅ [AI-FOLLOWUP] Approved ${id} -> PENDING at ${scheduledAt.toISOString()}`);
    return { success: true, id, status: 'PENDING', scheduledAt };
  }

  /** Merchant rejects a PENDING_APPROVAL follow-up. */
  async rejectById({ companyId, id, reason = 'REJECTED_BY_MERCHANT' } = {}) {
    if (!companyId || !id) return { success: false, errorCode: 'NOT_FOUND', error: 'missing companyId or id' };
    const result = await this.prisma.whatsAppNotificationQueue.updateMany({
      where: { id, companyId, eventType: 'AI_FOLLOWUP', status: 'PENDING_APPROVAL' },
      data: { status: 'CANCELLED', processedAt: new Date(), lastError: reason },
    });
    if (result?.count) return { success: true, id, status: 'CANCELLED' };
    const exists = await this.prisma.whatsAppNotificationQueue.findFirst({
      where: { id, companyId, eventType: 'AI_FOLLOWUP' },
      select: { status: true },
    });
    if (!exists) return { success: false, errorCode: 'NOT_FOUND', error: 'follow-up not found' };
    return { success: false, errorCode: 'NOT_PENDING_APPROVAL', error: `follow-up is ${exists.status}` };
  }

  /** Merchant cancel from the UI. PENDING or PENDING_APPROVAL only. */
  async cancelById({ companyId, id, reason = 'CANCELLED_BY_MERCHANT' } = {}) {
    if (!companyId || !id) return { success: false, errorCode: 'NOT_FOUND', error: 'missing companyId or id' };
    const result = await this.prisma.whatsAppNotificationQueue.updateMany({
      where: { id, companyId, eventType: 'AI_FOLLOWUP', status: { in: ['PENDING', 'PENDING_APPROVAL'] } },
      data: { status: 'CANCELLED', processedAt: new Date(), lastError: reason },
    });
    if ((result?.count || 0) > 0) return { success: true, id, status: 'CANCELLED' };

    const row = await this.prisma.whatsAppNotificationQueue.findFirst({
      where: { id, companyId, eventType: 'AI_FOLLOWUP' },
      select: { status: true },
    });
    if (!row) return { success: false, errorCode: 'NOT_FOUND', error: 'follow-up not found' };
    return { success: false, errorCode: 'NOT_PENDING', error: `follow-up is ${row.status}` };
  }
}

const service = new AiFollowUpService();
// Shared with the API layer so policy defaults/limits are not duplicated.
service.POLICY_DEFAULTS = POLICY_DEFAULTS;
service.APPROVAL_MODES = [...APPROVAL_MODES];
service.POLICY_LIMITS = {
  dailyCapMin: 1,
  dailyCapMax: 10,
  maxDelayMax: MAX_DELAY_MINUTES,
  minDelay: MIN_DELAY_MINUTES,
};

module.exports = service;
