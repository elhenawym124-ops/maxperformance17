/**
 * @module agentApprovalRoutes
 * @description API routes for managing AI agent tool approval requests.
 * All approval management goes through the Python ai-service.
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const aiSdkClient = require('../services/aiSdkClient');
const aiSessionService = require('../services/aiSessionService');
const agentStudioSessionService = require('../services/agentStudioSessionService');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { inCompany } = require('../utils/companyLink');
const agentRealtimeBus = require('../services/agentRealtimeBus');
const agentTrustPolicyService = require('../services/agentTrustPolicyService');
const agentDesktopBridgeService = require('../services/agentDesktopBridgeService');
const marketingCopilotSessionService = require('../services/marketingCopilotSessionService');
const teamRoomSessionService = require('../services/teamRoomSessionService');
const teamRoomEventBus = require('../services/teamRoomEventBus');
const { hasPermission } = require('../services/permissionService');

router.use(verifyToken.authenticateToken);

// What any employee may approve. Everything else, and every tool added later, needs a manager:
// money, prices, order cancellation, staff and agent settings, email, partners, connections.
const STAFF_APPROVAL_TOOLS = new Set([
  'order_create_draft',
  'order_set_preparation_hold',
  'shipping_thread_reply',
  'product_create',
  'product_update',
  'product_configure_conversion',
  'inventory_adjust',
  'discount_create_draft',
  'competitor_generate_report',
  'competitor_save',
  'competitor_schedule_tracking',
  'knowledge_create_faq',
  'knowledge_create_policy',
  'scheduler_create_job',
  'agency_task_create',
  'agency_task_update',
  'facebook_ad_create_draft',
  'facebook_ad_schedule_review',
  'hr_leave_request_create',
  'hr_permission_request_create',
  'hr_advance_request_create',
  'hotel_reserve',
  'hotel_cancel_reservation',
  'booking_appointment_update_status',
  'education_enroll',
  'education_schedule_session',
  'education_cancel_session',
]);

// These run on the computer and in the browser of the person who asked, so besides a manager only that
// person may approve them.
const OWN_COMPUTER_TOOLS = new Set([
  'desktop_browser_act',
  'desktop_workspace_write',
  'desktop_local_mcp_call',
  'browser_fill_and_click',
  'browser_submit_form',
]);

const APPROVER_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER', 'SUPER_ADMIN']);

// Ads are also decided by staff who hold the campaigns permission, as in facebookAdsRoutes.
const AD_TOOLS = new Set([
  'facebook_ad_create_full_draft',
  'facebook_ad_publish_draft',
  'facebook_ad_delete_draft',
  'facebook_ad_update_status',
  'facebook_ad_update_budget',
  'facebook_ad_bulk_action',
  'facebook_ad_account_connect',
  'storefront_pixel_configure',
  'tiktok_ads_update_status',
  'tiktok_ads_update_budget',
  'google_ads_update_status',
  'google_ads_update_budget',
]);

// Demo Day lead distribution is decided by the supervisor who holds the Demo Day permission.
const EDUCATION_DEMO_LEAD_TOOLS = new Set(['education_demo_lead_assign']);

const isApprover = (user) => APPROVER_ROLES.has(String(user?.role || '').toUpperCase());

/** `tool` and `askedBy` are the ones stored with the request, never what the caller names. */
function mayApprove(user, tool, askedBy = null) {
  if (isApprover(user)) return true;
  if (OWN_COMPUTER_TOOLS.has(tool)) return Boolean(askedBy && user?.id) && askedBy === String(user.id);
  if (AD_TOOLS.has(tool)) return hasPermission(user?.userPermissions, 'marketing.campaigns');
  if (EDUCATION_DEMO_LEAD_TOOLS.has(tool)) return hasPermission(user?.userPermissions, 'education.demoday.manage');
  return STAFF_APPROVAL_TOOLS.has(tool);
}

/** The pending requests of the company: id -> the tool that will run and who asked for it. */
async function pendingTools(companyId) {
  const { approvals } = await aiSdkClient.listApprovals({ companyId, status: 'pending' });
  return new Map(approvals.map((row) => [
    String(row.draft_id || row.id),
    {
      tool: String(row.action_type || '').toLowerCase().replace(/\./g, '_'),
      askedBy: row.action_args?.user_id ? String(row.action_args.user_id) : null,
    },
  ]));
}

const FORBIDDEN_CONSUMER_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'PATIENT', 'PARENT']);
router.use((req, res, next) => {
  const role = String(req.user?.role || '').toUpperCase();
  if (role && FORBIDDEN_CONSUMER_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      error: 'FORBIDDEN_ROLE',
      message: 'غير مصرح لهذا الدور بالوصول إلى بوابة موافقات الوكلاء',
    });
  }
  next();
});

function resolveTenantCompanyId(req) {
  const isSuperAdmin = String(req.user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  // Match agentControlRoutes:getCompanyId — chosen company query param overrides SUPER_ADMIN's default company.
  if (isSuperAdmin && req.query?.companyId) return String(req.query.companyId);
  if (req.user?.companyId) return req.user.companyId;
  if (req.companyId) return req.companyId;
  if (isSuperAdmin) {
    return req.headers['x-company-id'] || req.body?.companyId || null;
  }
  return null;
}

function isAiServiceEnabled(companyId) {
  const mode = String(process.env.AI_SERVICE_MODE || '').trim().toLowerCase();
  if (mode === 'off') return false;
  if (mode === 'primary') return true;
  const enabled = (process.env.AI_SERVICE_ENABLED_COMPANIES || '').split(',').map(s => s.trim()).filter(Boolean);
  if (enabled.length === 0 || enabled.includes(companyId)) return true;
  return false;
}

function extractToolFromDraftId(draftId) {
  const parts = String(draftId || '').split(':');
  return parts.length >= 3 ? parts[2] : String(draftId || '');
}

function mapApprovalRow(row) {
  let params = {};
  try {
    params = typeof row.inputSnapshot === 'string' ? JSON.parse(row.inputSnapshot) : (row.inputSnapshot || {});
  } catch (_) {
    params = {};
  }
  let meta = {};
  try {
    meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {});
  } catch (_) {
    meta = {};
  }

  return {
    id: row.id,
    draft_id: row.id,
    company_id: row.companyId,
    thread_id: row.conversationId || '',
    action_type: row.toolName,
    action_args: params,
    toolName: row.toolName,
    params,
    reasoning: row.reason || meta.reasoning || '',
    estimatedImpact: meta.estimatedImpact || 'Unknown',
    status: (row.status || 'PENDING').toLowerCase(),
    channel: row.channel || 'dashboard',
    source: row.source || 'ai_agent',
    agentId: meta.agentId || meta.agent_id || params.agent_id || params.agentId || null,
    created_at: row.createdAt ? row.createdAt.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    conversationId: row.conversationId || '',
  };
}

function buildApprovalNote({ approved, result, draftId }) {
  const tool = result?.action_type || extractToolFromDraftId(draftId);
  // Merchants read these notes inside the chat: never show a tool id.
  const toolLabel = APPROVAL_ACTION_LABELS[tool] || tool;
  if (!approved) {
    return `[بوابة الموافقات] تم رفض الإجراء «${toolLabel}» ولم يُنفَّذ.`;
  }
  if (result?.status === 'ok') {
    if (result.partial) {
      return `[بوابة الموافقات] تم اعتماد «${toolLabel}» واتنفذ جزء منه بس — ${result.result_summary}`;
    }
    const summary = result?.result_summary ? ` — ${result.result_summary}` : '';
    return `[بوابة الموافقات] تم اعتماد وتنفيذ الإجراء «${toolLabel}» بنجاح${summary}. الإجراء اتنفذ فعليًا في النظام.`;
  }
  // The service already says WHY execution failed in result_summary; hiding it
  // left owners with "حدث خطأ" and no way to act. Surface it, and never
  // present a bare tool id.
  const failureDetail = result?.result_summary || result?.reply || 'خطأ غير متوقع';
  console.error('[AgentApprovals] execution failed:', tool, '::', failureDetail);
  return `[بوابة الموافقات] تم اعتماد «${toolLabel}» لكن التنفيذ فشل (${failureDetail}) — يُرجى إعادة المحاولة أو مراجعة السبب.`;
}

async function mirrorApprovalOutcome(companyId, threadId, note, drafts = null) {
  if (!threadId || !note) return;
  try {
    // Only mirror into an existing chat session — approvals raised from
    // non-session threads (e.g. run-task traces) have no ledger to show the
    // note in, and appending would create an orphan session row.
    const existing = await agentStudioSessionService.getSession(companyId, threadId);
    if (!existing) {
      // The media buyer chat on the ads page keeps its sessions in a store of its own.
      if (await marketingCopilotSessionService.getSession(companyId, threadId)) {
        await marketingCopilotSessionService.appendMessage(companyId, threadId, {
          sender: 'agent',
          text: note,
          toolCalls: drafts ? [{ tool: 'facebook_ad_create_full_draft', status: 'success', result: { drafts } }] : null,
        });
        return;
      }
      console.warn('[AgentApprovals] Skipping mirror: no chat session for thread', threadId);
      return;
    }
    await aiSessionService.appendMessage(companyId, threadId, {
      sender: 'assistant',
      text: note,
    });
  } catch (ledgerErr) {
    console.warn('[AgentApprovals] Failed to mirror approval outcome into session:', ledgerErr.message);
  }
}

// An approved draft is executed right away, so it is stored under its outcome, never as "approved".
const APPROVED_STATUSES = ['approved', 'executing', 'completed', 'executed', 'failed', 'blocked'];

async function listCompanyApprovals(companyId, requested) {
  const statuses = requested === 'approved' ? APPROVED_STATUSES : [requested];
  const status = statuses.join(',');
  if (isAiServiceEnabled(companyId)) return (await aiSdkClient.listApprovals({ companyId, status })).approvals;

  // Agent drafts live in the AI service for every company; the env allowlist is only a rollout switch.
  const drafts = await aiSdkClient.listApprovals({ companyId, status }).catch((err) => {
    console.error('[AgentApprovals] AI service drafts unavailable:', err.message);
    return { approvals: [] };
  });
  const rows = await getSharedPrismaClient().aiToolApprovalRequest.findMany({
    where: {
      companyId,
      status: { in: statuses.flatMap((s) => [s, s.toUpperCase()]) },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return [...drafts.approvals, ...rows.map(mapApprovalRow)];
}

router.get('/', async (req, res) => {
  try {
    const companyId = resolveTenantCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const approvals = await listCompanyApprovals(companyId, String(req.query.status || 'pending').toLowerCase());
    return res.json({ success: true, approvals, count: approvals.length });
  } catch (error) {
    console.error('[AgentApprovals] Error listing approvals:', error.message);
    res.status(500).json({ error: 'Failed to list approvals' });
  }
});

router.post('/:id/approve', async (req, res) => {
  try {
    const companyId = resolveTenantCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });

    if (!isAiServiceEnabled(companyId)) {
      // The env allowlist is a rollout switch, not a health probe. When the
      // Python service is actually up, approvals still have to work.
      const healthy = await aiSdkClient.healthCheck({ retries: 0, timeoutMs: 3000 }).catch(() => false);
      if (!healthy) {
        return res.status(409).json({
          error: 'AI_SERVICE_OFF',
          message: 'خدمة الذكاء الاصطناعي غير متاحة دلوقتي — جرّب الاعتماد بعد لحظات.',
        });
      }
    }

    const decidedBy = req.user?.username || 'merchant';

    // Authority gate: cancelling/refunding an order or changing a price must be
    // approved by an owner/admin, never by any employee who happens to see the
    // approval card. Live case ORD-357232-264 showed the card had no role check.
    const userRole = String(req.user?.role || '').toUpperCase();
    let requestedTool = '';
    let askedBy = null;
    if (!isApprover(req.user)) {
      // What will run is what was stored. The tool named in the body is the caller's word: an
      // employee could get a refund through by calling it something harmless.
      const pending = await pendingTools(companyId);
      if (!pending.has(req.params.id)) {
        return res.status(409).json({
          success: false,
          error: 'APPROVAL_NOT_PENDING',
          message: 'هذا الطلب لم يعد بانتظار قرار.',
        });
      }
      ({ tool: requestedTool, askedBy } = pending.get(req.params.id));
    }
    if (!mayApprove(req.user, requestedTool, askedBy)) {
      try {
        const prisma = getSharedPrismaClient();
        await prisma.activityLog.create({
          data: {
            companyId,
            userId: req.user?.id || null,
            category: 'GOVERNANCE',
            action: 'AGENT_APPROVAL_DENIED_FORBIDDEN_ROLE',
            description: `Approval denied for ${requestedTool || 'unknown tool'} — role ${userRole || 'UNKNOWN'} not allowed`,
            targetType: 'DRAFT',
            targetId: req.params.id,
            severity: 'HIGH',
            isSuccess: false,
            metadata: JSON.stringify({ draftId: req.params.id, tool: requestedTool, role: userRole }),
          },
        });
      } catch (auditErr) {
        console.warn('[AgentApprovals] denial audit failed:', auditErr.message);
      }
      return res.status(403).json({
        success: false,
        error: 'APPROVAL_FORBIDDEN',
        message: EDUCATION_DEMO_LEAD_TOOLS.has(requestedTool)
          ? 'اعتماد توزيع ليدز الديمو داي متاح للمدير أو لمن لديه صلاحية إدارة الديمو داي.'
          : (AD_TOOLS.has(requestedTool)
            ? 'اعتماد إجراءات الإعلانات متاح للمدير أو لمن لديه صلاحية إدارة الحملات.'
            : 'هذا الإجراء الحسّاس (أوردر/سعر/تعديل مهارات أو هوية الوكيل) متاح للمالك أو المدير فقط.'),
      });
    }

    // Enforce conflictGroupId mutual exclusion for Team Room sibling drafts with atomic lock (H11 / R2-C2)
    let cgLockToken = null;
    let lockedRunId = null;
    let lockedGroupId = null;
    let resumeResult;
    let approvedNote;
    let drafts = null;

    try {
      if (typeof teamRoomSessionService.findDraftConflictContext === 'function') {
        const conflictCtx = await teamRoomSessionService
          .findDraftConflictContext(companyId, [req.params.id])
          .catch(() => null);
        const draftInfo = conflictCtx?.get?.(String(req.params.id));
        if (draftInfo?.conflictGroupId) {
          const preApprovedSibling = (draftInfo.siblings || []).find(
            (s) => String(s?.id || s?.draftId || '') !== String(req.params.id) && s?.status === 'approved',
          );
          if (preApprovedSibling) {
            const conflictingDraftId = String(preApprovedSibling.id || preApprovedSibling.draftId);
            return res.status(409).json({
              success: false,
              error: 'DRAFT_CONFLICT_GROUP_ALREADY_APPROVED',
              conflictGroupId: draftInfo.conflictGroupId,
              conflictingDraftId,
              message: `لا يمكن اعتماد هذا الإجراء لأنه يتعارض مع مسودة أخرى تم اعتمادها بالفعل (${conflictingDraftId}) ضمن نفس مجموعة التعارض (${draftInfo.conflictGroupId}).`,
            });
          }

          if (typeof teamRoomEventBus.acquireConflictGroupLock === 'function') {
            const lockRes = await teamRoomEventBus.acquireConflictGroupLock(
              companyId,
              draftInfo.runId,
              draftInfo.conflictGroupId,
              60,
            );
            if (!lockRes?.acquired) {
              return res.status(409).json({
                success: false,
                error: 'DRAFT_CONFLICT_GROUP_LOCKED',
                conflictGroupId: draftInfo.conflictGroupId,
                message: `يتم حاليًا اعتماد مسودة متعارضة أخرى ضمن نفس مجموعة التعارض (${draftInfo.conflictGroupId}) — أعد المحاولة بعد لحظات.`,
              });
            }
            cgLockToken = lockRes.token;
            lockedRunId = draftInfo.runId;
            lockedGroupId = draftInfo.conflictGroupId;
          }

          // Re-check under the lock to eliminate TOCTOU race with concurrent sibling approval
          const freshCtx = await teamRoomSessionService
            .findDraftConflictContext(companyId, [req.params.id])
            .catch(() => null);
          const freshInfo = freshCtx?.get?.(String(req.params.id)) || draftInfo;
          const alreadyApprovedSibling = (freshInfo.siblings || []).find(
            (s) => String(s?.id || s?.draftId || '') !== String(req.params.id) && s?.status === 'approved',
          );
          if (alreadyApprovedSibling) {
            const conflictingDraftId = String(alreadyApprovedSibling.id || alreadyApprovedSibling.draftId);
            return res.status(409).json({
              success: false,
              error: 'DRAFT_CONFLICT_GROUP_ALREADY_APPROVED',
              conflictGroupId: freshInfo.conflictGroupId || draftInfo.conflictGroupId,
              conflictingDraftId,
              message: `لا يمكن اعتماد هذا الإجراء لأنه يتعارض مع مسودة أخرى تم اعتمادها بالفعل (${conflictingDraftId}) ضمن نفس مجموعة التعارض (${freshInfo.conflictGroupId || draftInfo.conflictGroupId}).`,
            });
          }
        }
      }

      resumeResult = await aiSdkClient.resumeWorkflow({
        companyId,
        threadId: req.body.threadId || null,
        draftId: req.params.id,
        approved: true,
        reason: req.body.reason,
        decidedBy,
        // A tool the agent asked for: lent to this conversation, or added for good.
        duration: ['task', 'always'].includes(req.body.duration) ? req.body.duration : undefined,
      });

      // Mirror the outcome into the chat session ledger so the merchant and the
      // agent see the executed action instead of re-asking for approval.
      approvedNote = buildApprovalNote({ approved: true, result: resumeResult, draftId: req.params.id });
      drafts = resumeResult?.drafts || null;
      await mirrorApprovalOutcome(companyId, req.body.threadId || null, approvedNote, drafts);
      const syncedApproveStatus = resumeResult?.status && resumeResult.status !== 'ok' ? 'failed' : 'approved';
      await teamRoomSessionService
        .syncDraftDecisionByDraftId(companyId, req.params.id, { status: syncedApproveStatus, note: approvedNote, decidedBy })
        .catch(() => null);
    } finally {
      if (
        cgLockToken &&
        lockedRunId &&
        lockedGroupId &&
        typeof teamRoomEventBus.releaseConflictGroupLock === 'function'
      ) {
        await teamRoomEventBus
          .releaseConflictGroupLock(companyId, lockedRunId, lockedGroupId, cgLockToken)
          .catch(() => {});
      }
    }

    try {
      const prisma = getSharedPrismaClient();
      await prisma.activityLog.create({
        data: {
          companyId,
          userId: req.user?.id || null,
          category: 'GOVERNANCE',
          action: 'AGENT_APPROVAL_GRANTED',
          description: `تم اعتماد «${APPROVAL_ACTION_LABELS[String(req.body.tool || '').toLowerCase()] || 'إجراء'}» بواسطة ${decidedBy}`,
          targetType: 'DRAFT',
          targetId: req.params.id,
          severity: 'MEDIUM',
          isSuccess: true,
          metadata: JSON.stringify({
            draftId: req.params.id,
            threadId: req.body.threadId || null,
            reason: req.body.reason || null,
            decidedBy,
            tool: req.body.tool || null,
            args: req.body.args || null,
            // Without this the agent's history cannot show its own self-edits.
            agentId: req.body.agentId || null,
          }),
        },
      });
    } catch (auditErr) {
      console.warn('[AgentApprovals] Failed to record activity log for approval:', auditErr.message);
    }

    agentRealtimeBus.emitApprovalDecided(companyId, { id: req.params.id, approved: true });
    return res.json({ success: true, message: 'Approved successfully', note: approvedNote, approvalStatus: resumeResult?.status || null, ...(drafts && { drafts }) });
  } catch (error) {
    console.error('[AgentApprovals] Error approving:', error.message);
    res.status(502).json({ error: 'AI service approval failed', detail: error.message });
  }
});

router.post('/:id/reject', async (req, res) => {
  try {
    const companyId = resolveTenantCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });

    if (!isAiServiceEnabled(companyId)) {
      const healthy = await aiSdkClient.healthCheck({ retries: 0, timeoutMs: 3000 }).catch(() => false);
      if (!healthy) {
        return res.status(409).json({
          error: 'AI_SERVICE_OFF',
          message: 'خدمة الذكاء الاصطناعي غير متاحة دلوقتي — جرّب الرفض بعد لحظات.',
        });
      }
    }

    const decidedBy = req.user?.username || 'merchant';
    const rejectResult = await aiSdkClient.resumeWorkflow({
      companyId,
      threadId: req.body.threadId || null,
      draftId: req.params.id,
      approved: false,
      reason: req.body.reason || null,
      decidedBy,
    });

    const rejectedNote = buildApprovalNote({ approved: false, result: rejectResult, draftId: req.params.id });
    await mirrorApprovalOutcome(companyId, req.body.threadId || null, rejectedNote);
    await teamRoomSessionService
      .syncDraftDecisionByDraftId(companyId, req.params.id, { status: 'rejected', note: rejectedNote, decidedBy })
      .catch(() => null);

    try {
      const prisma = getSharedPrismaClient();
      await prisma.activityLog.create({
        data: {
          companyId,
          userId: req.user?.id || null,
          category: 'GOVERNANCE',
          action: 'AGENT_APPROVAL_REJECTED',
          description: `تم رفض «${APPROVAL_ACTION_LABELS[String(req.body.tool || '').toLowerCase()] || 'إجراء'}» بواسطة ${decidedBy}`,
          targetType: 'DRAFT',
          targetId: req.params.id,
          severity: 'MEDIUM',
          isSuccess: true,
          metadata: JSON.stringify({
            draftId: req.params.id,
            threadId: req.body.threadId || null,
            reason: req.body.reason || null,
            decidedBy,
            tool: req.body.tool || null,
            agentId: req.body.agentId || null,
          }),
        },
      });
    } catch (auditErr) {
      console.warn('[AgentApprovals] Failed to record activity log for rejection:', auditErr.message);
    }

    agentRealtimeBus.emitApprovalDecided(companyId, { id: req.params.id, approved: false });
    return res.json({ success: true, message: 'Rejected successfully', note: rejectedNote });
  } catch (error) {
    console.error('[AgentApprovals] Error rejecting:', error.message);
    res.status(502).json({ error: 'AI service rejection failed', detail: error.message });
  }
});

// ── v3.2.0: Server-guarded Batch Approve (non-sensitive or explicitly owner-approved) ──
router.post('/batch-approve', async (req, res) => {
  try {
    const companyId = resolveTenantCompanyId(req);
    if (!companyId) return res.status(400).json({ error: 'companyId is required' });
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ success: false, error: 'اختر طلب اعتماد واحدًا على الأقل' });

    const decidedBy = req.user?.username || 'merchant';
    const pending = await pendingTools(companyId);
    const slicedItems = items.slice(0, 25);

    // Enforce conflictGroupId mutual exclusion across batch items & already-approved Team Room siblings (H11 / R2-C2)
    let conflictCtx = null;
    if (typeof teamRoomSessionService.findDraftConflictContext === 'function') {
      const requestedIds = slicedItems.map((it) => String(it?.id || '').trim()).filter(Boolean);
      conflictCtx = await teamRoomSessionService
        .findDraftConflictContext(companyId, requestedIds)
        .catch(() => null);
      if (conflictCtx && conflictCtx.size > 0) {
        const seenGroups = new Map(); // `${runId}::${conflictGroupId}` -> first draftId
        for (const id of requestedIds) {
          const info = conflictCtx.get(id);
          if (!info?.conflictGroupId) continue;
          const alreadyApprovedSibling = (info.siblings || []).find(
            (s) => String(s?.id || s?.draftId || '') !== id && s?.status === 'approved',
          );
          if (alreadyApprovedSibling) {
            const conflictingDraftId = String(alreadyApprovedSibling.id || alreadyApprovedSibling.draftId);
            return res.status(409).json({
              success: false,
              error: 'DRAFT_CONFLICT_GROUP_ALREADY_APPROVED',
              conflictGroupId: info.conflictGroupId,
              conflictingDraftId,
              message: `لا يمكن اعتماد المسودة (${id}) لأنها تتعارض مع مسودة معتمدة بالفعل (${conflictingDraftId}) ضمن نفس مجموعة التعارض (${info.conflictGroupId}).`,
            });
          }
          const groupKey = `${info.runId}::${info.conflictGroupId}`;
          if (seenGroups.has(groupKey) && seenGroups.get(groupKey) !== id) {
            return res.status(409).json({
              success: false,
              error: 'DRAFT_CONFLICT_GROUP_BATCH_DUPLICATE',
              conflictGroupId: info.conflictGroupId,
              conflictingDraftIds: [seenGroups.get(groupKey), id],
              message: `لا يمكن اعتماد أكثر من مسودة متعارضة ضمن نفس مجموعة التعارض (${info.conflictGroupId}) في دفعة واحدة — اختر مسودة واحدة فقط.`,
            });
          }
          seenGroups.set(groupKey, id);
        }
      }
    }

    const results = [];
    for (const item of slicedItems) {
      const id = String(item?.id || '').trim();
      if (!id) continue;
      const { tool, askedBy } = pending.get(id) || {};
      if (!tool) {
        results.push({ id, ok: false, error: 'هذا الطلب لم يعد بانتظار قرار' });
        continue;
      }
      if (agentTrustPolicyService.NEVER_AUTO_APPROVE_TOOLS.has(tool)) {
        results.push({ id, ok: false, error: 'هذه الأداة عالية الحساسية وتتطلب اعتمادًا فرديًا مباشرًا' });
        continue;
      }
      if (!mayApprove(req.user, tool, askedBy)) {
        results.push({ id, ok: false, error: 'يتطلب اعتماد مالك الشركة أو المدير العام' });
        continue;
      }

      let itemCgLock = null;
      let itemLockedRunId = null;
      let itemLockedGroupId = null;
      try {
        // R2-C2: Acquire per-item conflict-group lock & re-check under lock (never return 409 mid-loop)
        const itemInfo = conflictCtx?.get?.(id);
        if (itemInfo?.conflictGroupId) {
          itemLockedRunId = itemInfo.runId;
          itemLockedGroupId = itemInfo.conflictGroupId;
          if (typeof teamRoomEventBus.acquireConflictGroupLock === 'function') {
            const lockRes = await teamRoomEventBus.acquireConflictGroupLock(
              companyId,
              itemLockedRunId,
              itemLockedGroupId,
              60,
            );
            if (!lockRes?.acquired) {
              results.push({
                id,
                ok: false,
                error: `يتم حاليًا معالجة اعتماد لمسودة متعارضة ضمن نفس مجموعة التعارض (${itemLockedGroupId})`,
              });
              continue;
            }
            itemCgLock = lockRes.token;
          }
          if (typeof teamRoomSessionService.findDraftConflictContext === 'function') {
            const freshCtx = await teamRoomSessionService
              .findDraftConflictContext(companyId, [id])
              .catch(() => null);
            const freshInfo = freshCtx?.get?.(id) || itemInfo;
            const newlyApprovedSibling = (freshInfo.siblings || []).find(
              (s) => String(s?.id || s?.draftId || '') !== id && s?.status === 'approved',
            );
            if (newlyApprovedSibling) {
              const conflictingDraftId = String(newlyApprovedSibling.id || newlyApprovedSibling.draftId);
              results.push({
                id,
                ok: false,
                error: `تتعارض هذه المسودة مع مسودة معتمدة بالفعل (${conflictingDraftId}) ضمن نفس مجموعة التعارض (${itemLockedGroupId})`,
              });
              continue;
            }
          }
        }

        const resumeResult = await aiSdkClient.resumeWorkflow({
          companyId,
          threadId: item?.threadId || null,
          draftId: id,
          approved: true,
          reason: req.body?.reason || 'اعتماد جماعي من مركز القرارات',
          decidedBy,
        });
        const note = buildApprovalNote({ approved: true, result: resumeResult, draftId: id });
        await mirrorApprovalOutcome(companyId, item?.threadId || null, note);
        const batchSyncStatus = resumeResult?.status && resumeResult.status !== 'ok' ? 'failed' : 'approved';
        await teamRoomSessionService
          .syncDraftDecisionByDraftId(companyId, id, { status: batchSyncStatus, note, decidedBy })
          .catch(() => null);
        agentRealtimeBus.emitApprovalDecided(companyId, { id, approved: true });
        results.push({ id, ok: true, note, approvalStatus: resumeResult?.status || null });
      } catch (err) {
        results.push({ id, ok: false, error: err.message || 'تعذر تنفيذ الاعتماد' });
      } finally {
        if (
          itemCgLock &&
          itemLockedRunId &&
          itemLockedGroupId &&
          typeof teamRoomEventBus.releaseConflictGroupLock === 'function'
        ) {
          await teamRoomEventBus
            .releaseConflictGroupLock(companyId, itemLockedRunId, itemLockedGroupId, itemCgLock)
            .catch(() => {});
        }
      }
    }

    return res.json({
      success: true,
      approvedCount: results.filter((r) => r.ok).length,
      failedCount: results.filter((r) => !r.ok).length,
      results,
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ── Internal: draft-created notification (called by the AI service) ──────────
// The Python pipeline fires this fire-and-forget right after persisting a NEW
// pending draft; we push a WhatsApp heads-up to the merchant's owners/admins so
// drafts stop dying unseen in a queue (the Sep-2026 incident: 13 stale drafts).

const APPROVAL_ACTION_LABELS = {
  conversion_tool_toggle: 'تشغيل/إيقاف أداة تحويل',
  conversion_tool_set_threshold: 'ضبط عتبة أداة تحويل',
  product_configure_conversion: 'إعداد أداة تحويل لمنتج',
  product_create: 'إنشاء منتج جديد',
  product_update: 'تعديل منتج في الكتالوج',
  product_update_price: 'تعديل سعر منتج',
  competitor_save: 'حفظ بيانات منافس',
  competitor_generate_report: 'تقرير المنافسين',
  competitor_schedule_tracking: 'جدولة متابعة المنافسين الدورية',
  inventory_adjust: 'تعديل مخزون',
  record_learned_rule: 'تثبيت قاعدة تشغيلية',
  agent_spawn: 'تعيين وكيل جديد',
  manage_agent_skill: 'تعديل مهارة الوكيل',
  update_agent_identity: 'تعديل هوية الوكيل',
  update_agent_instructions: 'تعديل ملفات تعليمات الوكيل',
  update_agent_capabilities: 'تعديل قدرات الوكيل',
  unlock_advanced_tools: 'فتح أدوات متقدمة',
  report_platform_request: 'رفع طلب أو مشكلة لفريق منصة MaxP',
  growth_automation_manage: 'أتمتة واتساب وقوالب ميتا',
  store_design_publish: 'نشر التصميم على المتجر',
  store_design_restore: 'الرجوع لتصميم سابق',
  channel_listing_publish: 'نشر المنتج على منصة البيع',
  facebook_ad_create_full_draft: 'تجهيز مسودات إعلان',
  facebook_ad_publish_draft: 'نشر إعلان على فيسبوك',
  facebook_ad_delete_draft: 'حذف أو أرشفة مسودة إعلان',
  facebook_ad_update_status: 'تشغيل أو إيقاف حملة',
  facebook_ad_update_budget: 'تعديل ميزانية حملة',
  facebook_ad_bulk_action: 'إجراء جماعي على الإعلانات',
  facebook_ad_account_connect: 'ربط حساب إعلاني',
  facebook_ad_schedule_review: 'جدولة مراجعة الحملات',
  facebook_ad_record_learned_rule: 'تثبيت قاعدة تشغيلية',
  storefront_pixel_configure: 'تركيب وتفعيل بيكسل ميتا على المتجر',
  desktop_browser_act: 'التحكم في المتصفح المكتبي',
  desktop_local_mcp_call: 'تشغيل أداة MCP محلية',
  desktop_workspace_write: 'حفظ ملف في مجلد العمل المحلي',
  browser_fill_and_click: 'تعبئة نموذج المتصفح والضغط',
  browser_submit_form: 'إرسال نموذج المتصفح',
};

function normalizeOwnerPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  if (digits.length === 11 && digits.startsWith('0')) return `20${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('1')) return `2${digits}`;
  return digits;
}

function summarizeApprovalArgs(actionType, args = {}) {
  if (actionType === 'conversion_tool_toggle') {
    return `${args.enable ? 'تفعيل' : 'إيقاف'} «${args.tool_key || args.toolKey || ''}»`;
  }
  if (actionType === 'store_design_publish' || actionType === 'store_design_restore') {
    return String(args.summary || '').trim().slice(0, 300);
  }
  if (actionType === 'channel_listing_publish' || actionType === 'agent_spawn') {
    return String(args.summary || '').trim().slice(0, 300);
  }
  if (actionType === 'product_create') return args.name ? `«${args.name}»` : '';
  if (actionType === 'product_update') return args.name || args.product_id || '';
  if (actionType === 'storefront_pixel_configure') {
    const pid = args.pixel_id || args.pixelId || '';
    return pid ? `Pixel ${pid}` : '';
  }
  if (actionType === 'competitor_save') {
    const products = Array.isArray(args.products) ? args.products.length : 0;
    const ads = Array.isArray(args.ads) ? args.ads.length : 0;
    return [args.name ? `«${args.name}»` : '', products ? `${products} منتج` : '', ads ? `${ads} إعلان` : '']
      .filter(Boolean)
      .join(' · ');
  }
  if (actionType === 'record_learned_rule') return args.rule_title ? `«${args.rule_title}»` : '';
  if (actionType === 'report_platform_request') return args.title ? `«${args.title}»` : '';
  if (actionType === 'update_agent_instructions') {
    const mode = String(args.mode || 'append').toLowerCase();
    const modeLabel =
      mode === 'patch'
        ? (args.new_snippet === '' ? 'حذف سطور من' : 'تعديل جزئي في')
        : mode === 'revert'
          ? 'استرجاع النسخة السابقة من'
          : mode === 'replace'
            ? 'استبدال'
            : 'إضافة إلى';
    return args.target ? `${modeLabel} ملف «${args.target}»` : modeLabel;
  }
  if (actionType === 'update_agent_capabilities') {
    const tools = Array.isArray(args.tools) ? args.tools.length : 0;
    const skills = Array.isArray(args.skills) ? args.skills.length : 0;
    return [tools ? `${tools} أداة` : '', skills ? `${skills} مهارة` : ''].filter(Boolean).join(' · ');
  }
  if (actionType === 'inventory_adjust' || actionType === 'product_configure_conversion') {
    return args.product_id || args.productId || '';
  }
  if (actionType === 'desktop_browser_act') {
    const act = String(args.action || '').toLowerCase();
    const profile = String(args.profile_id || args.profileId || 'default');
    if (act === 'batch' && Array.isArray(args.steps)) {
      return `تنفيذ ${args.steps.length} خطوات (${profile})`;
    }
    return act ? `${act} (${profile})` : profile;
  }
  return '';
}

/**
 * Asked by the AI service before it parks a gated action: does an owner's trust policy let it run now?
 * Any doubt answers no, and the action waits for a person as before.
 */
router.post('/internal/evaluate', async (req, res) => {
  if (!req.user?.service) {
    return res.status(403).json({ error: 'Service access only' });
  }
  const companyId = req.user?.companyId || req.headers['x-company-id'];
  const { actionType, actionArgs, agentId, actorUserId, actorRole, channelType } = req.body || {};
  if (!companyId || !actionType) {
    return res.status(400).json({ error: 'companyId and actionType are required' });
  }
  try {
    const tool = String(actionType).trim().toLowerCase();
    const label = APPROVAL_ACTION_LABELS[tool] || tool;
    const detail = summarizeApprovalArgs(tool, actionArgs || {});
    // Who is asking is looked up here. The role the run carries comes from the chat, so it may only
    // narrow what is allowed (a customer, a courier), never widen it.
    let resolvedActorRole = agentTrustPolicyService.CONSUMER_ROLES.has(String(actorRole || '').trim().toUpperCase())
      ? actorRole
      : null;
    if (!resolvedActorRole && actorUserId) {
      try {
        const prisma = getSharedPrismaClient();
        if (prisma?.userCompany?.findFirst) {
          const membership = await prisma.userCompany.findFirst({
            where: { userId: String(actorUserId), companyId: String(companyId), isActive: true },
            select: { role: true, roleRef: { select: { key: true } } },
          });
          // A custom role keeps its old value in `role`, so its own key decides.
          if (membership) resolvedActorRole = membership.roleRef?.key || membership.role || 'AGENT';
        }
        if (!resolvedActorRole && prisma?.user?.findFirst) {
          const actor = await prisma.user.findFirst({
            where: { id: String(actorUserId), companyId: String(companyId) },
            select: { role: true },
          });
          if (actor?.role) resolvedActorRole = actor.role;
        }
      } catch (_) {
        // Best-effort role lookup; missing DB mock in tests falls through cleanly.
      }
    }
    let currentUrl = null;
    if (agentTrustPolicyService.DOMAIN_SCOPED_BROWSER_TOOLS?.has(tool)) {
      const profileId = actionArgs?.profile_id || actionArgs?.profileId || 'default';
      currentUrl = await agentDesktopBridgeService
        .getActiveProfileUrlAsync(companyId, actorUserId || null, profileId)
        .catch(() => null);
      if (!currentUrl) {
        currentUrl = actionArgs?.url || actionArgs?.domain || null;
      }
    }
    const result = await agentTrustPolicyService.evaluateAndRecord(companyId, {
      tool,
      args: actionArgs || {},
      agentId: agentId || null,
      summary: `${label}${detail ? ` — ${detail}` : ''}`,
      actorUserId: actorUserId || null,
      actorRole: resolvedActorRole,
      channelType: channelType || null,
      currentUrl,
    });
    if (!result.allowed) return res.json({ success: true, allowed: false });
    try {
      await getSharedPrismaClient().activityLog.create({
        data: {
          companyId,
          userId: null,
          category: 'GOVERNANCE',
          action: 'AGENT_APPROVAL_AUTO_POLICY',
          description: `نُفّذ «${label}» تلقائيًا ضمن سياسة اعتماد`,
          targetType: 'POLICY',
          targetId: result.policyId,
          severity: 'MEDIUM',
          isSuccess: true,
          metadata: JSON.stringify({ tool, policyId: result.policyId, agentId: agentId || null }),
        },
      });
    } catch (auditErr) {
      console.warn('[AgentApprovals] auto-policy audit failed:', auditErr.message);
    }
    return res.json({ success: true, allowed: true, policyId: result.policyId });
  } catch (error) {
    console.warn('[AgentApprovals] Trust policy evaluation failed, the action waits for a person:', error.message);
    return res.json({ success: true, allowed: false });
  }
});

router.post('/internal/notify', async (req, res) => {
  try {
    if (!req.user?.service) {
      return res.status(403).json({ error: 'Service access only' });
    }
    const companyId = req.user?.companyId || req.headers['x-company-id'];
    const { draftId, actionType, actionArgs, threadId, agentId } = req.body || {};
    if (!companyId || !draftId) {
      return res.status(400).json({ error: 'companyId and draftId are required' });
    }

    const label = APPROVAL_ACTION_LABELS[actionType] || actionType;
    const detail = summarizeApprovalArgs(actionType, actionArgs || {});

    // Evaluate conditional Trust Policies before notifying human approvers. This call does not know who
    // asked or from which channel, so only a policy for this very tool can apply here: full permissions
    // and the browser's allowed sites were already judged in the run (/internal/evaluate).
    try {
      const evalResult = agentTrustPolicyService.DOMAIN_SCOPED_BROWSER_TOOLS?.has(String(actionType || '').toLowerCase())
        ? { allowed: false }
        : await agentTrustPolicyService.evaluatePolicy(companyId, {
          tool: actionType,
          args: actionArgs || {},
          agentId: agentId || null,
        });
      if (evalResult.allowed && evalResult.policy) {
        // R2-C2: Check conflictGroupId using `draftId` (NOT req.params.id!).
        // Conflicting actions must NEVER auto-approve silently and NEVER return 409 to fire-and-forget Python;
        // instead skip auto-approval cleanly and fall through to human notification (emitApprovalCreated + WhatsApp).
        let skipAutoApprove = false;
        let autoCgLock = null;
        let autoLockedRunId = null;
        let autoLockedGroupId = null;

        try {
          if (typeof teamRoomSessionService.findDraftConflictContext === 'function') {
            const conflictCtx = await teamRoomSessionService
              .findDraftConflictContext(companyId, [String(draftId)])
              .catch(() => null);
            const draftInfo = conflictCtx?.get?.(String(draftId));
            if (draftInfo?.conflictGroupId) {
              const hasActiveSiblingConflict =
                !Array.isArray(draftInfo.siblings) ||
                draftInfo.siblings.length === 0 ||
                draftInfo.siblings.some(
                  (s) =>
                    String(s?.id || s?.draftId || '') !== String(draftId) &&
                    s?.status !== 'rejected' &&
                    s?.status !== 'failed',
                );
              if (hasActiveSiblingConflict) {
                skipAutoApprove = true;
              } else if (typeof teamRoomEventBus.acquireConflictGroupLock === 'function') {
                const lockRes = await teamRoomEventBus.acquireConflictGroupLock(
                  companyId,
                  draftInfo.runId,
                  draftInfo.conflictGroupId,
                  60,
                );
                if (!lockRes?.acquired) {
                  skipAutoApprove = true;
                } else {
                  autoCgLock = lockRes.token;
                  autoLockedRunId = draftInfo.runId;
                  autoLockedGroupId = draftInfo.conflictGroupId;
                  // Re-check under the lock before auto-approving
                  const freshCtx = await teamRoomSessionService
                    .findDraftConflictContext(companyId, [String(draftId)])
                    .catch(() => null);
                  const freshInfo = freshCtx?.get?.(String(draftId)) || draftInfo;
                  const freshConflict = (freshInfo.siblings || []).some(
                    (s) =>
                      String(s?.id || s?.draftId || '') !== String(draftId) &&
                      s?.status !== 'rejected' &&
                      s?.status !== 'failed',
                  );
                  if (freshConflict) {
                    skipAutoApprove = true;
                  }
                }
              }
            }
          }

          if (!skipAutoApprove) {
            const resumeResult = await aiSdkClient.resumeWorkflow({
              companyId,
              threadId: threadId || null,
              draftId,
              approved: true,
              reason: `اعتماد تلقائي وفق سياسة الثقة (${evalResult.policy.id})`,
              decidedBy: 'trust-policy',
            });
            const autoNote = buildApprovalNote({ approved: true, result: resumeResult, draftId });
            await mirrorApprovalOutcome(companyId, threadId || null, `${autoNote} (تلقائي ضمن سياسة الثقة)`);
            const autoSyncStatus = resumeResult?.status && resumeResult.status !== 'ok' ? 'failed' : 'approved';
            await teamRoomSessionService
              .syncDraftDecisionByDraftId(companyId, draftId, {
                status: autoSyncStatus,
                note: `${autoNote} (تلقائي ضمن سياسة الثقة)`,
                decidedBy: 'trust-policy',
              })
              .catch(() => null);
            await agentTrustPolicyService.recordAutoApproval(companyId, {
              policyId: evalResult.policy.id,
              tool: actionType,
              draftId,
              summary: `${label}${detail ? ` — ${detail}` : ''}`,
              amount: evalResult.amount || 0,
            });
            agentRealtimeBus.emitApprovalDecided(companyId, { id: draftId, approved: true, autoApproved: true, actionType });
            return res.json({ success: true, autoApproved: true, policyId: evalResult.policy.id, notified: 0 });
          }
        } finally {
          if (
            autoCgLock &&
            autoLockedRunId &&
            autoLockedGroupId &&
            typeof teamRoomEventBus.releaseConflictGroupLock === 'function'
          ) {
            await teamRoomEventBus
              .releaseConflictGroupLock(companyId, autoLockedRunId, autoLockedGroupId, autoCgLock)
              .catch(() => {});
          }
        }
      }
    } catch (policyErr) {
      console.warn('[AgentApprovals] Trust policy evaluation failed, falling back to manual approval:', policyErr.message);
    }

    // Always push realtime event to Desktop & Web clients even if no WhatsApp owner phone is configured.
    agentRealtimeBus.emitApprovalCreated(companyId, {
      id: draftId,
      actionType,
      label,
      detail,
      agentId: agentId || null,
    });

    const prisma = getSharedPrismaClient();
    const staff = await prisma.userCompany.findMany({
      where: { companyId, role: { in: ['OWNER', 'COMPANY_ADMIN'] } },
      select: { role: true, user: { select: { phone: true, firstName: true } } },
    });
    const phones = [...new Set(staff.map((s) => normalizeOwnerPhone(s.user?.phone)).filter(Boolean))];
    if (phones.length === 0) {
      return res.json({ success: true, notified: 0, reason: 'no owner/admin phone on file' });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { name: true } });
    const message = [
      '🔔 *طلب اعتماد جديد من مساعدك الذكي*',
      ...(company?.name ? [`الشركة: ${company.name}`] : []),
      `الإجراء: ${label}${detail ? ` — ${detail}` : ''}`,
      '',
      'اعتماده أو رفضه من مركز الموافقات في الداشبورد:',
      `https://maxp.online${inCompany('/admin/agent-approvals', companyId)}`,
    ].join('\n');

    const whatsappNotificationService = require('../services/whatsapp/WhatsAppNotificationService');
    let notified = 0;
    for (const phone of phones) {
      try {
        const sendResult = await whatsappNotificationService.sendViaLocalWhatsApp({
          companyId,
          phone,
          message,
          eventType: 'AGENT_APPROVAL_REQUEST',
        });
        if (sendResult?.success) notified++;
      } catch (sendErr) {
        console.warn('[AgentApprovals] WhatsApp notify failed for', phone, sendErr.message);
      }
    }

    return res.json({ success: true, notified, recipients: phones.length });
  } catch (error) {
    console.error('[AgentApprovals] Error notifying draft created:', error.message);
    res.status(500).json({ error: 'Failed to notify draft created' });
  }
});

module.exports = router;
