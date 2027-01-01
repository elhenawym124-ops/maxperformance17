'use strict';

const crypto = require('crypto');
const { getSharedPrismaClient, executeWithRetry } = require('./sharedDatabase');
const agencyFinanceBridge = require('./agencyFinanceBridgeService');
const permissionService = require('./permissionService');
const { logAgencyActivity } = require('./agencyActivityLogService');
const { parseCompanySettings, serializeCompanySettings } = require('../utils/companyOnboarding');
const agencyMetaSync = require('./agencyMetaSyncService');
const { resolveSystemUserDirectToken } = require('./facebookSystemUserTokenService');

const MODULE_DEFS = {
  ads: {
    key: 'ads',
    labelAr: 'الإعلانات والحملات',
    descriptionAr: 'حسابات Meta/TikTok/Google الإعلانية، التقارير، والميزانيات',
  },
  orders_inventory: {
    key: 'orders_inventory',
    labelAr: 'الأوردرات والمخزون',
    descriptionAr: 'الطلبات، الشحن، المرتجعات، المنتجات، والمخزون',
  },
  inbox: {
    key: 'inbox',
    labelAr: 'رسائل العملاء والقنوات',
    descriptionAr: 'صندوق الوارد الموحد، واتساب، ماسنجر، إنستجرام، وتليجرام',
  },
  hr: {
    key: 'hr',
    labelAr: 'الموارد البشرية',
    descriptionAr: 'الموظفون، الحضور والانصراف، والرواتب',
  },
};

const VALID_LEVELS = new Set(['NONE', 'REPORT_ONLY', 'MANAGE', 'MANAGE_SPEND']);
const LEVEL_RANK = {
  NONE: 0,
  REPORT_ONLY: 1,
  MANAGE: 2,
  MANAGE_SPEND: 3,
};
const LEVEL_LABELS_AR = {
  NONE: 'بدون صلاحية',
  REPORT_ONLY: 'تقرير فقط',
  MANAGE: 'إدارة',
  MANAGE_SPEND: 'إدارة + صرف',
};

function meetsModuleLevel(actualLevel, minLevel = 'REPORT_ONLY') {
  const a = LEVEL_RANK[String(actualLevel || 'NONE').trim().toUpperCase()] ?? 0;
  const m = LEVEL_RANK[String(minLevel || 'REPORT_ONLY').trim().toUpperCase()] ?? 1;
  return a > 0 && a >= m;
}

const MODULE_PERMISSIONS = {
  ads: {
    REPORT_ONLY: ['analytics.view', 'reports.view', 'competitors.view'],
    MANAGE: ['facebook.ads', 'facebook.pages', 'marketing.campaigns'],
    MANAGE_SPEND: ['analytics.financial.view', 'marketing.coupons'],
  },
  orders_inventory: {
    REPORT_ONLY: [
      'orders.view',
      'orders.stats.view',
      'orders.invoices.view',
      'orders.returns.view',
      'orders.shipping.view',
      'products.view',
      'inventory.view',
      'customers.view',
    ],
    MANAGE: [
      'orders.create',
      'orders.edit',
      'orders.status.change',
      'orders.assign',
      'orders.export',
      'orders.manual.create',
      'orders.returns.manage',
      'orders.shipping.manage',
      'orders.preparation.view',
      'orders.preparation.manage',
      'orders.confirmation.view',
      'orders.confirmation.manage',
      'products.create',
      'products.edit',
      'products.categories.manage',
      'inventory.manage',
      'customers.create',
      'customers.edit',
    ],
    MANAGE_SPEND: [
      'orders.returns.approve',
      'orders.profit.view',
      'products.cost.view',
      'finance.invoices',
      'finance.payments',
      'treasury.view',
    ],
  },
  inbox: {
    REPORT_ONLY: [
      'inbox.view',
      'inbox.view.all',
      'notes.view',
      'notes.view.all',
      'customers.view',
      'whatsapp.analytics.view',
    ],
    MANAGE: [
      'inbox.send',
      'inbox.transfer',
      'inbox.close',
      'inbox.archive',
      'notes.create',
      'tags.manage',
      'whatsapp.reply',
      'whatsapp.chats.manage',
      'whatsapp.contacts.manage',
      'whatsapp.labels.manage',
      'whatsapp.quick-replies.manage',
      'facebook.messaging',
      'facebook.pages',
      'customers.edit',
    ],
    MANAGE_SPEND: ['whatsapp.broadcast', 'marketing.broadcast', 'whatsapp.templates'],
  },
  hr: {
    REPORT_ONLY: ['hr.employees', 'hr.attendance'],
    MANAGE: ['hr.employees', 'hr.attendance'],
    MANAGE_SPEND: ['hr.payroll'],
  },
};

// Short in-memory cache for managedByAgency guard + read-audit throttling
const _managedBadgeCache = new Map();
const _readAuditThrottle = new Map();
const MANAGED_CACHE_TTL_MS = 15 * 1000;
const READ_AUDIT_THROTTLE_MS = 5 * 60 * 1000;

function invalidateManagedBadgeCache(companyId) {
  if (companyId) _managedBadgeCache.delete(String(companyId));
  else _managedBadgeCache.clear();
}

function buildStatusError(message, statusCode = 400, code = undefined) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function normalizeModules(raw = {}, { defaultLevel = 'NONE' } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const modKey of Object.keys(MODULE_DEFS)) {
    const val = String(src[modKey] || defaultLevel).trim().toUpperCase();
    out[modKey] = VALID_LEVELS.has(val) ? val : defaultLevel;
  }
  return out;
}

function hasAnyActiveModule(modules) {
  return Object.values(modules || {}).some((lvl) => lvl && lvl !== 'NONE');
}

function buildPermissionKeysForModules(modules = {}) {
  const norm = normalizeModules(modules);
  if (!hasAnyActiveModule(norm)) return [];
  const keys = new Set(['dashboard.view']);
  for (const [modKey, level] of Object.entries(norm)) {
    const spec = MODULE_PERMISSIONS[modKey];
    if (!spec || level === 'NONE') continue;
    for (const k of spec.REPORT_ONLY || []) keys.add(k);
    if (level === 'MANAGE' || level === 'MANAGE_SPEND') {
      for (const k of spec.MANAGE || []) keys.add(k);
    }
    if (level === 'MANAGE_SPEND') {
      for (const k of spec.MANAGE_SPEND || []) keys.add(k);
    }
  }
  return Array.from(keys);
}

function buildInviteToken(agencyCompanyId) {
  const encodedAgency = Buffer.from(String(agencyCompanyId), 'utf8').toString('base64url');
  const randomPart = crypto.randomBytes(18).toString('base64url');
  return `parttok_${encodedAgency}.${randomPart}`;
}

function parseAgencyCompanyIdFromToken(token) {
  const raw = String(token || '').trim();
  if (!raw.startsWith('parttok_') || !raw.includes('.')) return null;
  const encoded = raw.slice('parttok_'.length).split('.')[0];
  if (!encoded) return null;
  try {
    return Buffer.from(encoded, 'base64url').toString('utf8') || null;
  } catch {
    return null;
  }
}

function buildInviteUrl(token) {
  const base = String(process.env.FRONTEND_URL || 'https://maxp.online').replace(/\/+$/, '');
  return `${base}/agency-partnership?token=${encodeURIComponent(token)}`;
}

function parseAgencyData(settingsRaw) {
  const s = parseCompanySettings(settingsRaw);
  const ad = s.agencyData && typeof s.agencyData === 'object' ? s.agencyData : {};
  return {
    fullSettings: s,
    agencyData: {
      clients: Array.isArray(ad.clients) ? ad.clients : [],
      approvals: Array.isArray(ad.approvals) ? ad.approvals : [],
      settings: ad.settings || {},
      partnerships: Array.isArray(ad.partnerships) ? ad.partnerships : [],
      ...ad,
      partnerships: Array.isArray(ad.partnerships) ? ad.partnerships : [],
      clients: Array.isArray(ad.clients) ? ad.clients : [],
    },
  };
}

function isManagerRole(role) {
  return ['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'].includes(
    String(role || '').trim().toUpperCase(),
  );
}

function isOwnerOrAdminRole(role) {
  return ['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(
    String(role || '').trim().toUpperCase(),
  );
}

async function assertUserCanActOnCompany(prisma, userId, userRole, companyId, requireOwnerAdmin = false, errorMsg) {
  if (String(userRole || '').toUpperCase() === 'SUPER_ADMIN') return true;
  if (!userId || !companyId) {
    throw buildStatusError(errorMsg || 'غير مصرح بهذا الإجراء', 403);
  }
  const uc = await prisma.userCompany.findUnique({
    where: { userId_companyId: { userId, companyId } },
    select: { isActive: true, role: true, roleRef: { select: { key: true } } },
  });
  let effectiveRole = uc && uc.isActive ? (uc.roleRef?.key || uc.role) : null;
  if (!effectiveRole) {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { companyId: true, role: true, isActive: true },
    });
    if (u && u.isActive !== false && u.companyId === companyId) {
      effectiveRole = u.role;
    }
  }
  const allowed = requireOwnerAdmin ? isOwnerOrAdminRole(effectiveRole) : isManagerRole(effectiveRole);
  if (!allowed) {
    throw buildStatusError(errorMsg || 'يتطلب هذا الإجراء صلاحية مالك أو مدير الشركة', 403);
  }
  return true;
}

async function resolveTargetCompany(prisma, identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  return prisma.company.findFirst({
    where: {
      isActive: true,
      OR: [
        { id: raw },
        { publicCode: { equals: raw, mode: 'insensitive' } },
        { slug: { equals: raw, mode: 'insensitive' } },
        { email: { equals: raw, mode: 'insensitive' } },
        { name: { equals: raw, mode: 'insensitive' } },
      ],
    },
    select: { id: true, name: true, slug: true, publicCode: true, email: true, settings: true },
  });
}

async function writePartnerAuditLog(prisma, {
  companyId,
  userId,
  action,
  description,
  partnershipId,
  agencyCompanyId,
  agencyName,
  metadata = {},
  severity = 'INFO',
}) {
  try {
    await prisma.activityLog.create({
      data: {
        companyId,
        userId: userId || null,
        category: 'AGENCY_PARTNERSHIP',
        action,
        description,
        targetType: 'AGENCY_PARTNERSHIP',
        targetId: partnershipId || null,
        targetName: agencyName || null,
        metadata: JSON.stringify({
          partnershipId,
          agencyCompanyId,
          agencyName,
          ...metadata,
        }),
        severity,
        isSuccess: true,
      },
    });
  } catch (err) {
    console.warn('[AGENCY-PARTNERSHIP] audit log skipped:', err.message);
  }
}

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFrontendBaseUrl() {
  return String(process.env.FRONTEND_URL || 'https://maxp.online').replace(/\/+$/, '');
}

async function resolveTargetCompanyAdmins(prisma, targetCompanyId) {
  const adminRoles = ['OWNER', 'COMPANY_ADMIN', 'ADMIN'];
  const userIds = new Set();
  const emails = new Set();

  if (prisma.userCompany?.findMany) {
    const memberships = await prisma.userCompany
      .findMany({
        where: {
          companyId: targetCompanyId,
          isActive: true,
          OR: [
            { role: { in: adminRoles } },
            { roleRef: { key: { in: adminRoles } } },
          ],
        },
        select: {
          userId: true,
          user: { select: { id: true, email: true, isActive: true } },
        },
        take: 15,
      })
      .catch(() => []);

    for (const m of memberships || []) {
      if (m.userId) userIds.add(m.userId);
      if (m.user?.isActive !== false && m.user?.email) {
        emails.add(String(m.user.email).trim());
      }
    }
  }

  if (prisma.user?.findMany) {
    const directUsers = await prisma.user
      .findMany({
        where: {
          companyId: targetCompanyId,
          isActive: true,
          role: { in: adminRoles },
        },
        select: { id: true, email: true },
        take: 15,
      })
      .catch(() => []);

    for (const u of directUsers || []) {
      if (u.id) userIds.add(u.id);
      if (u.email) emails.add(String(u.email).trim());
    }
  }

  return {
    recipientIds: Array.from(userIds),
    recipientEmails: Array.from(emails).filter(Boolean),
  };
}

function buildPartnershipEmailHtml({ agencyName, clientName, modulesSummary, inviteUrl, settingsUrl, note }) {
  const safeAgency = escapeHtml(agencyName);
  const safeClient = escapeHtml(clientName || 'شركتك');
  const safeModules = escapeHtml(modulesSummary || '');
  const safeNote = note ? `<p style="margin:12px 0;padding:12px;background:#f8fafc;border-radius:8px;color:#334155;"><strong>ملاحظة الوكالة:</strong> ${escapeHtml(note)}</p>` : '';
  return `
    <div dir="rtl" style="font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#4f46e5,#6366f1);padding:24px;color:#ffffff;">
        <h1 style="margin:0;font-size:20px;">طلب شراكة وكالة جديد</h1>
        <p style="margin:8px 0 0 0;font-size:13px;opacity:0.9;">منصة MaxP لإدارة الأعمال</p>
      </div>
      <div style="padding:24px;color:#0f172a;font-size:14px;line-height:1.7;">
        <p>مرحباً،</p>
        <p>أرسلت وكالة <strong>${safeAgency}</strong> طلب شراكة لربط شركة <strong>${safeClient}</strong> تحت إدارتها.</p>
        ${safeModules ? `<p><strong>الصلاحيات المطلوبة:</strong> ${safeModules}</p>` : ''}
        ${safeNote}
        <div style="margin:24px 0;text-align:center;">
          <a href="${escapeHtml(inviteUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:bold;">مراجعة والموافقة على الطلب</a>
        </div>
        <p style="font-size:12px;color:#64748b;">يمكنك أيضاً استعراض كل طلبات الشراكة الواردة في أي وقت من خلال: <a href="${escapeHtml(settingsUrl)}">${escapeHtml(settingsUrl)}</a></p>
      </div>
    </div>
  `;
}

async function notifyClientAdmins(prisma, targetCompanyId, payload) {
  let inAppCount = 0;
  let emailsSent = 0;
  try {
    const { recipientIds, recipientEmails } = await resolveTargetCompanyAdmins(prisma, targetCompanyId);
    const notifData = payload.data || {};

    if (prisma.notification?.create) {
      let socketService = null;
      try {
        socketService = require('./socketService');
      } catch {
        socketService = null;
      }

      const targets = recipientIds.length > 0 ? recipientIds : [null];
      const createdList = await Promise.all(
        targets.map((uid) =>
          prisma.notification.create({
            data: {
              companyId: targetCompanyId,
              ...(uid ? { userId: uid } : {}),
              title: payload.title,
              message: payload.message,
              type: 'AGENCY_PARTNERSHIP_REQUEST',
              data: notifData,
            },
          }),
        ),
      );
      inAppCount = createdList.length;

      if (socketService) {
        createdList.forEach((created, idx) => {
          const uid = targets[idx];
          try {
            if (uid && typeof socketService.sendToUser === 'function') {
              socketService.sendToUser(uid, 'notification:new', created);
            } else if (typeof socketService.sendToCompany === 'function') {
              socketService.sendToCompany(targetCompanyId, 'notification:new', created);
            }
          } catch {
            // real-time push is best-effort
          }
        });
      }
    }

    const emailTargets = new Set(recipientEmails);
    if (emailTargets.size === 0 && payload.targetCompanyEmail) {
      emailTargets.add(String(payload.targetCompanyEmail).trim());
    }
    if (emailTargets.size > 0) {
      let emailService = null;
      try {
        emailService = require('./email/EmailService');
      } catch {
        emailService = null;
      }
      if (emailService?.sendHtmlEmail) {
        const baseUrl = getFrontendBaseUrl();
        const invitePath = notifData.url || '/settings/agency-partnership';
        const inviteUrl = /^https?:\/\//i.test(invitePath) ? invitePath : `${baseUrl}${invitePath}`;
        const settingsUrl = `${baseUrl}/settings/agency-partnership`;
        const html = buildPartnershipEmailHtml({
          agencyName: notifData.agencyName || 'وكالة',
          clientName: notifData.clientName || '',
          modulesSummary: payload.modulesSummary || payload.message,
          inviteUrl,
          settingsUrl,
          note: notifData.note || null,
        });
        const results = await Promise.all(
          Array.from(emailTargets).map((to) =>
            emailService
              .sendHtmlEmail({
                to,
                subject: payload.title,
                html,
              })
              .catch(() => ({ success: false })),
          ),
        );
        emailsSent = results.filter((r) => r?.success).length;
      }
    }
  } catch (err) {
    console.warn('[AGENCY-PARTNERSHIP] notification skipped:', err.message);
  }
  return { inAppCount, emailsSent };
}

function summarizeModulesAr(modules) {
  const norm = normalizeModules(modules);
  return Object.entries(norm)
    .filter(([, lvl]) => lvl !== 'NONE')
    .map(([k, lvl]) => `${MODULE_DEFS[k]?.labelAr || k}: ${LEVEL_LABELS_AR[lvl] || lvl}`);
}

async function createPartnershipRequest({
  agencyCompanyId,
  askingUserId = null,
  userRole = null,
  targetCompanyIdentifier = null,
  clientId = null,
  requestedModules = {},
  note = '',
  operatorUserIds = null,
  prisma = getSharedPrismaClient(),
}) {
  if (!agencyCompanyId) throw buildStatusError('معرف شركة الوكالة مطلوب', 400);

  const isAiService = String(userRole || '').toUpperCase() === 'AI_SERVICE';
  if (askingUserId && (!isAiService || askingUserId)) {
    await assertUserCanActOnCompany(
      prisma,
      askingUserId,
      userRole,
      agencyCompanyId,
      false,
      'ليس لديك صلاحية إرسال طلبات شراكة باسم هذه الوكالة',
    );
  }

  const normalizedRequested = normalizeModules(requestedModules, { defaultLevel: 'NONE' });
  // Default to sensible read/manage scopes if caller omitted every module
  if (!hasAnyActiveModule(normalizedRequested)) {
    normalizedRequested.ads = 'MANAGE';
    normalizedRequested.orders_inventory = 'REPORT_ONLY';
    normalizedRequested.inbox = 'REPORT_ONLY';
    normalizedRequested.hr = 'NONE';
  }

  const agencyCompany = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, name: true, slug: true, settings: true },
  });
  if (!agencyCompany) throw buildStatusError('شركة الوكالة غير موجودة', 404);

  let targetCompany = null;
  if (targetCompanyIdentifier) {
    targetCompany = await resolveTargetCompany(prisma, targetCompanyIdentifier);
    if (!targetCompany) {
      throw buildStatusError(
        `لم يتم العثور على شركة نشطة مطابقة لـ "${targetCompanyIdentifier}"`,
        404,
      );
    }
    if (targetCompany.id === agencyCompanyId) {
      throw buildStatusError('لا يمكن إرسال طلب شراكة إلى نفس شركة الوكالة', 400);
    }
  }

  const partnershipId = `part_${crypto.randomBytes(8).toString('hex')}`;
  const token = buildInviteToken(agencyCompanyId);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

  const partnership = {
    id: partnershipId,
    token,
    inviteUrl: buildInviteUrl(token),
    status: 'PENDING',
    agencyCompanyId,
    agencyName: agencyCompany.name,
    clientId: clientId ? String(clientId).trim() : null,
    clientCompanyId: targetCompany?.id || null,
    clientName: targetCompany?.name || null,
    clientPublicCode: targetCompany?.publicCode || null,
    requestedModules: normalizedRequested,
    approvedModules: null,
    operatorUserIds: Array.isArray(operatorUserIds) ? operatorUserIds.filter(Boolean) : [],
    provisionedUserIds: [],
    preservedExistingUserIds: [],
    scopedRoleId: null,
    scopedRoleKey: null,
    note: String(note || '').trim().slice(0, 500) || null,
    createdByUserId: askingUserId || null,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt,
  };

  await agencyFinanceBridge.withAgencyLock(prisma, agencyCompanyId, async (tx) => {
    const freshAgency = await tx.company.findUnique({
      where: { id: agencyCompanyId },
      select: { settings: true },
    });
    const { fullSettings, agencyData } = parseAgencyData(freshAgency?.settings);
    const partnerships = [partnership, ...agencyData.partnerships.filter((p) => p.id !== partnershipId)];
    fullSettings.agencyData = { ...agencyData, partnerships };
    await tx.company.update({
      where: { id: agencyCompanyId },
      data: { settings: serializeCompanySettings(fullSettings) },
    });
  });

  if (targetCompany) {
    await agencyFinanceBridge.withAgencyLock(prisma, targetCompany.id, async (tx) => {
      const freshTarget = await tx.company.findUnique({
        where: { id: targetCompany.id },
        select: { settings: true },
      });
      const targetSettings = parseCompanySettings(freshTarget?.settings);
      const incoming = Array.isArray(targetSettings.agencyPartnershipRequests)
        ? targetSettings.agencyPartnershipRequests
        : [];
      const reqEntry = {
        id: partnershipId,
        token,
        status: 'PENDING',
        agencyCompanyId,
        agencyName: agencyCompany.name,
        requestedModules: normalizedRequested,
        approvedModules: null,
        note: partnership.note,
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt,
      };
      targetSettings.agencyPartnershipRequests = [
        reqEntry,
        ...incoming.filter((r) => r.id !== partnershipId),
      ];
      await tx.company.update({
        where: { id: targetCompany.id },
        data: { settings: serializeCompanySettings(targetSettings) },
      });
    });

    const modulesSummary = summarizeModulesAr(normalizedRequested).join('، ');
    await notifyClientAdmins(prisma, targetCompany.id, {
      title: `طلب شراكة إدارة من وكالة ${agencyCompany.name}`,
      message: `تطلب وكالة "${agencyCompany.name}" صلاحية إدارة: ${modulesSummary}`,
      modulesSummary,
      targetCompanyEmail: targetCompany.email || null,
      data: {
        partnershipId,
        token,
        agencyCompanyId,
        agencyName: agencyCompany.name,
        clientName: targetCompany.name,
        note: partnership.note,
        url: `/agency-partnership?token=${encodeURIComponent(token)}`,
        settingsUrl: '/settings/agency-partnership',
      },
    });
  }

  await writePartnerAuditLog(prisma, {
    companyId: agencyCompanyId,
    userId: askingUserId,
    action: 'PARTNERSHIP_REQUEST_CREATED',
    description: `إنشاء طلب شراكة وكالة${targetCompany ? ` مع شركة "${targetCompany.name}"` : ' (رابط دعوة)'}`,
    partnershipId,
    agencyCompanyId,
    agencyName: agencyCompany.name,
    metadata: { clientCompanyId: targetCompany?.id || null, requestedModules: normalizedRequested },
  });

  await logAgencyActivity({
    prisma,
    companyId: agencyCompanyId,
    userId: askingUserId,
    action: 'PARTNERSHIP_REQUEST_CREATED',
    clientId: partnership.clientId,
    clientName: targetCompany?.name || null,
    description: `طلب شراكة جديد${targetCompany ? ` لـ ${targetCompany.name}` : ''}`,
    metadata: { partnershipId, requestedModules: normalizedRequested },
  });

  return partnership;
}

async function listAgencyPartnerships({ agencyCompanyId, prisma = getSharedPrismaClient() }) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const { agencyData } = parseAgencyData(company?.settings);
  return agencyData.partnerships.map((p) => ({
    ...p,
    inviteUrl: p.inviteUrl || (p.token ? buildInviteUrl(p.token) : null),
  }));
}

async function findPartnershipByTokenOrId(prisma, { token = null, partnershipId = null, agencyCompanyId = null }) {
  const resolvedAgencyId = agencyCompanyId || parseAgencyCompanyIdFromToken(token);
  if (!resolvedAgencyId) return null;
  const agency = await prisma.company.findUnique({
    where: { id: resolvedAgencyId },
    select: { id: true, name: true, slug: true, logo: true, settings: true },
  });
  if (!agency) return null;
  const { agencyData } = parseAgencyData(agency.settings);
  const found = agencyData.partnerships.find(
    (p) => (token && p.token === token) || (partnershipId && p.id === partnershipId),
  );
  if (!found) return null;
  return { agency, partnership: found };
}

async function getInviteByToken({ token, currentCompanyId = null, prisma = getSharedPrismaClient() }) {
  const hit = await findPartnershipByTokenOrId(prisma, { token });
  if (!hit) {
    throw buildStatusError('رابط دعوة الشراكة غير صالح أو منتهي', 404, 'PARTNERSHIP_NOT_FOUND');
  }
  const { agency, partnership } = hit;
  if (partnership.expiresAt && partnership.status === 'PENDING' && new Date(partnership.expiresAt) < new Date()) {
    throw buildStatusError('انتهت صلاحية رابط دعوة الشراكة', 410, 'PARTNERSHIP_EXPIRED');
  }
  return {
    id: partnership.id,
    status: partnership.status,
    agencyCompanyId: agency.id,
    agencyName: agency.name,
    agencyLogo: agency.logo || null,
    clientCompanyId: partnership.clientCompanyId,
    clientName: partnership.clientName,
    requestedModules: normalizeModules(partnership.requestedModules),
    approvedModules: partnership.approvedModules ? normalizeModules(partnership.approvedModules) : null,
    note: partnership.note || null,
    createdAt: partnership.createdAt,
    expiresAt: partnership.expiresAt,
    matchesCurrentCompany: !partnership.clientCompanyId || partnership.clientCompanyId === currentCompanyId,
    moduleCatalog: Object.values(MODULE_DEFS),
  };
}

async function listClientIncomingPartnerships({ clientCompanyId, prisma = getSharedPrismaClient() }) {
  const company = await prisma.company.findUnique({
    where: { id: clientCompanyId },
    select: { id: true, name: true, settings: true },
  });
  if (!company) throw buildStatusError('الشركة غير موجودة', 404);
  const settings = parseCompanySettings(company.settings);
  const now = new Date();
  const requests = (Array.isArray(settings.agencyPartnershipRequests)
    ? settings.agencyPartnershipRequests
    : []
  ).map((reqItem) => {
    const isExpired =
      reqItem.status === 'EXPIRED' ||
      (reqItem.status === 'PENDING' && Boolean(reqItem.expiresAt) && new Date(reqItem.expiresAt) < now);
    return {
      ...reqItem,
      status: isExpired ? 'EXPIRED' : reqItem.status,
      isExpired,
    };
  });
  const managedByAgency =
    settings.managedByAgency && settings.managedByAgency.status === 'ACTIVE'
      ? settings.managedByAgency
      : null;

  return {
    managedByAgency,
    partnerships: requests,
    moduleCatalog: Object.values(MODULE_DEFS),
  };
}

async function syncScopedRolePermissions(prisma, { clientCompanyId, roleKey, roleName, approvedModules }) {
  const permissionKeys = buildPermissionKeysForModules(approvedModules);
  const dbPermissions = permissionKeys.length
    ? await prisma.permission.findMany({
        where: { key: { in: permissionKeys }, isActive: true },
        select: { id: true, key: true },
      })
    : [];

  let role = await prisma.role.findFirst({
    where: { key: roleKey, companyId: clientCompanyId },
  });

  if (!role) {
    role = await prisma.role.create({
      data: {
        key: roleKey,
        name: roleName,
        description: 'صلاحيات شريك الوكالة المحددة لكل وحدة',
        companyId: clientCompanyId,
        isBuiltIn: false,
        isSystem: false,
        isActive: true,
        priority: 40,
      },
    });
  } else {
    role = await prisma.role.update({
      where: { id: role.id },
      data: { name: roleName, isActive: true },
    });
  }

  await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
  if (dbPermissions.length > 0 && prisma.rolePermission?.createMany) {
    await prisma.rolePermission.createMany({
      data: dbPermissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
      skipDuplicates: true,
    });
  } else {
    for (const p of dbPermissions) {
      await prisma.rolePermission.create({
        data: { roleId: role.id, permissionId: p.id },
      });
    }
  }

  return { role, grantedPermissionKeys: dbPermissions.map((p) => p.key) };
}

async function resolveAgencyOperatorIds(prisma, agencyCompanyId, explicitUserIds = []) {
  const ids = new Set((explicitUserIds || []).filter(Boolean));
  const members = await prisma.userCompany.findMany({
    where: {
      companyId: agencyCompanyId,
      isActive: true,
      role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
    },
    select: { userId: true },
    take: 25,
  });
  for (const m of members) {
    if (m.userId) ids.add(m.userId);
  }
  const primaryUsers = await prisma.user.findMany({
    where: {
      companyId: agencyCompanyId,
      isActive: true,
      role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
    },
    select: { id: true },
    take: 10,
  });
  for (const u of primaryUsers) {
    if (u.id) ids.add(u.id);
  }
  return Array.from(ids);
}

async function approvePartnership({
  token = null,
  partnershipId = null,
  agencyCompanyIdHint = null,
  clientCompanyId,
  approvingUserId,
  approvingUserRole = null,
  approvedModules = null,
  prisma = getSharedPrismaClient(),
}) {
  if (!clientCompanyId) throw buildStatusError('معرف شركة العميل مطلوب', 400);
  await assertUserCanActOnCompany(
    prisma,
    approvingUserId,
    approvingUserRole,
    clientCompanyId,
    true,
    'موافقة الشراكة متاحة فقط لمالك أو مدير الشركة',
  );

  let resolvedAgencyId = agencyCompanyIdHint;
  if (!resolvedAgencyId && token) {
    resolvedAgencyId = parseAgencyCompanyIdFromToken(token);
  }
  if (!resolvedAgencyId) {
    const clientComp = await prisma.company.findUnique({
      where: { id: clientCompanyId },
      select: { settings: true },
    });
    const cs = parseCompanySettings(clientComp?.settings);
    const matchReq = (cs.agencyPartnershipRequests || []).find((r) => r.id === partnershipId);
    resolvedAgencyId = matchReq?.agencyCompanyId || null;
  }

  const hit = await findPartnershipByTokenOrId(prisma, {
    token,
    partnershipId,
    agencyCompanyId: resolvedAgencyId,
  });
  if (!hit) {
    throw buildStatusError('طلب الشراكة غير موجود', 404, 'PARTNERSHIP_NOT_FOUND');
  }

  const { agency, partnership } = hit;
  if (agency.id === clientCompanyId) {
    throw buildStatusError('لا يمكن ربط الوكالة بنفسها كشركة عميل', 400);
  }
  if (partnership.clientCompanyId && partnership.clientCompanyId !== clientCompanyId) {
    throw buildStatusError('هذه الدعوة مخصصة لشركة أخرى', 403, 'PARTNERSHIP_COMPANY_MISMATCH');
  }
  if (partnership.status === 'REVOKED') {
    throw buildStatusError('تم إلغاء طلب الشراكة هذا مسبقاً', 400, 'PARTNERSHIP_REVOKED');
  }
  if (partnership.expiresAt && partnership.status === 'PENDING' && new Date(partnership.expiresAt) < new Date()) {
    throw buildStatusError('انتهت صلاحية طلب الشراكة هذا', 410, 'PARTNERSHIP_EXPIRED');
  }

  const finalModules = normalizeModules(
    approvedModules || partnership.requestedModules,
    { defaultLevel: 'NONE' },
  );
  if (!hasAnyActiveModule(finalModules)) {
    throw buildStatusError('يجب تفعيل صلاحية وحدة واحدة على الأقل للموافقة على الشراكة', 400);
  }

  const clientCompany = await prisma.company.findUnique({
    where: { id: clientCompanyId },
    select: { id: true, name: true, publicCode: true, settings: true },
  });
  if (!clientCompany) throw buildStatusError('شركة العميل غير موجودة', 404);

  const shortId = partnership.id.replace(/[^a-zA-Z0-9]/g, '').slice(-10);
  const roleKey = `AGENCY_PARTNER_${shortId}`;
  const roleName = `شريك وكالة: ${agency.name}`.slice(0, 80);

  const { role: scopedRole, grantedPermissionKeys } = await syncScopedRolePermissions(prisma, {
    clientCompanyId,
    roleKey,
    roleName,
    approvedModules: finalModules,
  });

  const operatorIds = await resolveAgencyOperatorIds(prisma, agency.id, partnership.operatorUserIds);
  const provisionedUserIds = [];
  const preservedExistingUserIds = [];

  for (const opUserId of operatorIds) {
    const existing = await prisma.userCompany.findUnique({
      where: { userId_companyId: { userId: opUserId, companyId: clientCompanyId } },
      select: { id: true, role: true, isActive: true, roleId: true },
    });
    const isNativeAdmin =
      existing &&
      existing.isActive &&
      ['OWNER', 'COMPANY_ADMIN'].includes(String(existing.role || '').toUpperCase()) &&
      existing.roleId !== scopedRole.id;

    if (isNativeAdmin) {
      preservedExistingUserIds.push(opUserId);
      continue;
    }

    await prisma.userCompany.upsert({
      where: { userId_companyId: { userId: opUserId, companyId: clientCompanyId } },
      update: {
        role: 'AGENT',
        roleId: scopedRole.id,
        isActive: true,
      },
      create: {
        userId: opUserId,
        companyId: clientCompanyId,
        role: 'AGENT',
        roleId: scopedRole.id,
        isActive: true,
        isDefault: false,
      },
    });
    provisionedUserIds.push(opUserId);
  }

  permissionService.clearUserPermissionCache(null, clientCompanyId);
  invalidateManagedBadgeCache(clientCompanyId);

  const nowIso = new Date().toISOString();
  const managedByAgency = {
    partnershipId: partnership.id,
    agencyCompanyId: agency.id,
    agencyName: agency.name,
    status: 'ACTIVE',
    approvedModules: finalModules,
    approvedAt: nowIso,
    approvedByUserId: approvingUserId,
  };

  await agencyFinanceBridge.withAgencyLock(prisma, clientCompanyId, async (tx) => {
    const freshClient = await tx.company.findUnique({
      where: { id: clientCompanyId },
      select: { settings: true },
    });
    const cs = parseCompanySettings(freshClient?.settings);
    cs.managedByAgency = managedByAgency;
    const incoming = Array.isArray(cs.agencyPartnershipRequests) ? cs.agencyPartnershipRequests : [];
    const updatedReq = {
      id: partnership.id,
      token: partnership.token,
      status: 'ACTIVE',
      agencyCompanyId: agency.id,
      agencyName: agency.name,
      requestedModules: partnership.requestedModules,
      approvedModules: finalModules,
      scopedRoleId: scopedRole.id,
      scopedRoleKey: roleKey,
      approvedAt: nowIso,
      updatedAt: nowIso,
    };
    cs.agencyPartnershipRequests = [updatedReq, ...incoming.filter((r) => r.id !== partnership.id)];
    await tx.company.update({
      where: { id: clientCompanyId },
      data: { settings: serializeCompanySettings(cs) },
    });
  });

  let updatedPartnership = null;
  await agencyFinanceBridge.withAgencyLock(prisma, agency.id, async (tx) => {
    const freshAgency = await tx.company.findUnique({
      where: { id: agency.id },
      select: { settings: true },
    });
    const { fullSettings, agencyData } = parseAgencyData(freshAgency?.settings);
    const partnerships = agencyData.partnerships.map((p) => {
      if (p.id !== partnership.id) return p;
      updatedPartnership = {
        ...p,
        status: 'ACTIVE',
        clientCompanyId,
        clientName: clientCompany.name,
        clientPublicCode: clientCompany.publicCode || null,
        approvedModules: finalModules,
        scopedRoleId: scopedRole.id,
        scopedRoleKey: roleKey,
        provisionedUserIds,
        preservedExistingUserIds,
        approvedByUserId: approvingUserId,
        approvedAt: nowIso,
        updatedAt: nowIso,
      };
      return updatedPartnership;
    });

    // Sync client portfolio entry so client company appears immediately in Agency Hub
    const clients = [...agencyData.clients];
    const foldedClientName = foldPartnerLookupName(clientCompany.name);
    let matchedAny = false;
    let matchedClientId = partnership.clientId || null;

    let partnerAssets = null;
    if (finalModules.ads && finalModules.ads !== 'NONE') {
      partnerAssets = await fetchPartnerMetaAssets(prisma, clientCompanyId).catch(() => null);
    }

    for (let i = 0; i < clients.length; i += 1) {
      const c = clients[i];
      const isMatch =
        (partnership.clientId && c.id === partnership.clientId) ||
        c.linkedCompanyId === clientCompanyId ||
        c.partnershipId === partnership.id;
      if (!isMatch) continue;
      matchedAny = true;
      if (!matchedClientId) matchedClientId = c.id;
      clients[i] = applyPartnershipAndAssetsToClient(c, {
        clientCompanyId,
        partnershipId: partnership.id,
        approvedModules: finalModules,
        partnerAssets,
        nowIso,
      });
    }

    if (!matchedAny) {
      const unlinkedMatches = clients.filter(
        (c) => !c.linkedCompanyId && foldedClientName && foldPartnerLookupName(c.name) === foldedClientName,
      );
      if (unlinkedMatches.length === 1) {
        const idx = clients.indexOf(unlinkedMatches[0]);
        matchedAny = true;
        matchedClientId = clients[idx].id;
        clients[idx] = applyPartnershipAndAssetsToClient(clients[idx], {
          clientCompanyId,
          partnershipId: partnership.id,
          approvedModules: finalModules,
          partnerAssets,
          nowIso,
        });
      }
    }

    if (!matchedAny) {
      const baseClient = {
        id: partnership.clientId || `cli_${crypto.randomBytes(6).toString('hex')}`,
        name: clientCompany.name,
        status: 'ACTIVE',
        pricingModel: 'RETAINER',
        baseRetainer: 0,
        monthlyBudget: 0,
        isOffPlatform: false,
        linkedCompanyId: clientCompanyId,
        partnershipId: partnership.id,
        partnershipStatus: 'ACTIVE',
        partnershipModules: finalModules,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      clients.unshift(
        applyPartnershipAndAssetsToClient(baseClient, {
          clientCompanyId,
          partnershipId: partnership.id,
          approvedModules: finalModules,
          partnerAssets,
          nowIso,
        }),
      );
      matchedClientId = baseClient.id;
    }

    if (updatedPartnership && !updatedPartnership.clientId && matchedClientId) {
      updatedPartnership.clientId = matchedClientId;
      for (let i = 0; i < partnerships.length; i += 1) {
        if (partnerships[i].id === partnership.id) {
          partnerships[i] = { ...partnerships[i], clientId: matchedClientId };
        }
      }
    }

    fullSettings.agencyData = { ...agencyData, partnerships, clients };
    await tx.company.update({
      where: { id: agency.id },
      data: { settings: serializeCompanySettings(fullSettings) },
    });
  });

  await Promise.all([
    writePartnerAuditLog(prisma, {
      companyId: clientCompanyId,
      userId: approvingUserId,
      action: 'PARTNERSHIP_APPROVED',
      description: `تمت الموافقة على شراكة وكالة "${agency.name}" (${summarizeModulesAr(finalModules).join('، ')})`,
      partnershipId: partnership.id,
      agencyCompanyId: agency.id,
      agencyName: agency.name,
      metadata: { approvedModules: finalModules, grantedPermissionsCount: grantedPermissionKeys.length },
    }),
    writePartnerAuditLog(prisma, {
      companyId: agency.id,
      userId: approvingUserId,
      action: 'PARTNERSHIP_APPROVED',
      description: `وافقت شركة "${clientCompany.name}" على شراكة الوكالة`,
      partnershipId: partnership.id,
      agencyCompanyId: agency.id,
      agencyName: agency.name,
      metadata: { clientCompanyId, approvedModules: finalModules },
    }),
    logAgencyActivity({
      prisma,
      companyId: agency.id,
      userId: approvingUserId,
      action: 'PARTNERSHIP_APPROVED',
      clientId: partnership.clientId,
      clientName: clientCompany.name,
      description: `تفعيل شراكة وكالة مع ${clientCompany.name}`,
      metadata: { partnershipId: partnership.id, clientCompanyId, approvedModules: finalModules },
    }),
  ]);

  return updatedPartnership;
}

async function updatePartnershipPermissions({
  partnershipId,
  clientCompanyId,
  actorUserId,
  actorRole = null,
  approvedModules,
  prisma = getSharedPrismaClient(),
}) {
  await assertUserCanActOnCompany(
    prisma,
    actorUserId,
    actorRole,
    clientCompanyId,
    true,
    'تعديل صلاحيات الوكالة متاح فقط لمالك أو مدير الشركة',
  );

  const clientComp = await prisma.company.findUnique({
    where: { id: clientCompanyId },
    select: { id: true, name: true, settings: true },
  });
  if (!clientComp) throw buildStatusError('الشركة غير موجودة', 404);
  const cs = parseCompanySettings(clientComp.settings);
  const reqEntry = (cs.agencyPartnershipRequests || []).find((r) => r.id === partnershipId);
  const agencyCompanyId = reqEntry?.agencyCompanyId || cs.managedByAgency?.agencyCompanyId;
  if (!agencyCompanyId) {
    throw buildStatusError('الشراكة غير موجودة لهذه الشركة', 404);
  }

  const hit = await findPartnershipByTokenOrId(prisma, {
    partnershipId,
    agencyCompanyId,
  });
  if (!hit || hit.partnership.clientCompanyId !== clientCompanyId) {
    throw buildStatusError('الشراكة غير موجودة', 404);
  }
  if (hit.partnership.status !== 'ACTIVE') {
    throw buildStatusError('الشراكة غير مفعّلة حالياً', 400);
  }

  const nextModules = normalizeModules(approvedModules, { defaultLevel: 'NONE' });
  if (!hasAnyActiveModule(nextModules)) {
    throw buildStatusError('يجب إبقاء وحدة واحدة نشطة على الأقل أو إلغاء الشراكة بالكامل', 400);
  }

  const { agency, partnership } = hit;
  await syncScopedRolePermissions(prisma, {
    clientCompanyId,
    roleKey: partnership.scopedRoleKey || `AGENCY_PARTNER_${partnership.id.slice(-10)}`,
    roleName: `شريك وكالة: ${agency.name}`.slice(0, 80),
    approvedModules: nextModules,
  });

  permissionService.clearUserPermissionCache(null, clientCompanyId);
  invalidateManagedBadgeCache(clientCompanyId);

  const nowIso = new Date().toISOString();
  await agencyFinanceBridge.withAgencyLock(prisma, clientCompanyId, async (tx) => {
    const fresh = await tx.company.findUnique({ where: { id: clientCompanyId }, select: { settings: true } });
    const freshSettings = parseCompanySettings(fresh?.settings);
    if (freshSettings.managedByAgency?.partnershipId === partnershipId) {
      freshSettings.managedByAgency = {
        ...freshSettings.managedByAgency,
        approvedModules: nextModules,
        updatedAt: nowIso,
      };
    }
    freshSettings.agencyPartnershipRequests = (freshSettings.agencyPartnershipRequests || []).map((r) =>
      r.id === partnershipId ? { ...r, approvedModules: nextModules, updatedAt: nowIso } : r,
    );
    await tx.company.update({
      where: { id: clientCompanyId },
      data: { settings: serializeCompanySettings(freshSettings) },
    });
  });

  let updatedPartnership = null;
  await agencyFinanceBridge.withAgencyLock(prisma, agency.id, async (tx) => {
    const freshAgency = await tx.company.findUnique({ where: { id: agency.id }, select: { settings: true } });
    const { fullSettings, agencyData } = parseAgencyData(freshAgency?.settings);
    const partnerships = agencyData.partnerships.map((p) => {
      if (p.id !== partnershipId) return p;
      updatedPartnership = { ...p, approvedModules: nextModules, updatedAt: nowIso };
      return updatedPartnership;
    });
    const clients = agencyData.clients.map((c) =>
      c.partnershipId === partnershipId || c.linkedCompanyId === clientCompanyId
        ? { ...c, partnershipModules: nextModules, updatedAt: nowIso }
        : c,
    );
    fullSettings.agencyData = { ...agencyData, partnerships, clients };
    await tx.company.update({
      where: { id: agency.id },
      data: { settings: serializeCompanySettings(fullSettings) },
    });
  });

  await writePartnerAuditLog(prisma, {
    companyId: clientCompanyId,
    userId: actorUserId,
    action: 'PARTNERSHIP_PERMISSIONS_UPDATED',
    description: `تعديل صلاحيات وكالة "${agency.name}" إلى: ${summarizeModulesAr(nextModules).join('، ')}`,
    partnershipId,
    agencyCompanyId: agency.id,
    agencyName: agency.name,
    metadata: { approvedModules: nextModules },
  });

  return updatedPartnership;
}

async function revokePartnership({
  partnershipId,
  agencyCompanyIdHint = null,
  actorUserId,
  actorRole = null,
  actorCompanyId,
  reason = '',
  prisma = getSharedPrismaClient(),
}) {
  let resolvedAgencyId = agencyCompanyIdHint;
  if (!resolvedAgencyId && actorCompanyId) {
    const comp = await prisma.company.findUnique({
      where: { id: actorCompanyId },
      select: { settings: true },
    });
    const cs = parseCompanySettings(comp?.settings);
    const reqMatch = (cs.agencyPartnershipRequests || []).find((r) => r.id === partnershipId);
    const ownMatch = (cs.agencyData?.partnerships || []).find((p) => p.id === partnershipId);
    resolvedAgencyId = reqMatch?.agencyCompanyId || (ownMatch ? actorCompanyId : null);
  }

  const hit = await findPartnershipByTokenOrId(prisma, {
    partnershipId,
    agencyCompanyId: resolvedAgencyId,
  });
  if (!hit) throw buildStatusError('الشراكة غير موجودة', 404);

  const { agency, partnership } = hit;
  const isAllowedActorCompany =
    actorCompanyId === agency.id || (partnership.clientCompanyId && actorCompanyId === partnership.clientCompanyId);
  if (!isAllowedActorCompany && String(actorRole || '').toUpperCase() !== 'SUPER_ADMIN') {
    throw buildStatusError('غير مصرح بإلغاء هذه الشراكة', 403);
  }
  const isAiService = String(actorRole || '').toUpperCase() === 'AI_SERVICE';
  if (!isAiService || (actorUserId && actorUserId !== 'ai-service')) {
    await assertUserCanActOnCompany(
      prisma,
      actorUserId,
      isAiService ? 'USER' : actorRole,
      actorCompanyId,
      true,
      'سحب الشراكة متاح فقط لمالك أو مدير الشركة',
    );
  }

  // Nothing at the client changes unless the client itself has this partnership on record.
  const clientSide = partnership.clientCompanyId
    ? await prisma.company.findUnique({ where: { id: partnership.clientCompanyId }, select: { settings: true } })
    : null;
  const clientCompanyId = hasPartnershipOnRecord(parseCompanySettings(clientSide?.settings), { partnershipId, agencyCompanyId: agency.id })
    ? partnership.clientCompanyId
    : null;
  const preserved = new Set(partnership.preservedExistingUserIds || []);
  const toDeactivate = (partnership.provisionedUserIds || []).filter((id) => !preserved.has(id));

  if (clientCompanyId && toDeactivate.length > 0) {
    await prisma.userCompany.updateMany({
      where: {
        companyId: clientCompanyId,
        userId: { in: toDeactivate },
        ...(partnership.scopedRoleId ? { roleId: partnership.scopedRoleId } : {}),
      },
      data: { isActive: false },
    });
  }
  if (clientCompanyId && partnership.scopedRoleId) {
    // Only the partner role made inside that company, never another role by its id.
    await prisma.role
      .update({
        where: { id: partnership.scopedRoleId, companyId: clientCompanyId, key: { startsWith: 'AGENCY_PARTNER_' } },
        data: { isActive: false },
      })
      .catch(() => null);
  }

  if (clientCompanyId) {
    permissionService.clearUserPermissionCache(null, clientCompanyId);
    invalidateManagedBadgeCache(clientCompanyId);
  }

  const nowIso = new Date().toISOString();
  let promotedFallback = null;
  if (clientCompanyId) {
    await agencyFinanceBridge.withAgencyLock(prisma, clientCompanyId, async (tx) => {
      const fresh = await tx.company.findUnique({ where: { id: clientCompanyId }, select: { settings: true } });
      const freshSettings = parseCompanySettings(fresh?.settings);
      freshSettings.agencyPartnershipRequests = (freshSettings.agencyPartnershipRequests || []).map((r) =>
        r.id === partnershipId ? { ...r, status: 'REVOKED', revokedAt: nowIso, updatedAt: nowIso } : r,
      );
      if (freshSettings.managedByAgency?.partnershipId === partnershipId) {
        const remainingActive = (freshSettings.agencyPartnershipRequests || [])
          .filter((r) => r && r.id !== partnershipId && r.status === 'ACTIVE' && hasAnyActiveModule(r.approvedModules))
          .sort((a, b) => {
            const aSame = a.agencyCompanyId === agency.id ? 1 : 0;
            const bSame = b.agencyCompanyId === agency.id ? 1 : 0;
            if (bSame !== aSame) return bSame - aSame;
            return String(b.approvedAt || b.updatedAt || b.createdAt || '').localeCompare(
              String(a.approvedAt || a.updatedAt || a.createdAt || ''),
            );
          });
        if (remainingActive.length > 0) {
          const nextReq = remainingActive[0];
          const nextMods = normalizeModules(nextReq.approvedModules || {});
          freshSettings.managedByAgency = {
            partnershipId: nextReq.id,
            agencyCompanyId: nextReq.agencyCompanyId,
            agencyName: nextReq.agencyName || agency.name,
            status: 'ACTIVE',
            approvedModules: nextMods,
            approvedAt: nextReq.approvedAt || nowIso,
            approvedByUserId: nextReq.approvedByUserId || null,
            updatedAt: nowIso,
          };
          promotedFallback = {
            ...nextReq,
            approvedModules: nextMods,
          };
        } else {
          delete freshSettings.managedByAgency;
        }
      }
      await tx.company.update({
        where: { id: clientCompanyId },
        data: { settings: serializeCompanySettings(freshSettings) },
      });
    });
  }

  let revoked = null;
  let promotedAgencyPart = null;
  await agencyFinanceBridge.withAgencyLock(prisma, agency.id, async (tx) => {
    const freshAgency = await tx.company.findUnique({ where: { id: agency.id }, select: { settings: true } });
    const { fullSettings, agencyData } = parseAgencyData(freshAgency?.settings);
    const partnerships = agencyData.partnerships.map((p) => {
      if (p.id !== partnershipId) return p;
      revoked = {
        ...p,
        status: 'REVOKED',
        revokedAt: nowIso,
        revokedByUserId: actorUserId,
        revokedReason: String(reason || '').trim() || null,
        updatedAt: nowIso,
      };
      return revoked;
    });
    const sameAgencyFallback =
      promotedFallback && promotedFallback.agencyCompanyId === agency.id
        ? partnerships.find((p) => p.id === promotedFallback.id && p.status === 'ACTIVE') || null
        : null;
    promotedAgencyPart = sameAgencyFallback;

    const clients = agencyData.clients.map((c) => {
      if (c.partnershipId !== partnershipId) return c;
      if (sameAgencyFallback) {
        return {
          ...c,
          partnershipId: sameAgencyFallback.id,
          partnershipStatus: 'ACTIVE',
          partnershipModules: promotedFallback.approvedModules,
          updatedAt: nowIso,
        };
      }
      return { ...c, partnershipStatus: 'REVOKED', updatedAt: nowIso };
    });
    fullSettings.agencyData = { ...agencyData, partnerships, clients };
    await tx.company.update({
      where: { id: agency.id },
      data: { settings: serializeCompanySettings(fullSettings) },
    });
  });

  if (clientCompanyId && promotedAgencyPart) {
    const targetRoleId = promotedFallback?.scopedRoleId || promotedAgencyPart.scopedRoleId || null;
    if (targetRoleId) {
      await prisma.role
        ?.update({ where: { id: targetRoleId }, data: { isActive: true } })
        .catch(() => null);
      const opIds = (promotedAgencyPart.provisionedUserIds || []).filter(
        (id) => !(promotedAgencyPart.preservedExistingUserIds || []).includes(id),
      );
      if (opIds.length > 0) {
        await prisma.userCompany
          ?.updateMany({
            where: { companyId: clientCompanyId, userId: { in: opIds } },
            data: { role: 'AGENT', roleId: targetRoleId, isActive: true },
          })
          .catch(() => null);
      }
    }
    permissionService.clearUserPermissionCache(null, clientCompanyId);
    invalidateManagedBadgeCache(clientCompanyId);
  }

  if (clientCompanyId) {
    await writePartnerAuditLog(prisma, {
      companyId: clientCompanyId,
      userId: actorUserId,
      action: 'PARTNERSHIP_REVOKED',
      description: `تم سحب/إلغاء شراكة وكالة "${agency.name}"`,
      partnershipId,
      agencyCompanyId: agency.id,
      agencyName: agency.name,
      severity: 'WARNING',
      metadata: { reason: reason || null },
    });
  }

  await writePartnerAuditLog(prisma, {
    companyId: agency.id,
    userId: actorUserId,
    action: 'PARTNERSHIP_REVOKED',
    description: `تم إنهاء شراكة الوكالة${partnership.clientName ? ` مع "${partnership.clientName}"` : ''}`,
    partnershipId,
    agencyCompanyId: agency.id,
    agencyName: agency.name,
    severity: 'WARNING',
    metadata: { clientCompanyId, reason: reason || null },
  });

  return revoked;
}

async function getPartnershipAuditLog({
  partnershipId,
  requesterCompanyId,
  limit = 50,
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: requesterCompanyId },
    select: { settings: true },
  });
  const settings = parseCompanySettings(company?.settings);
  const reqMatch = (settings.agencyPartnershipRequests || []).find((r) => r.id === partnershipId);
  const ownMatch = (settings.agencyData?.partnerships || []).find((p) => p.id === partnershipId);

  const agencyCompanyId = reqMatch?.agencyCompanyId || (ownMatch ? requesterCompanyId : null);
  if (!agencyCompanyId) {
    throw buildStatusError('الشراكة غير موجودة', 404);
  }
  const hit = await findPartnershipByTokenOrId(prisma, { partnershipId, agencyCompanyId });
  if (!hit) throw buildStatusError('الشراكة غير موجودة', 404);

  const { partnership } = hit;
  if (
    requesterCompanyId !== partnership.agencyCompanyId &&
    requesterCompanyId !== partnership.clientCompanyId
  ) {
    throw buildStatusError('غير مصرح بعرض سجل التدقيق لهذه الشراكة', 403);
  }

  const targetCompanyId = partnership.clientCompanyId || partnership.agencyCompanyId;
  const rows = await prisma.activityLog.findMany({
    where: {
      companyId: targetCompanyId,
      category: 'AGENCY_PARTNERSHIP',
    },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: Math.max(1, Math.min(200, Number(limit) || 50)),
  });

  return rows
    .filter((r) => !r.targetId || r.targetId === partnershipId)
    .map((r) => ({
      id: r.id,
      action: r.action,
      description: r.description,
      severity: r.severity,
      createdAt: r.createdAt,
      actor: r.user
        ? {
            id: r.user.id,
            name: `${r.user.firstName || ''} ${r.user.lastName || ''}`.trim() || r.user.email,
            email: r.user.email,
          }
        : null,
      metadata: (() => {
        try {
          return r.metadata ? JSON.parse(r.metadata) : {};
        } catch {
          return {};
        }
      })(),
    }));
}

function classifyRequestModule(req) {
  const path = String(req.originalUrl || req.path || '').toLowerCase();
  if (path.includes('/agency-partnership')) return { module: 'partnership_meta', isSpendMutation: false };
  if (
    path.includes('/facebook/ads') ||
    path.includes('/facebook-ads') ||
    path.includes('/tiktok-ads') ||
    path.includes('/google-ads') ||
    path.includes('/competitors')
  ) {
    const isSpendMutation =
      req.method !== 'GET' &&
      (/budget|spend|publish|campaign|adset|create|status/i.test(path) ||
        (req.body &&
          ('daily_budget' in req.body ||
            'lifetime_budget' in req.body ||
            'dailyBudget' in req.body ||
            'budget' in req.body)));
    return { module: 'ads', isSpendMutation };
  }
  if (
    path.includes('/orders') ||
    path.includes('/products') ||
    path.includes('/inventory') ||
    path.includes('/warehouses') ||
    path.includes('/returns') ||
    path.includes('/pos')
  ) {
    const isSpendMutation =
      req.method !== 'GET' &&
      /refund|approve|payment|payout|treasury/i.test(path);
    return { module: 'orders_inventory', isSpendMutation };
  }
  if (
    path.includes('/conversations') ||
    path.includes('/whatsapp') ||
    path.includes('/facebook/integration') ||
    path.includes('/facebook/posts') ||
    path.includes('/telegram') ||
    path.includes('/inbox') ||
    path.includes('/unified-inbox')
  ) {
    const isSpendMutation =
      req.method !== 'GET' && /broadcast|campaign/i.test(path);
    return { module: 'inbox', isSpendMutation };
  }
  if (path.includes('/hr')) {
    const isSpendMutation =
      req.method !== 'GET' && /payroll|advance|bonus|deduction/i.test(path);
    return { module: 'hr', isSpendMutation };
  }
  return { module: null, isSpendMutation: false };
}

async function getManagedByAgencyCached(prisma, companyId) {
  const key = String(companyId || '');
  if (!key) return null;
  const cached = _managedBadgeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const comp = await executeWithRetry(() =>
    prisma.company.findUnique({
      where: { id: key },
      select: { settings: true },
    }),
  );
  const settings = parseCompanySettings(comp?.settings);
  const badge = settings.managedByAgency || null;
  _managedBadgeCache.set(key, {
    value: badge,
    expiresAt: Date.now() + MANAGED_CACHE_TTL_MS,
  });
  return badge;
}

/**
 * Enforces per-module partnership level (`NONE` / `REPORT_ONLY` / `MANAGE` / `MANAGE_SPEND`)
 * and writes audit logs whenever an `AGENCY_PARTNER_*` operator opens or mutates a managed client company.
 */
async function enforceAndAuditPartnerRequest(req, res, next) {
  try {
    const roleUpper = String(req.user?.role || '').toUpperCase();
    if (!roleUpper.startsWith('AGENCY_PARTNER_')) {
      return next();
    }

    const companyId = req.user.companyId || req.user.effectiveCompanyId;
    if (!companyId) return next();

    const prisma = getSharedPrismaClient();
    const managed = await getManagedByAgencyCached(prisma, companyId);
    if (!managed || managed.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        code: 'AGENCY_PARTNERSHIP_REVOKED',
        message: 'تم سحب صلاحية شراكة الوكالة لهذه الشركة',
      });
    }

    req.user.agencyPartnership = managed;

    const { module: modKey, isSpendMutation } = classifyRequestModule(req);
    const isRead = req.method === 'GET' || req.method === 'HEAD';

    if (modKey && modKey !== 'partnership_meta') {
      const level = String(managed.approvedModules?.[modKey] || 'NONE').toUpperCase();
      if (level === 'NONE') {
        return res.status(403).json({
          success: false,
          code: 'AGENCY_MODULE_DENIED',
          message: `العميل لم يمنح الوكالة صلاحية الوصول لوحدة (${MODULE_DEFS[modKey]?.labelAr || modKey})`,
        });
      }
      if (level === 'REPORT_ONLY' && !isRead) {
        return res.status(403).json({
          success: false,
          code: 'AGENCY_REPORT_ONLY',
          message: `صلاحية الوكالة في وحدة (${MODULE_DEFS[modKey]?.labelAr || modKey}) هي "تقرير فقط"`,
        });
      }
      if (level === 'MANAGE' && isSpendMutation) {
        return res.status(403).json({
          success: false,
          code: 'AGENCY_SPEND_PERMISSION_REQUIRED',
          message: `هذا الإجراء يتطلب صلاحية "إدارة + صرف" في وحدة (${MODULE_DEFS[modKey]?.labelAr || modKey})`,
        });
      }
    }

    // Record audit entry after response completes
    const cleanPath = String(req.originalUrl || req.path || '').split('?')[0];
    const shouldAuditRead = modKey && modKey !== 'partnership_meta' && isRead;
    let skipReadThrottle = false;
    if (shouldAuditRead) {
      const throttleKey = `${req.user.id}:${companyId}:${modKey}`;
      const last = _readAuditThrottle.get(throttleKey) || 0;
      if (Date.now() - last < READ_AUDIT_THROTTLE_MS) {
        skipReadThrottle = true;
      } else {
        _readAuditThrottle.set(throttleKey, Date.now());
      }
    }

    if (!isRead || (shouldAuditRead && !skipReadThrottle)) {
      res.on('finish', () => {
        if (res.statusCode >= 500) return;
        const actionType = isRead ? 'PARTNER_MODULE_VIEW' : 'PARTNER_RESOURCE_MUTATION';
        const modLabel = modKey && MODULE_DEFS[modKey] ? MODULE_DEFS[modKey].labelAr : 'النظام';
        writePartnerAuditLog(prisma, {
          companyId,
          userId: req.user.id,
          action: actionType,
          description: isRead
            ? `فتح شريك الوكالة (${managed.agencyName}) وحدة ${modLabel}`
            : `نفّذ شريك الوكالة (${managed.agencyName}) عملية ${req.method} على ${cleanPath}`,
          partnershipId: managed.partnershipId,
          agencyCompanyId: managed.agencyCompanyId,
          agencyName: managed.agencyName,
          metadata: {
            method: req.method,
            path: cleanPath,
            module: modKey,
            statusCode: res.statusCode,
          },
        });
      });
    }

    return next();
  } catch (err) {
    console.warn('[AGENCY-PARTNERSHIP-GUARD]', err.message);
    return next();
  }
}

function foldPartnerLookupName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

function sortPartnershipsNewestFirst(list = []) {
  return [...list].sort((a, b) =>
    String(b?.approvedAt || b?.updatedAt || b?.createdAt || '').localeCompare(
      String(a?.approvedAt || a?.updatedAt || a?.createdAt || ''),
    ),
  );
}

async function authorizePartnerAgentAccess({
  agencyCompanyId,
  client = null,
  partnershipId = null,
  clientId = null,
  clientCompanyId = null,
  action = 'LIST_AGENTS',
  targetRole = null,
  agentId = null,
  agentName = null,
  summary = null,
  askingUserId = null,
  prisma = getSharedPrismaClient(),
}) {
  const agency = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, name: true, settings: true },
  });
  if (!agency) throw buildStatusError('شركة الوكالة غير موجودة', 404);

  const { agencyData } = parseAgencyData(agency.settings);
  const partnerships = Array.isArray(agencyData.partnerships) ? agencyData.partnerships : [];
  const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
  const activePartnerships = partnerships.filter((p) => p && p.status === 'ACTIVE' && p.clientCompanyId);

  const availableSummary = activePartnerships.map((p) => ({
    partnershipId: p.id,
    clientCompanyId: p.clientCompanyId,
    clientName: p.clientName || null,
    clientId: p.clientId || null,
    approvedModules: normalizeModules(p.approvedModules || {}),
  }));

  let candidates = [];
  if (partnershipId) {
    const exact = activePartnerships.find((p) => p.id === String(partnershipId).trim());
    if (exact) candidates = [exact];
  } else if (clientCompanyId) {
    const targetId = String(clientCompanyId).trim();
    candidates = activePartnerships.filter((p) => p.clientCompanyId === targetId);
  } else if (clientId) {
    const cid = String(clientId).trim();
    const linked = clients.find((c) => c.id === cid);
    candidates = activePartnerships.filter(
      (p) =>
        p.clientId === cid ||
        (linked?.partnershipId && p.id === linked.partnershipId) ||
        (linked?.linkedCompanyId && p.clientCompanyId === linked.linkedCompanyId),
    );
  } else if (client) {
    const raw = String(client).trim();
    const folded = foldPartnerLookupName(raw);
    const exactMatch = (p) => {
      if (p.id === raw || p.clientCompanyId === raw || p.clientId === raw || p.clientPublicCode === raw) {
        return true;
      }
      if (p.clientName && foldPartnerLookupName(p.clientName) === folded) return true;
      const linked = clients.find(
        (c) => (p.clientId && c.id === p.clientId) || c.partnershipId === p.id || c.linkedCompanyId === p.clientCompanyId,
      );
      return Boolean(linked?.name && foldPartnerLookupName(linked.name) === folded);
    };
    candidates = activePartnerships.filter(exactMatch);

    if (candidates.length === 0 && folded) {
      const partialMatches = activePartnerships.filter((p) => {
        if (p.clientName && foldPartnerLookupName(p.clientName).includes(folded)) return true;
        const linked = clients.find(
          (c) => (p.clientId && c.id === p.clientId) || c.partnershipId === p.id || c.linkedCompanyId === p.clientCompanyId,
        );
        return Boolean(linked?.name && foldPartnerLookupName(linked.name).includes(folded));
      });
      const distinctCompanies = new Set(partialMatches.map((p) => p.clientCompanyId).filter(Boolean));
      if (partialMatches.length === 1 || distinctCompanies.size === 1) {
        candidates = partialMatches;
      }
    }
  }

  let matched = candidates.length > 0 ? sortPartnershipsNewestFirst(candidates)[0] : null;

  if (!matched) {
    const requestedRef = String(partnershipId || clientCompanyId || clientId || client || '').trim();
    const nonActive = requestedRef
      ? partnerships.find(
          (p) =>
            p.id === requestedRef ||
            p.clientCompanyId === requestedRef ||
            p.clientId === requestedRef ||
            (p.clientName && foldPartnerLookupName(p.clientName) === foldPartnerLookupName(requestedRef)),
        )
      : null;
    if (nonActive && nonActive.status !== 'ACTIVE') {
      throw buildStatusError(
        `الشراكة مع العميل (${nonActive.clientName || requestedRef}) ليست نشطة حالياً (${nonActive.status})`,
        403,
        'PARTNERSHIP_NOT_ACTIVE',
      );
    }
    const err = buildStatusError(
      'لم يتم العثور على شراكة وكالة نشطة مطابقة لهذا العميل',
      404,
      'PARTNER_NOT_FOUND',
    );
    err.availablePartners = availableSummary;
    throw err;
  }

  const clientCompany = await prisma.company.findUnique({
    where: { id: matched.clientCompanyId },
    select: { id: true, name: true, isActive: true, settings: true },
  });
  if (!clientCompany || clientCompany.isActive === false) {
    throw buildStatusError('شركة العميل غير موجودة أو غير مفعّلة', 404, 'CLIENT_COMPANY_NOT_FOUND');
  }

  const clientSettings = parseCompanySettings(clientCompany.settings);
  const managed = clientSettings.managedByAgency;
  if (
    !partnershipId &&
    candidates.length > 1 &&
    managed?.status === 'ACTIVE' &&
    (!managed.agencyCompanyId || managed.agencyCompanyId === agencyCompanyId) &&
    managed.partnershipId &&
    matched.id !== managed.partnershipId
  ) {
    const canonical = candidates.find(
      (p) => p.id === managed.partnershipId && p.clientCompanyId === clientCompany.id,
    );
    if (canonical) matched = canonical;
  }
  if (managed) {
    if (
      managed.status !== 'ACTIVE' ||
      (managed.agencyCompanyId && managed.agencyCompanyId !== agencyCompanyId) ||
      (managed.partnershipId && managed.partnershipId !== matched.id)
    ) {
      throw buildStatusError('تم سحب أو تعليق صلاحية شراكة الوكالة لهذه الشركة', 403, 'AGENCY_PARTNERSHIP_REVOKED');
    }
  }

  const approval = clientApprovedPartnership(clientSettings, { partnershipId: matched.id, agencyCompanyId });
  if (!approval) {
    throw buildStatusError('هذه الشراكة غير معتمدة من شركة العميل', 403, 'AGENCY_PARTNERSHIP_REVOKED');
  }

  const approvedModules = normalizeModules(approval.approvedModules || {});
  if (!hasAnyActiveModule(approvedModules)) {
    throw buildStatusError('لا توجد أي وحدة مفعّلة في هذه الشراكة', 403, 'AGENCY_MODULE_DENIED');
  }

  const actionUpper = String(action || 'LIST_AGENTS').trim().toUpperCase();
  if (actionUpper === 'ASK_AGENT') {
    const targetDesc = agentName || targetRole || agentId || 'الوكيل';
    await writePartnerAuditLog(prisma, {
      companyId: clientCompany.id,
      userId: askingUserId,
      action: 'PARTNER_AGENT_QUERY',
      description: `استفسرت وكالة "${agency.name}" من وكيل الشركة (${targetDesc})`,
      partnershipId: matched.id,
      agencyCompanyId: agency.id,
      agencyName: agency.name,
      metadata: {
        targetRole: targetRole || null,
        agentId: agentId || null,
        agentName: agentName || null,
        summary: summary ? String(summary).trim().slice(0, 200) : null,
      },
    });
  }

  return {
    authorized: true,
    partnershipId: matched.id,
    agencyCompanyId: agency.id,
    agencyName: agency.name,
    clientCompanyId: clientCompany.id,
    clientName: clientCompany.name || matched.clientName || null,
    clientId: matched.clientId || null,
    approvedModules,
  };
}

function buildPartnerWebsiteUrl(company) {
  if (!company) return '';
  if (company.website && String(company.website).trim()) return String(company.website).trim();
  if (company.customDomain && String(company.customDomain).trim()) {
    const dom = String(company.customDomain).trim().replace(/^https?:\/\//i, '');
    return `https://${dom}`;
  }
  if (company.slug && String(company.slug).trim()) {
    return `${getFrontendBaseUrl()}/store/${String(company.slug).trim()}`;
  }
  return '';
}

async function fetchPartnerMetaAssets(prisma, clientCompanyId) {
  if (!prisma || !clientCompanyId) return null;

  const [company, adAccounts, pages, storefront, catalog] = await Promise.all([
    prisma.company?.findUnique
      ? prisma.company.findUnique({
          where: { id: clientCompanyId },
          select: {
            id: true,
            name: true,
            slug: true,
            customDomain: true,
            website: true,
            currency: true,
            facebookAdsAccessToken: true,
            facebookUserAccessToken: true,
          },
        }).catch(() => null)
      : null,
    prisma.facebookAdAccount?.findMany
      ? prisma.facebookAdAccount.findMany({
          where: { companyId: clientCompanyId, isActive: true },
          select: { accountId: true, name: true, currency: true, accessToken: true },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }).catch(() => [])
      : [],
    prisma.facebookPage?.findMany
      ? prisma.facebookPage.findMany({
          where: { companyId: clientCompanyId, status: 'connected' },
          select: { pageId: true, pageName: true, instagramAccountId: true, instagramAccountName: true },
          orderBy: { connectedAt: 'desc' },
          take: 10,
        }).catch(() => [])
      : [],
    prisma.storefrontSettings?.findFirst
      ? prisma.storefrontSettings.findFirst({
          where: { companyId: clientCompanyId },
          select: {
            facebookPixelId: true,
            facebookPixelConfigs: {
              where: { isActive: true },
              select: { pixelId: true, pixelName: true, isPrimary: true },
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
              take: 5,
            },
          },
        }).catch(() => null)
      : null,
    prisma.facebookProductCatalog?.findFirst
      ? prisma.facebookProductCatalog.findFirst({
          where: { companyId: clientCompanyId, isActive: true },
          select: { facebookCatalogId: true, name: true },
          orderBy: { updatedAt: 'desc' },
        }).catch(() => null)
      : null,
  ]);

  const cleanAccounts = (Array.isArray(adAccounts) ? adAccounts : []).map((a) => ({
    accountId: agencyMetaSync.normalizeAdAccountId(a.accountId),
    name: a.name || a.accountId,
    currency: a.currency || company?.currency || 'EGP',
    hasAccountToken: Boolean(a.accessToken),
    accessToken: a.accessToken || null,
  }));

  const primaryPage = Array.isArray(pages) && pages[0] ? pages[0] : null;
  const pixelConfigs = Array.isArray(storefront?.facebookPixelConfigs) ? storefront.facebookPixelConfigs : [];
  const primaryPixel = pixelConfigs[0]?.pixelId || storefront?.facebookPixelId || '';

  const fallbackToken = agencyMetaSync.pickCompanyAdsToken(company);
  const resolvedToken =
    process.env.DATABASE_URL || process.env.POSTGRES_URL
      ? await resolveSystemUserDirectToken(clientCompanyId, null, {
          dedicatedToken: company?.facebookAdsAccessToken || null,
          weakFallbackToken: company?.facebookUserAccessToken || null,
          requiredScopes: ['ads_read', 'ads_management'],
        }).catch(() => fallbackToken)
      : fallbackToken;
  const finalToken = resolvedToken || cleanAccounts.find((a) => a.accessToken)?.accessToken || null;

  return {
    clientCompanyId,
    companyName: company?.name || null,
    websiteUrl: buildPartnerWebsiteUrl(company),
    currency: company?.currency || 'EGP',
    primaryAdAccountId: cleanAccounts[0]?.accountId || '',
    adAccounts: cleanAccounts.map(({ accessToken: _t, ...rest }) => rest),
    pageId: primaryPage?.pageId || '',
    pageName: primaryPage?.pageName || '',
    instagramAccountId: primaryPage?.instagramAccountId || '',
    pixelId: primaryPixel ? String(primaryPixel).trim() : '',
    catalogId: catalog?.facebookCatalogId ? String(catalog.facebookCatalogId).trim() : '',
    metaToken: finalToken,
    hasToken: Boolean(finalToken),
  };
}

function applyPartnershipAndAssetsToClient(client, {
  clientCompanyId,
  partnershipId,
  approvedModules,
  partnerAssets = null,
  explicitAdAccountId = null,
  nowIso = new Date().toISOString(),
}) {
  const existingProfile = client?.adProfile && typeof client.adProfile === 'object' ? client.adProfile : {};
  const existingPlatforms = existingProfile.platforms && typeof existingProfile.platforms === 'object'
    ? existingProfile.platforms
    : {};
  const existingMeta = existingPlatforms.meta && typeof existingPlatforms.meta === 'object'
    ? existingPlatforms.meta
    : {};
  const existingBrand = existingProfile.brand && typeof existingProfile.brand === 'object'
    ? existingProfile.brand
    : {};

  const chosenAdAcc = explicitAdAccountId
    ? agencyMetaSync.normalizeAdAccountId(explicitAdAccountId)
    : (client?.adAccountId ? agencyMetaSync.normalizeAdAccountId(client.adAccountId) : '') ||
      (existingMeta.adAccountId ? agencyMetaSync.normalizeAdAccountId(existingMeta.adAccountId) : '') ||
      (partnerAssets?.primaryAdAccountId || '');

  const nextMeta = {
    ...existingMeta,
    ...(chosenAdAcc ? { adAccountId: chosenAdAcc } : {}),
    ...(!existingMeta.pageId && partnerAssets?.pageId ? { pageId: partnerAssets.pageId } : {}),
    ...(!existingMeta.instagramAccountId && partnerAssets?.instagramAccountId
      ? { instagramAccountId: partnerAssets.instagramAccountId }
      : {}),
    ...(!existingMeta.pixelId && partnerAssets?.pixelId ? { pixelId: partnerAssets.pixelId } : {}),
    ...(!existingMeta.catalogId && partnerAssets?.catalogId ? { catalogId: partnerAssets.catalogId } : {}),
  };

  const nextBrand = {
    ...existingBrand,
    ...(!existingBrand.websiteUrl && partnerAssets?.websiteUrl ? { websiteUrl: partnerAssets.websiteUrl } : {}),
  };

  const hasMetaPatch = Object.keys(nextMeta).length > 0 || Object.keys(nextBrand).length > 0;
  return {
    ...client,
    linkedCompanyId: clientCompanyId,
    partnershipId,
    partnershipStatus: 'ACTIVE',
    partnershipModules: approvedModules,
    isOffPlatform: false,
    ...(chosenAdAcc ? { adAccountId: chosenAdAcc } : {}),
    ...(hasMetaPatch
      ? {
          adProfile: {
            ...existingProfile,
            brand: nextBrand,
            platforms: {
              ...existingPlatforms,
              meta: nextMeta,
            },
          },
        }
      : {}),
    updatedAt: nowIso,
  };
}

/** Whether the client company knows this partnership at all, in any state. */
function hasPartnershipOnRecord(clientSettings, { partnershipId, agencyCompanyId }) {
  const requests = Array.isArray(clientSettings?.agencyPartnershipRequests) ? clientSettings.agencyPartnershipRequests : [];
  return [...requests, clientSettings?.managedByAgency && { ...clientSettings.managedByAgency, id: clientSettings.managedByAgency.partnershipId }]
    .some((r) => r && r.id === partnershipId && (!r.agencyCompanyId || r.agencyCompanyId === agencyCompanyId));
}

/**
 * What the client itself approved for this agency, or null. The agency's list is only its own copy:
 * an agency can write anything there, so it proves nothing about the client.
 */
function clientApprovedPartnership(clientSettings, { partnershipId, agencyCompanyId }) {
  const requests = Array.isArray(clientSettings?.agencyPartnershipRequests) ? clientSettings.agencyPartnershipRequests : [];
  const request = requests.find((r) => r && r.id === partnershipId && r.agencyCompanyId === agencyCompanyId);
  if (request && request.status !== 'ACTIVE') return null;
  const managed = clientSettings?.managedByAgency;
  const isManagedByIt =
    managed?.status === 'ACTIVE' && managed.partnershipId === partnershipId && managed.agencyCompanyId === agencyCompanyId;
  return (isManagedByIt ? managed : null) || request || null;
}

function pickBestActivePartnership(partnerships = [], { targetCompanyId = null, partnershipId = null, clientName = null, managedPartnershipId = null } = {}) {
  const active = (Array.isArray(partnerships) ? partnerships : []).filter(
    (p) => p && p.status === 'ACTIVE' && p.clientCompanyId,
  );
  if (partnershipId) {
    const exact = active.find((p) => p.id === String(partnershipId).trim());
    if (exact) return exact;
  }
  const byCompany = targetCompanyId
    ? active.filter((p) => p.clientCompanyId === targetCompanyId)
    : [];
  if (byCompany.length > 0) {
    if (managedPartnershipId) {
      const m = byCompany.find((p) => p.id === managedPartnershipId);
      if (m) return m;
    }
    return [...byCompany].sort((a, b) =>
      String(b.approvedAt || b.updatedAt || b.createdAt || '').localeCompare(
        String(a.approvedAt || a.updatedAt || a.createdAt || ''),
      ),
    )[0];
  }
  if (clientName) {
    const folded = foldPartnerLookupName(clientName);
    const byName = active.filter((p) => p.clientName && foldPartnerLookupName(p.clientName) === folded);
    if (byName.length > 0) {
      return [...byName].sort((a, b) =>
        String(b.approvedAt || b.updatedAt || b.createdAt || '').localeCompare(
          String(a.approvedAt || a.updatedAt || a.createdAt || ''),
        ),
      )[0];
    }
  }
  return null;
}

/**
 * Resolves whether an agency has active partnership (or admin UserCompany) access
 * to a linked client company's module (`ads`, `orders_inventory`, `inbox`, `hr`).
 */
async function resolvePartnerClientAccess(prisma, {
  agencyCompanyId,
  client = null,
  clientCompanyId = null,
  partnershipId = null,
  requiredModule = 'ads',
  minLevel = 'REPORT_ONLY',
}) {
  const targetCompanyId = clientCompanyId || client?.linkedCompanyId || null;
  if (!agencyCompanyId || !targetCompanyId) {
    return { allowed: false, via: null, reason: 'CLIENT_NOT_LINKED' };
  }

  const [agencyCompany, targetCompany] = await Promise.all([
    prisma.company.findUnique({ where: { id: agencyCompanyId }, select: { id: true, name: true, settings: true } }),
    prisma.company.findUnique({ where: { id: targetCompanyId }, select: { id: true, name: true, isActive: true, settings: true } }),
  ]);

  if (!targetCompany || targetCompany.isActive === false) {
    return { allowed: false, via: null, reason: 'CLIENT_COMPANY_NOT_FOUND' };
  }

  const { agencyData } = parseAgencyData(agencyCompany?.settings);
  const targetSettings = parseCompanySettings(targetCompany.settings);
  const managed = targetSettings.managedByAgency;

  const activeManagedForAgency =
    managed &&
    managed.status === 'ACTIVE' &&
    (!managed.agencyCompanyId || managed.agencyCompanyId === agencyCompanyId)
      ? managed
      : null;

  const matchedPartnership = pickBestActivePartnership(agencyData.partnerships, {
    targetCompanyId,
    partnershipId: partnershipId || activeManagedForAgency?.partnershipId || client?.partnershipId || null,
    managedPartnershipId: activeManagedForAgency?.partnershipId || null,
  });

  if (matchedPartnership) {
    if (
      managed &&
      managed.agencyCompanyId === agencyCompanyId &&
      managed.status !== 'ACTIVE' &&
      managed.partnershipId === matchedPartnership.id
    ) {
      return { allowed: false, via: 'PARTNERSHIP', reason: 'AGENCY_PARTNERSHIP_REVOKED' };
    }
  }

  const approval = matchedPartnership
    ? clientApprovedPartnership(targetSettings, { partnershipId: matchedPartnership.id, agencyCompanyId })
    : null;
  if (approval) {
    const effectiveModules = normalizeModules(approval.approvedModules || {});
    const level = effectiveModules[requiredModule] || 'NONE';
    if (meetsModuleLevel(level, minLevel)) {
      return {
        allowed: true,
        via: 'PARTNERSHIP',
        partnershipId: matchedPartnership.id,
        clientCompanyId: targetCompany.id,
        clientName: targetCompany.name,
        agencyName: agencyCompany?.name || null,
        approvedModules: effectiveModules,
        level,
      };
    }
    return {
      allowed: false,
      via: 'PARTNERSHIP',
      partnershipId: matchedPartnership.id,
      clientCompanyId: targetCompany.id,
      approvedModules: effectiveModules,
      level,
      reason: 'PARTNERSHIP_MODULE_DENIED',
    };
  }

  if (activeManagedForAgency) {
    const effectiveModules = normalizeModules(activeManagedForAgency.approvedModules || {});
    const level = effectiveModules[requiredModule] || 'NONE';
    if (meetsModuleLevel(level, minLevel)) {
      return {
        allowed: true,
        via: 'PARTNERSHIP',
        partnershipId: activeManagedForAgency.partnershipId || null,
        clientCompanyId: targetCompany.id,
        clientName: targetCompany.name,
        agencyName: agencyCompany?.name || null,
        approvedModules: effectiveModules,
        level,
      };
    }
    return {
      allowed: false,
      via: 'PARTNERSHIP',
      partnershipId: activeManagedForAgency.partnershipId || null,
      clientCompanyId: targetCompany.id,
      approvedModules: effectiveModules,
      level,
      reason: 'PARTNERSHIP_MODULE_DENIED',
    };
  }

  // Fallback for direct multi-company UserCompany owner/admin link (no partnership record)
  if (prisma.user?.findMany && prisma.userCompany?.findFirst) {
    const agencyAdmins = await prisma.user.findMany({
      where: { companyId: agencyCompanyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] } },
      select: { id: true },
      take: 20,
    }).catch(() => []);
    const adminIds = agencyAdmins.map((u) => u.id);
    if (adminIds.length > 0) {
      const shared = await prisma.userCompany.findFirst({
        where: { userId: { in: adminIds }, companyId: targetCompanyId, isActive: true },
        select: { role: true },
      }).catch(() => null);
      if (shared && isManagerRole(shared.role)) {
        return {
          allowed: true,
          via: 'USER_COMPANY',
          partnershipId: null,
          clientCompanyId: targetCompany.id,
          clientName: targetCompany.name,
          agencyName: agencyCompany?.name || null,
          approvedModules: { ads: 'MANAGE_SPEND', orders_inventory: 'MANAGE_SPEND', inbox: 'MANAGE_SPEND', hr: 'MANAGE_SPEND' },
          level: 'MANAGE_SPEND',
        };
      }
    }
  }

  return { allowed: false, via: null, reason: 'PARTNERSHIP_NOT_FOUND' };
}

async function linkClientToPartnership({
  agencyCompanyId,
  clientId,
  partnershipId = null,
  adAccountId = null,
  actorUserId = null,
  actorRole = null,
  prisma = getSharedPrismaClient(),
}) {
  if (!agencyCompanyId || !clientId) {
    throw buildStatusError('معرف الوكالة ومعرف العميل مطلوبان', 400);
  }
  const isAiService = String(actorRole || '').toUpperCase() === 'AI_SERVICE';
  if (!isAiService || (actorUserId && actorUserId !== 'ai-service')) {
    await assertUserCanActOnCompany(
      prisma,
      actorUserId,
      isAiService ? 'USER' : actorRole,
      agencyCompanyId,
      false,
      'ليس لديك صلاحية ربط العميل بالشراكة',
    );
  }

  const agencyPre = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, name: true, settings: true },
  });
  if (!agencyPre) throw buildStatusError('شركة الوكالة غير موجودة', 404);
  const preData = parseAgencyData(agencyPre.settings).agencyData;

  const clientRef = String(clientId).trim();
  const foldedRef = foldPartnerLookupName(clientRef);
  const preClient =
    preData.clients.find((c) => c.id === clientRef) ||
    preData.clients.find((c) => foldPartnerLookupName(c.name) === foldedRef);
  if (!preClient) {
    throw buildStatusError('العميل غير مسجل ضمن وكالتك', 404);
  }

  const explicitPid = partnershipId ? String(partnershipId).trim() : null;
  const targetPart = explicitPid
    ? preData.partnerships.find((p) => p && p.id === explicitPid && p.status === 'ACTIVE' && p.clientCompanyId) || null
    : pickBestActivePartnership(preData.partnerships, {
        targetCompanyId: preClient.linkedCompanyId || null,
        clientName: preClient.name,
      });
  if (!targetPart) {
    throw buildStatusError(
      partnershipId
        ? `الشراكة (${partnershipId}) غير موجودة أو ليست نشطة حالياً`
        : `لا توجد شراكة نشطة مطابقة للعميل "${preClient.name}"`,
      404,
      'PARTNERSHIP_NOT_ACTIVE',
    );
  }

  const clientCompany = await prisma.company.findUnique({
    where: { id: targetPart.clientCompanyId },
    select: { id: true, name: true, isActive: true, settings: true },
  });
  if (!clientCompany || clientCompany.isActive === false) {
    throw buildStatusError('شركة العميل غير موجودة أو غير مفعّلة', 404);
  }
  const clientSettings = parseCompanySettings(clientCompany.settings);
  const managed = clientSettings.managedByAgency;
  const clientReqEntry = (Array.isArray(clientSettings.agencyPartnershipRequests)
    ? clientSettings.agencyPartnershipRequests
    : []
  ).find((r) => r && r.id === targetPart.id && r.agencyCompanyId === agencyCompanyId);

  if (
    (clientReqEntry && clientReqEntry.status !== 'ACTIVE') ||
    (managed &&
      managed.agencyCompanyId === agencyCompanyId &&
      managed.partnershipId === targetPart.id &&
      managed.status !== 'ACTIVE')
  ) {
    throw buildStatusError('هذه الشراكة تم سحبها من طرف العميل', 403, 'AGENCY_PARTNERSHIP_REVOKED');
  }

  const approval = clientApprovedPartnership(clientSettings, { partnershipId: targetPart.id, agencyCompanyId });
  if (!approval) {
    throw buildStatusError('هذه الشراكة غير معتمدة من شركة العميل', 403, 'AGENCY_PARTNERSHIP_REVOKED');
  }
  const approvedModules = normalizeModules(approval.approvedModules || {});

  const partnerAssets =
    approvedModules.ads && approvedModules.ads !== 'NONE'
      ? await fetchPartnerMetaAssets(prisma, targetPart.clientCompanyId).catch(() => null)
      : null;

  const nowIso = new Date().toISOString();
  let updatedClient = null;
  let updatedPartnership = null;
  let syncedClientManagedBadge = false;

  // If the client company itself has this partnership ACTIVE in its own approved requests
  // (e.g. client approved two partnerships and managedByAgency points to the other one),
  // switch client.managedByAgency strictly using the client's own approvedModules.
  if (
    clientReqEntry &&
    clientReqEntry.status === 'ACTIVE' &&
    hasAnyActiveModule(clientReqEntry.approvedModules) &&
    managed?.partnershipId !== targetPart.id
  ) {
    await agencyFinanceBridge.withAgencyLock(prisma, targetPart.clientCompanyId, async (tx) => {
      const freshClient = await tx.company.findUnique({
        where: { id: targetPart.clientCompanyId },
        select: { settings: true },
      });
      const freshClientSettings = parseCompanySettings(freshClient?.settings);
      const freshReq = (freshClientSettings.agencyPartnershipRequests || []).find(
        (r) => r && r.id === targetPart.id && r.agencyCompanyId === agencyCompanyId && r.status === 'ACTIVE',
      );
      if (!freshReq || !hasAnyActiveModule(freshReq.approvedModules)) return;

      const clientApprovedMods = normalizeModules(freshReq.approvedModules);
      freshClientSettings.managedByAgency = {
        partnershipId: targetPart.id,
        agencyCompanyId: agencyPre.id,
        agencyName: agencyPre.name,
        status: 'ACTIVE',
        approvedModules: clientApprovedMods,
        approvedAt: freshReq.approvedAt || targetPart.approvedAt || nowIso,
        approvedByUserId: freshReq.approvedByUserId || targetPart.approvedByUserId || null,
        updatedAt: nowIso,
      };
      await tx.company.update({
        where: { id: targetPart.clientCompanyId },
        data: { settings: serializeCompanySettings(freshClientSettings) },
      });
      syncedClientManagedBadge = true;
    });

    if (syncedClientManagedBadge) {
      const targetRoleId = clientReqEntry.scopedRoleId || null;
      if (targetRoleId) {
        await prisma.role
          ?.update({ where: { id: targetRoleId }, data: { isActive: true } })
          .catch(() => null);
        const opIds = (targetPart.provisionedUserIds || []).filter(
          (id) => !(targetPart.preservedExistingUserIds || []).includes(id),
        );
        if (opIds.length > 0) {
          await prisma.userCompany
            ?.updateMany({
              where: { companyId: targetPart.clientCompanyId, userId: { in: opIds } },
              data: { role: 'AGENT', roleId: targetRoleId, isActive: true },
            })
            .catch(() => null);
        }
      }
      permissionService.clearUserPermissionCache(null, targetPart.clientCompanyId);
      invalidateManagedBadgeCache(targetPart.clientCompanyId);
      await writePartnerAuditLog(prisma, {
        companyId: targetPart.clientCompanyId,
        userId: actorUserId && actorUserId !== 'ai-service' ? actorUserId : null,
        action: 'PARTNERSHIP_SWITCHED',
        description: `تبديل الشراكة النشطة لوكالة "${agencyPre.name}" إلى الشراكة المعتمدة (${targetPart.id})`,
        partnershipId: targetPart.id,
        agencyCompanyId: agencyPre.id,
        agencyName: agencyPre.name,
        metadata: { previousPartnershipId: managed?.partnershipId || null, approvedModules },
      });
    }
  }

  await agencyFinanceBridge.withAgencyLock(prisma, agencyCompanyId, async (tx) => {
    const fresh = await tx.company.findUnique({
      where: { id: agencyCompanyId },
      select: { settings: true },
    });
    const { fullSettings, agencyData } = parseAgencyData(fresh?.settings);
    const clients = [...agencyData.clients];
    const idx = clients.findIndex((c) => c.id === preClient.id);
    if (idx === -1) throw buildStatusError('العميل غير مسجل ضمن وكالتك', 404);

    updatedClient = applyPartnershipAndAssetsToClient(clients[idx], {
      clientCompanyId: targetPart.clientCompanyId,
      partnershipId: targetPart.id,
      approvedModules,
      partnerAssets,
      explicitAdAccountId: adAccountId,
      nowIso,
    });
    clients[idx] = updatedClient;

    const partnerships = agencyData.partnerships.map((p) => {
      if (p.id !== targetPart.id) return p;
      updatedPartnership = {
        ...p,
        clientId: updatedClient.id,
        approvedModules,
        updatedAt: nowIso,
      };
      return updatedPartnership;
    });

    fullSettings.agencyData = { ...agencyData, clients, partnerships };
    await tx.company.update({
      where: { id: agencyCompanyId },
      data: { settings: serializeCompanySettings(fullSettings) },
    });
  });

  await logAgencyActivity({
    prisma,
    companyId: agencyCompanyId,
    userId: actorUserId && actorUserId !== 'ai-service' ? actorUserId : null,
    action: 'CLIENT_PARTNERSHIP_LINKED',
    clientId: updatedClient.id,
    clientName: updatedClient.name,
    description: `ربط العميل "${updatedClient.name}" بالشراكة النشطة (${targetPart.id})`,
    metadata: {
      partnershipId: targetPart.id,
      clientCompanyId: targetPart.clientCompanyId,
      adAccountId: updatedClient.adAccountId || null,
      approvedModules,
    },
  });

  return {
    client: updatedClient,
    partnership: updatedPartnership || targetPart,
    syncedClientManagedBadge,
    partnerMetaAssets: partnerAssets
      ? {
          adAccounts: partnerAssets.adAccounts,
          primaryAdAccountId: partnerAssets.primaryAdAccountId,
          pageId: partnerAssets.pageId,
          pixelId: partnerAssets.pixelId,
          catalogId: partnerAssets.catalogId,
          hasToken: partnerAssets.hasToken,
        }
      : null,
  };
}

function resolveOrdersDateWindow({ month = null, from = null, to = null } = {}) {
  const isoRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (from || to) {
    const startIso = from && isoRegex.test(String(from).trim()) ? String(from).trim() : null;
    const endIso = to && isoRegex.test(String(to).trim()) ? String(to).trim() : startIso;
    if (!startIso || !endIso || startIso > endIso) {
      throw buildStatusError('صيغة التاريخ غير صحيحة — استخدم YYYY-MM-DD', 400);
    }
    return {
      label: startIso === endIso ? startIso : `${startIso} .. ${endIso}`,
      from: startIso,
      to: endIso,
      startDate: new Date(`${startIso}T00:00:00.000Z`),
      endDate: new Date(`${endIso}T23:59:59.999Z`),
    };
  }
  const cleanMonth =
    month && /^\d{4}-\d{2}$/.test(String(month).trim())
      ? String(month).trim()
      : new Date().toISOString().slice(0, 7);
  const year = Number(cleanMonth.slice(0, 4));
  const mon = Number(cleanMonth.slice(5, 7));
  const startDate = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, mon, 0, 23, 59, 59, 999));
  return {
    label: cleanMonth,
    month: cleanMonth,
    from: startDate.toISOString().slice(0, 10),
    to: endDate.toISOString().slice(0, 10),
    startDate,
    endDate,
  };
}

async function getPartnerClientOrdersSummary({
  agencyCompanyId,
  clientId,
  month = null,
  from = null,
  to = null,
  actorUserId = null,
  prisma = getSharedPrismaClient(),
}) {
  if (!agencyCompanyId || !clientId) {
    throw buildStatusError('معرف الوكالة ومعرف العميل مطلوبان', 400);
  }
  const agency = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, name: true, settings: true },
  });
  if (!agency) throw buildStatusError('شركة الوكالة غير موجودة', 404);
  const { agencyData } = parseAgencyData(agency.settings);

  const ref = String(clientId).trim();
  const folded = foldPartnerLookupName(ref);
  const client =
    agencyData.clients.find((c) => c.id === ref || c.linkedCompanyId === ref) ||
    agencyData.clients.find((c) => foldPartnerLookupName(c.name) === folded);
  if (!client) {
    throw buildStatusError('العميل غير مسجل ضمن وكالتك', 404);
  }
  if (!client.linkedCompanyId) {
    throw buildStatusError(
      `العميل "${client.name}" غير مربوط بشركة على المنصة بعد (استخدم ربط العميل بالشراكة أولاً)`,
      400,
      'CLIENT_NOT_LINKED',
    );
  }

  const access = await resolvePartnerClientAccess(prisma, {
    agencyCompanyId,
    client,
    requiredModule: 'orders_inventory',
    minLevel: 'REPORT_ONLY',
  });
  if (!access.allowed) {
    throw buildStatusError(
      `صلاحية قراءة أوردرات "${client.name}" غير مفعّلة في الشراكة الحالية (${access.reason || 'DENIED'})`,
      403,
      access.reason || 'PARTNERSHIP_ORDERS_DENIED',
    );
  }

  const window = resolveOrdersDateWindow({ month, from, to });
  const targetCompanyId = access.clientCompanyId;
  const dateFilter = { gte: window.startDate, lte: window.endDate };

  const statusConfigs = prisma.orderStatusConfig?.findMany
    ? await prisma.orderStatusConfig.findMany({
        where: { companyId: targetCompanyId, isActive: true },
        select: { code: true, mapsToSystem: true },
      }).catch(() => [])
    : [];
  const customMap = new Map();
  for (const cfg of statusConfigs || []) {
    if (cfg?.code && cfg?.mapsToSystem) {
      customMap.set(String(cfg.code).trim().toUpperCase(), String(cfg.mapsToSystem).trim().toUpperCase());
    }
  }

  let orderGroups = [];
  if (prisma.order?.groupBy) {
    orderGroups = await prisma.order.groupBy({
      by: ['status', 'customStatusCode'],
      where: { companyId: targetCompanyId, createdAt: dateFilter },
      _count: { _all: true },
      _sum: { total: true },
    }).catch(() => []);
  } else if (prisma.order?.findMany) {
    const rows = await prisma.order.findMany({
      where: { companyId: targetCompanyId, createdAt: dateFilter },
      select: { status: true, customStatusCode: true, total: true },
    }).catch(() => []);
    for (const r of rows || []) {
      orderGroups.push({
        status: r.status,
        customStatusCode: r.customStatusCode || null,
        _count: { _all: 1 },
        _sum: { total: Number(r.total) || 0 },
      });
    }
  }

  let guestGroups = [];
  if (prisma.guestOrder?.groupBy) {
    guestGroups = await prisma.guestOrder.groupBy({
      by: ['status'],
      where: { companyId: targetCompanyId, createdAt: dateFilter },
      _count: { _all: true },
      _sum: { finalTotal: true },
    }).catch(() => []);
  } else if (prisma.guestOrder?.findMany) {
    const rows = await prisma.guestOrder.findMany({
      where: { companyId: targetCompanyId, createdAt: dateFilter },
      select: { status: true, finalTotal: true, total: true },
    }).catch(() => []);
    for (const r of rows || []) {
      guestGroups.push({
        status: r.status,
        _count: { _all: 1 },
        _sum: { finalTotal: Number(r.finalTotal ?? r.total) || 0 },
      });
    }
  }

  const byStatus = {};
  const revenueByStatus = {};
  let totalOrders = 0;
  let totalRevenue = 0;

  const accumulate = (rawStatus, customCode, count, revenue) => {
    const customUpper = customCode ? String(customCode).trim().toUpperCase() : '';
    const mapped = (customUpper && customMap.get(customUpper)) || String(rawStatus || 'UNKNOWN').trim().toUpperCase();
    if (mapped === 'TRASH' || mapped === 'DRAFT') return;
    const cnt = Number(count) || 0;
    const rev = Number(revenue) || 0;
    byStatus[mapped] = (byStatus[mapped] || 0) + cnt;
    revenueByStatus[mapped] = Math.round(((revenueByStatus[mapped] || 0) + rev) * 100) / 100;
    totalOrders += cnt;
    totalRevenue = Math.round((totalRevenue + rev) * 100) / 100;
  };

  for (const g of orderGroups || []) {
    accumulate(g.status, g.customStatusCode, g._count?._all ?? 0, g._sum?.total ?? 0);
  }
  for (const g of guestGroups || []) {
    accumulate(g.status, null, g._count?._all ?? 0, g._sum?.finalTotal ?? g._sum?.total ?? 0);
  }

  const deliveredOrders = byStatus.DELIVERED || 0;
  const deliveredRevenue = revenueByStatus.DELIVERED || 0;
  const feePerOrder = Number(client.feePerOrder) || 0;
  const baseRetainer = Number(client.baseRetainer ?? client.monthlyRetainer) || 0;
  const pricingModel = String(client.pricingModel || 'RETAINER').toUpperCase();

  const feePreview = {
    pricingModel,
    feePerOrder,
    baseRetainer,
    deliveredOrdersFee: Math.round(deliveredOrders * feePerOrder * 100) / 100,
    totalOrdersFee: Math.round(totalOrders * feePerOrder * 100) / 100,
    estimatedDeliveredTotalFee:
      pricingModel === 'HYBRID' && String(client.hybridType || '').toUpperCase() === 'FIXED_ORDER'
        ? Math.round((baseRetainer + deliveredOrders * feePerOrder) * 100) / 100
        : pricingModel === 'FIXED_ORDER'
          ? Math.round(deliveredOrders * feePerOrder * 100) / 100
          : null,
  };

  if (access.via === 'PARTNERSHIP' && access.partnershipId) {
    await writePartnerAuditLog(prisma, {
      companyId: targetCompanyId,
      userId: actorUserId && actorUserId !== 'ai-service' ? actorUserId : null,
      action: 'PARTNER_MODULE_VIEW',
      description: `قراءة ملخص أوردرات "${client.name}" من الوكالة (${window.label})`,
      partnershipId: access.partnershipId,
      agencyCompanyId,
      agencyName: agency.name,
      metadata: { module: 'orders_inventory', period: window.label, totalOrders, deliveredOrders },
    });
  }

  return {
    clientId: client.id,
    clientName: client.name,
    clientCompanyId: targetCompanyId,
    partnershipId: access.partnershipId,
    ordersLevel: access.level,
    period: {
      label: window.label,
      from: window.from,
      to: window.to,
    },
    totalOrders,
    deliveredOrders,
    totalRevenue,
    deliveredRevenue,
    byStatus,
    revenueByStatus,
    feePreview,
  };
}

module.exports = {
  MODULE_DEFS,
  MODULE_PERMISSIONS,
  VALID_LEVELS,
  LEVEL_LABELS_AR,
  normalizeModules,
  buildPermissionKeysForModules,
  buildInviteToken,
  parseAgencyCompanyIdFromToken,
  createPartnershipRequest,
  listAgencyPartnerships,
  getInviteByToken,
  listClientIncomingPartnerships,
  approvePartnership,
  updatePartnershipPermissions,
  revokePartnership,
  getPartnershipAuditLog,
  authorizePartnerAgentAccess,
  resolvePartnerClientAccess,
  fetchPartnerMetaAssets,
  linkClientToPartnership,
  getPartnerClientOrdersSummary,
  enforceAndAuditPartnerRequest,
  invalidateManagedBadgeCache,
};
