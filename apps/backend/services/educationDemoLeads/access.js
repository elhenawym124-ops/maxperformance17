// Shared authorization and HTTP error helpers for the Demo Day call cycle.
const permissionService = require('../permissionService');

const SUPERVISOR_ROLES = new Set(['SUPER_ADMIN', 'OWNER', 'AI_SERVICE']);
const SUPERVISOR_PERMISSION = 'education.demoday.manage';

function createHttpError(status, message, code = null, extra = null) {
  const err = new Error(message);
  err.status = status;
  if (code) err.code = code;
  if (extra && typeof extra === 'object') Object.assign(err, extra);
  return err;
}

function actorIsSupervisor(actor) {
  if (!actor) return false;
  if (actor.isSupervisor === true) return true;
  if (actor.isSupervisor === false) return false;
  if (actor.service === true) return true;
  const role = String(actor.role || '').toUpperCase();
  if (SUPERVISOR_ROLES.has(role)) return true;
  if (Array.isArray(actor.userPermissions)) {
    return permissionService.hasPermission(actor.userPermissions, SUPERVISOR_PERMISSION);
  }
  return false;
}

async function resolveActor(user, companyId) {
  const raw = user || {};
  const role = String(raw.role || '').toUpperCase();
  let isSupervisor = false;
  if (raw.service === true || SUPERVISOR_ROLES.has(role)) {
    isSupervisor = true;
  } else {
    let permissions = raw.userPermissions;
    if (!Array.isArray(permissions)) {
      const permissionCompanyId = raw.effectiveCompanyId || raw.companyId || companyId;
      permissions = (raw.id && permissionCompanyId)
        ? await permissionService.getUserPermissions(raw.id, permissionCompanyId)
        : [];
      raw.userPermissions = permissions;
    }
    isSupervisor = permissionService.hasPermission(permissions, SUPERVISOR_PERMISSION);
  }
  const name = [raw.firstName, raw.lastName].filter(Boolean).join(' ').trim()
    || raw.name || raw.email || null;
  const actor = {
    id: raw.id || null,
    name,
    role: raw.role || null,
    email: raw.email || null,
    service: raw.service === true,
    userPermissions: Array.isArray(raw.userPermissions) ? raw.userPermissions : undefined,
    isSupervisor,
  };
  return { isSupervisor, actor };
}

function assertLeadAccess(lead, actor) {
  if (actorIsSupervisor(actor)) return;
  const actorId = actor?.id ? String(actor.id) : null;
  const ownerId = lead && lead.assignedToId ? String(lead.assignedToId) : null;
  if (!actorId || ownerId !== actorId) {
    throw createHttpError(404, 'الليد غير موجود', 'NOT_FOUND');
  }
}

function normalizeLeadKind(value) {
  const kind = String(value || '').trim().toUpperCase();
  if (kind !== 'DEMO_REQUEST' && kind !== 'DEMO_BOOKING') {
    throw createHttpError(400, 'نوع الليد غير صالح', 'INVALID_KIND');
  }
  return kind;
}

function assertLeadId(value) {
  const id = String(value || '').trim();
  if (!id) throw createHttpError(400, 'معرف الليد مطلوب', 'INVALID_LEAD_ID');
  return id;
}

function isOpenLead(kind, lead) {
  if (!lead) return false;
  if (kind === 'DEMO_REQUEST') {
    const status = String(lead.followUpStatus || 'NEW').toUpperCase();
    return !lead.assignedAttendeeId && (status === 'NEW' || status === 'PHONE_CONFIRMED');
  }
  const status = String(lead.attendanceStatus || 'REGISTERED').toUpperCase();
  return status === 'REGISTERED' || status === 'CONFIRMED';
}

function isConfirmedLead(kind, lead) {
  if (!lead) return false;
  if (kind === 'DEMO_REQUEST') {
    return String(lead.followUpStatus || 'NEW').toUpperCase() === 'PHONE_CONFIRMED';
  }
  return String(lead.attendanceStatus || 'REGISTERED').toUpperCase() === 'CONFIRMED';
}

function isCancelledLead(kind, lead) {
  if (!lead) return false;
  if (kind === 'DEMO_REQUEST') {
    return String(lead.followUpStatus || 'NEW').toUpperCase() === 'CANCELLED';
  }
  return String(lead.attendanceStatus || 'REGISTERED').toUpperCase() === 'CANCELLED';
}

module.exports = {
  SUPERVISOR_ROLES,
  SUPERVISOR_PERMISSION,
  createHttpError,
  actorIsSupervisor,
  resolveActor,
  assertLeadAccess,
  normalizeLeadKind,
  assertLeadId,
  isOpenLead,
  isConfirmedLead,
  isCancelledLead,
};
