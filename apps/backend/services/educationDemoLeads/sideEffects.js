// Deferred side effects (notifications, socket events, audit logs).
// Operations queue effects inside a transaction and run them only after commit.
const notificationService = require('../notificationService');

function pushEffect(effects, effect) {
  if (Array.isArray(effects)) effects.push(effect);
}

function queueAssignedNotification(effects, { companyId, userId, studentName, phone, kind, recordId, reason = null }) {
  const label = kind === 'DEMO_REQUEST' ? 'طلب ديمو داي (انتظار)' : 'حجز ديمو داي';
  pushEffect(effects, {
    type: 'notification',
    payload: {
      companyId,
      userId,
      type: 'EDUCATION_DEMO_LEAD_ASSIGNED',
      title: `ليد ديمو داي جديد مسند إليك: ${studentName}`,
      message: `تم إسناد ${label} للطالب ${studentName}${phone ? ` (${phone})` : ''} إليك للمتابعة والتأكيد.`,
      metadata: {
        kind,
        recordId,
        studentName,
        phone: phone || null,
        reason,
        url: '/admin/education/demo-day?tab=registrations',
      },
      dedupeKey: `edu_demo_lead_assign_${kind}_${recordId}_${userId}`,
    },
  });
  pushEffect(effects, {
    type: 'socket',
    companyId,
    event: 'education:demo-lead-assigned',
    data: {
      kind,
      recordId,
      assignedToId: userId,
    },
  });
}

function queueSupervisorUnassignedAlert(effects, { companyId, config, lead = {}, reason = 'no_candidates' }) {
  const recipients = Array.isArray(config?.supervisorUserIds) ? config.supervisorUserIds : [];
  if (recipients.length === 0) return;
  for (const userId of recipients) {
    pushEffect(effects, {
      type: 'notification',
      payload: {
        companyId,
        userId,
        type: 'EDUCATION_DEMO_LEAD_UNASSIGNED',
        title: `ليد ديمو داي غير موزع: ${lead.studentName || lead.recordId || ''}`,
        message: `تعذّر إسناد ليد ديمو داي (${lead.studentName || ''}${lead.phone ? ` - ${lead.phone}` : ''}) لأي مندوب. السبب: ${reason}.`,
        metadata: {
          kind: lead.kind || null,
          recordId: lead.recordId || lead.id || null,
          studentName: lead.studentName || null,
          phone: lead.phone || null,
          reason,
          url: '/admin/education/demo-day?tab=registrations',
        },
      },
    });
  }
  pushEffect(effects, {
    type: 'socket',
    companyId,
    event: 'education:demo-lead-unassigned',
    data: {
      kind: lead.kind || null,
      recordId: lead.recordId || lead.id || null,
      reason,
      supervisorUserIds: recipients,
    },
  });
}

function queueBulkAssignedEffects(effects, { companyId, groups = [] }) {
  if (!groups.length) return;
  for (const group of groups) {
    pushEffect(effects, {
      type: 'notification',
      payload: {
        companyId,
        userId: group.userId,
        type: 'EDUCATION_DEMO_LEADS_BULK_ASSIGNED',
        title: `تم تعيين ${group.items.length} ليد ديمو داي إليك`,
        message: `تم تعيين ${group.items.length} من ليدز الديمو داي إليك للمتابعة والتأكيد.`,
        metadata: {
          count: group.items.length,
          records: group.items.map((a) => ({ kind: a.kind, recordId: a.recordId })),
          url: '/admin/education/demo-day?tab=registrations',
        },
      },
    });
  }
  pushEffect(effects, {
    type: 'socket',
    companyId,
    event: 'education:demo-leads-bulk-assigned',
    data: {
      assignees: groups.map((group) => ({
        userId: group.userId,
        count: group.items.length,
      })),
    },
  });
}

function queueAudit(effects, auditArgs) {
  pushEffect(effects, { type: 'audit', args: auditArgs });
}

function queueSocketEvent(effects, { companyId, event, data }) {
  pushEffect(effects, { type: 'socket', companyId, event, data });
}

async function performNotification(payload) {
  try {
    if (notificationService?.createNotification) {
      await notificationService.createNotification(payload);
    }
  } catch (err) {
    console.warn('[DemoLeadDist] notify warn:', err.message);
  }
}

async function performSocket({ companyId, event, data }) {
  try {
    const socketService = require('../socketService');
    if (socketService?.emitToCompany) {
      socketService.emitToCompany(companyId, event, data);
    }
  } catch (_) {}
}

async function performAudit(args) {
  try {
    const audit = require('../educationAuditService');
    if (!audit || typeof audit.logEducationEvent !== 'function') return;
    await audit.logEducationEvent({
      companyId: args.companyId,
      userId: args.actor?.id || null,
      userName: args.actor?.name || null,
      userRole: args.actor?.role || null,
      action: args.action,
      entityType: 'DEMO_DAY',
      entityId: args.entityId,
      entityName: args.entityName,
      description: args.description,
      details: args.details,
    });
  } catch (_) {}
}

async function runEffects(effects) {
  for (const effect of effects || []) {
    if (!effect) continue;
    if (effect.type === 'notification') {
      await performNotification(effect.payload);
    } else if (effect.type === 'socket') {
      await performSocket(effect);
    } else if (effect.type === 'audit') {
      await performAudit(effect.args);
    }
  }
}

module.exports = {
  queueAssignedNotification,
  queueSupervisorUnassignedAlert,
  queueBulkAssignedEffects,
  queueAudit,
  queueSocketEvent,
  runEffects,
};
