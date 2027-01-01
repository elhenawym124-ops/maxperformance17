'use strict';

/**
 * سجل نشاط الوكالة — مصدر واحد للكتابة والقراءة.
 *
 * التخزين: جدول activity_logs (category = 'AGENCY') بنفس عقد باقي المنصة:
 * action / targetType / targetId / targetName / metadata / createdAt.
 *
 * ملاحظة مهمة: بيانات الوكالة نفسها محفوظة كـ JSON في companies.settings.agencyData
 * ومفيش لها تاريخ حركات. فبنجمع اللي بيتكتب فعليًا من الآن مع أحداث مستخرجة
 * قراءة-وقت (read-time) من الطوابع الزمنية الموجودة جوه الـ JSON (تاريخ إضافة
 * العميل، الأرقام اليومية، الدفعات، البنود، الموافقات) عشان السجل يبقى فيه تاريخ
 * من أول لحظة بدل ما يفتح فاضي.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');

const CATEGORY = 'AGENCY';
const TARGET_TYPE = 'AGENCY_CLIENT';
const MAX_PERSISTED = 2000;
const MAX_LEGACY = 1500;
const MAX_DAILY_LOGS_PER_CLIENT = 45;

/** كتالوج الحركات: المفتاح بيتخزن في activity_logs.action — الليبل واللون للعرض. */
const ACTIONS = {
  CLIENT_CREATED: { label: 'إضافة عميل', tone: 'create' },
  CLIENT_UPDATED: { label: 'تحديث بيانات عميل', tone: 'update' },
  CLIENT_DELETED: { label: 'حذف عميل', tone: 'delete' },
  CLIENT_ARCHIVED: { label: 'أرشفة عميل', tone: 'delete' },
  PERFORMANCE_ARCHIVED: { label: 'أرشفة أرقام أداء', tone: 'delete' },
  EXTRA_SERVICE_ARCHIVED: { label: 'أرشفة بند إضافي', tone: 'money' },
  APPROVAL_ARCHIVED: { label: 'أرشفة موافقة', tone: 'delete' },
  PROPOSAL_ARCHIVED: { label: 'أرشفة عرض نمو', tone: 'delete' },
  CATALOG_SERVICE_ARCHIVED: { label: 'أرشفة خدمة من الكتالوج', tone: 'delete' },
  ARCHIVE_RESTORED: { label: 'استرجاع من الأرشيف', tone: 'update' },
  ARCHIVE_PURGED: { label: 'حذف نهائي من الأرشيف', tone: 'delete' },
  PERFORMANCE_LOGGED: { label: 'تسجيل أرقام أداء', tone: 'data' },
  PERFORMANCE_DELETED: { label: 'حذف أرقام أداء', tone: 'delete' },
  META_SYNCED: { label: 'مزامنة صرف Meta', tone: 'sync' },
  CSV_IMPORTED: { label: 'استيراد أرقام Meta CSV', tone: 'sync' },
  INVOICE_PAID: { label: 'تحصيل فاتورة', tone: 'money' },
  INVOICE_UNPAID: { label: 'إلغاء تحصيل فاتورة', tone: 'money' },
  PAYMENT_ADDED: { label: 'تسجيل دفعة', tone: 'money' },
  PAYMENT_DELETED: { label: 'حذف دفعة', tone: 'money' },
  COLLECTION_CONFIRMED: { label: 'تأكيد تحصيل في الخزينة', tone: 'money' },
  COLLECTION_VOIDED: { label: 'إلغاء تحصيل من الخزينة', tone: 'money' },
  EXTRA_SERVICE_ADDED: { label: 'إضافة بند إضافي', tone: 'money' },
  EXTRA_SERVICE_DELETED: { label: 'حذف بند إضافي', tone: 'money' },
  SERVICES_UPDATED: { label: 'تحديث الخدمات المتعاقدة', tone: 'update' },
  CATALOG_SERVICE_CREATED: { label: 'إضافة خدمة للكتالوج', tone: 'create' },
  CATALOG_SERVICE_DELETED: { label: 'حذف خدمة من الكتالوج', tone: 'delete' },
  APPROVAL_CREATED: { label: 'إنشاء موافقة محتوى', tone: 'approval' },
  APPROVAL_UPDATED: { label: 'تحديث موافقة', tone: 'approval' },
  APPROVAL_DELETED: { label: 'حذف موافقة', tone: 'delete' },
  APPROVAL_RESPONDED: { label: 'رد العميل على موافقة', tone: 'approval' },
  PROPOSAL_CREATED: { label: 'إنشاء عرض نمو', tone: 'create' },
  PROPOSAL_UPDATED: { label: 'تحديث عرض نمو', tone: 'update' },
  PROPOSAL_DELETED: { label: 'حذف عرض نمو', tone: 'delete' },
  VISUAL_IDENTITY_UPDATED: { label: 'تحديث الهوية البصرية', tone: 'update' },
  FINANCE_POLICY_UPDATED: { label: 'تحديث سياسة الربط المالي', tone: 'update' },
  PARTNERSHIP_REQUEST_CREATED: { label: 'طلب شراكة وكالة', tone: 'create' },
  PARTNERSHIP_APPROVED: { label: 'تفعيل شراكة وكالة', tone: 'approval' },
  CLIENT_PARTNERSHIP_LINKED: { label: 'ربط عميل بشراكة نشطة', tone: 'update' },
  VAULT_CREDENTIAL_CREATED: { label: 'حفظ اعتماد في الخزنة', tone: 'create' },
  VAULT_CREDENTIAL_USED: { label: 'استخدام اعتماد من الخزنة', tone: 'sync' },
  VAULT_PASSWORD_REVEALED: { label: 'إظهار كلمة سر من الخزنة', tone: 'update' },
  VAULT_PASSWORD_REFUSED: { label: 'باسورد حساب غلط عند إظهار كلمة سر', tone: 'delete' },
  VAULT_CREDENTIAL_REVOKED: { label: 'إبطال اعتماد من الخزنة', tone: 'delete' },
  VAULT_CREDENTIAL_FAILED: { label: 'تنبيه فشل اعتماد بالخزنة', tone: 'delete' },
  VAULT_CREDENTIAL_EXPIRED: { label: 'انتهاء صلاحية اعتماد بالخزنة', tone: 'delete' },
  VAULT_REQUEST_CREATED: { label: 'طلب اعتماد آمن للخزنة', tone: 'approval' },
};

function actionMeta(action) {
  return ACTIONS[action] || { label: String(action || ''), tone: 'update' };
}

function safeParseJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function toIso(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function dayKey(iso) {
  return String(iso || '').slice(0, 10);
}

function fixMonthDay(monthOnly) {
  const m = String(monthOnly || '').trim();
  if (!/^\d{4}-\d{2}$/.test(m)) return null;
  return `${m}-01T12:00:00.000Z`;
}

function money(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US');
}

function formatUserName(user) {
  if (!user) return null;
  const full = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  return full || null;
}

function parseAgencyData(settingsRaw) {
  const settings = safeParseJson(settingsRaw);
  const agencyData = settings.agencyData || {};
  return {
    clients: Array.isArray(agencyData.clients) ? agencyData.clients : [],
    approvals: Array.isArray(agencyData.approvals) ? agencyData.approvals : [],
    services: Array.isArray(agencyData.services) ? agencyData.services : [],
  };
}

/**
 * كتابة حركة في سجل النشاط. Fire-and-forget: فشل السجل ما بيكسرش العملية الأصلية.
 */
async function logAgencyActivity({
  prisma = null,
  companyId,
  userId = null,
  userName = null,
  action,
  clientId = null,
  clientName = null,
  description = null,
  metadata = null,
  severity = 'LOW',
} = {}) {
  if (!companyId || !action) return null;
  const def = actionMeta(action);
  const meta = {
    ...(metadata && typeof metadata === 'object' ? metadata : {}),
    label: def.label,
    tone: def.tone,
    userName: userName || null,
    clientName: clientName || null,
  };

  try {
    const db = prisma || getSharedPrismaClient();
    const safeUserId = userId && userId !== 'ai-service' ? String(userId) : null;
    return await db.activityLog.create({
      data: {
        companyId,
        userId: safeUserId,
        category: CATEGORY,
        action,
        description: (description || def.label).slice(0, 500),
        targetType: TARGET_TYPE,
        targetId: clientId ? String(clientId) : null,
        targetName: clientName ? String(clientName).slice(0, 200) : null,
        metadata: JSON.stringify(meta),
        severity,
        isSuccess: true,
        isLocked: true,
      },
    });
  } catch (error) {
    console.error('[AGENCY_ACTIVITY] write failed:', error.message);
    return null;
  }
}

/** حركة مسجّلة في الداتابيز → شكل موحّد للفرونت. */
function rowToEvent(row, nameById) {
  const meta = safeParseJson(row.metadata);
  const def = actionMeta(row.action);
  const clientId = row.targetId || null;
  const knownName = row.targetName || (clientId ? nameById.get(clientId) : null);
  return {
    id: row.id,
    action: row.action,
    label: meta.label || def.label,
    tone: meta.tone || def.tone,
    description: row.description || def.label,
    clientId,
    clientName: knownName || (clientId ? 'عميل محذوف' : null),
    userName: meta.userName || formatUserName(row.user) || 'النظام',
    at: toIso(row.createdAt) || new Date(0).toISOString(),
    source: 'log',
    meta,
  };
}

/** أحداث مستخرجة من بيانات العميل الحالية (تاريخ تقريبي من الطوابع الموجودة). */
function legacyEvents(agencyData, nameById) {
  const out = [];
  const push = (at, action, clientId, clientName, description, meta) => {
    const iso = toIso(at);
    if (!iso) return;
    const def = actionMeta(action);
    out.push({
      id: `legacy:${action}:${clientId || ''}:${iso}`,
      action,
      label: def.label,
      tone: def.tone,
      description: description || def.label,
      clientId: clientId || null,
      clientName: clientName || (clientId ? nameById.get(clientId) || null : null),
      userName: 'النظام',
      at: iso,
      source: 'legacy',
      meta: meta || {},
    });
  };

  for (const client of agencyData.clients) {
    const id = client.id;
    const name = client.name || null;

    push(client.createdAt, 'CLIENT_CREATED', id, name, 'تمت إضافة العميل لكشف الوكالة');

    const created = toIso(client.createdAt);
    const updated = toIso(client.updatedAt);
    if (updated && created && Math.abs(new Date(updated) - new Date(created)) > 60 * 1000) {
      push(updated, 'CLIENT_UPDATED', id, name, 'آخر تحديث على بيانات العميل');
    }

    const daily = Array.isArray(client.dailyLogs) ? client.dailyLogs : [];
    for (const log of daily.slice(-MAX_DAILY_LOGS_PER_CLIENT)) {
      const at = log.updatedAt || log.createdAt || (log.date ? `${log.date}T12:00:00.000Z` : null);
      push(
        at,
        'PERFORMANCE_LOGGED',
        id,
        name,
        `أرقام ${log.date || 'يوم'}: صرف ${money(log.adSpend)} · مبيعات ${money(log.salesRevenue)} · ${Number(log.ordersCount) || 0} طلب`,
        { date: log.date || null, adSpend: Number(log.adSpend) || 0, salesRevenue: Number(log.salesRevenue) || 0, ordersCount: Number(log.ordersCount) || 0 },
      );
    }

    const monthly = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
    for (const log of monthly) {
      if (!log || !log.isPaid) continue;
      push(log.paidAt || fixMonthDay(log.month), 'INVOICE_PAID', id, name, `تحصيل فاتورة شهر ${log.month}`, { month: log.month || null });
    }

    const payments = Array.isArray(client.payments) ? client.payments : [];
    for (const payment of payments) {
      push(
        payment.createdAt || payment.date || fixMonthDay(payment.month),
        'PAYMENT_ADDED',
        id,
        name,
        `دفعة ${money(payment.amount)} ج.م${payment.method ? ` · ${payment.method}` : ''}`,
        { amount: Number(payment.amount) || 0, method: payment.method || null, month: payment.month || null },
      );
    }

    const extras = Array.isArray(client.extraServices) ? client.extraServices : [];
    for (const extra of extras) {
      push(
        extra.createdAt || extra.date || fixMonthDay(extra.month),
        'EXTRA_SERVICE_ADDED',
        id,
        name,
        `${extra.title || 'بند إضافي'} · ${money(extra.amount)} ج.م`,
        { amount: Number(extra.amount) || 0, month: extra.month || null },
      );
    }

    const subscribed = Array.isArray(client.services) ? client.services : [];
    for (const service of subscribed) {
      if (!service || !service.addedAt) continue;
      push(service.addedAt, 'SERVICES_UPDATED', id, name, `خدمة متعاقدة: ${service.name || 'خدمة'}`, { price: Number(service.price) || 0 });
    }
  }

  for (const approval of agencyData.approvals) {
    if (!approval) continue;
    const clientId = approval.clientId || null;
    push(
      approval.createdAt,
      'APPROVAL_CREATED',
      clientId,
      approval.clientName || null,
      approval.title ? `موافقة: ${approval.title}` : 'إنشاء موافقة محتوى',
      { status: approval.status || null },
    );
    if (approval.reviewedAt) {
      push(approval.reviewedAt, 'APPROVAL_RESPONDED', clientId, approval.clientName || null, `تحديث موافقة: ${approval.title || ''}`.trim(), { status: approval.status || null });
    }
  }

  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, MAX_LEGACY);
}

function matchQuery(event, needle) {
  if (!needle) return true;
  const hay = `${event.label} ${event.description} ${event.clientName || ''} ${event.userName || ''}`.toLowerCase();
  return hay.includes(needle);
}

/**
 * قراءة السجل: حركات مكتوبة + أحداث مستخرجة، مفلترة ومرقّمة.
 */
async function readAgencyActivity({
  companyId,
  clientId = null,
  action = null,
  from = null,
  to = null,
  q = null,
  limit = 40,
  offset = 0,
} = {}) {
  if (!companyId) return { items: [], total: 0, hasMore: false, stats: emptyStats(), actions: actionCatalog() };

  const prisma = getSharedPrismaClient();
  const [company, rows] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } }).catch(() => null),
    prisma.activityLog
      .findMany({
        where: { companyId, category: CATEGORY },
        orderBy: { createdAt: 'desc' },
        take: MAX_PERSISTED,
        include: { user: { select: { firstName: true, lastName: true } } },
      })
      .catch(() => []),
  ]);

  const agencyData = parseAgencyData(company?.settings);
  const nameById = new Map();
  for (const client of agencyData.clients) {
    if (client?.id && client?.name) nameById.set(String(client.id), String(client.name));
  }

  const persisted = (rows || []).map((row) => rowToEvent(row, nameById));
  const legacy = legacyEvents(agencyData, nameById);

  const seen = new Set(persisted.map((e) => `${e.action}|${e.clientId || ''}|${dayKey(e.at)}`));
  const merged = [...persisted, ...legacy.filter((e) => !seen.has(`${e.action}|${e.clientId || ''}|${dayKey(e.at)}`))];
  merged.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  const fromMs = from ? new Date(from).getTime() : null;
  const toMs = to ? new Date(to).getTime() : null;
  const needle = q ? String(q).trim().toLowerCase() : '';
  const actionKey = action && action !== 'ALL' ? String(action) : null;

  // الفلتر الأساسي (العميل + المدى الزمني + البحث) — منه بتتحسب الإحصائيات.
  const scoped = merged.filter((event) => {
    if (clientId && event.clientId !== clientId) return false;
    const at = new Date(event.at).getTime();
    if (fromMs !== null && !Number.isNaN(fromMs) && at < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && at > toMs) return false;
    return matchQuery(event, needle);
  });

  const filtered = actionKey ? scoped.filter((event) => event.action === actionKey) : scoped;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const clientsTouched = new Set(scoped.map((e) => e.clientId).filter(Boolean));

  const stats = {
    total: scoped.length,
    today: scoped.filter((e) => new Date(e.at).getTime() >= startOfDay.getTime()).length,
    week: scoped.filter((e) => new Date(e.at).getTime() >= weekAgo).length,
    clients: clientsTouched.size,
  };

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const items = filtered.slice(safeOffset, safeOffset + safeLimit);

  return {
    items,
    total: filtered.length,
    hasMore: safeOffset + items.length < filtered.length,
    stats,
    actions: actionCatalog(),
  };
}

function emptyStats() {
  return { total: 0, today: 0, week: 0, clients: 0 };
}

function actionCatalog() {
  return Object.keys(ACTIONS).map((key) => ({ key, label: ACTIONS[key].label, tone: ACTIONS[key].tone }));
}

module.exports = {
  CATEGORY,
  TARGET_TYPE,
  ACTIONS,
  actionMeta,
  actionCatalog,
  logAgencyActivity,
  readAgencyActivity,
};
