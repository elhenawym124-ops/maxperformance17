'use strict';

/**
 * مسجّل نشاط الوكالة — بيرصد كل عملية كتابة ناجحة على مسارات الوكالة
 * ويكتبها في سجل النشاط (activity_logs / category = AGENCY).
 *
 * الفكرة: الـ middleware بيتلفّ حول res.json ويسجّل بعد ما الرد ينجح،
 * فمفيش أي تعديل على كود الكونترولر ومفيش أي تأثير على سلوك الـ API.
 */

const { logAgencyActivity } = require('../services/agencyActivityLogService');

/** خريطة "METHOD /path" → الحركة اللي بتتسجل. */
const ROUTE_MAP = {
  'POST /clients': { action: 'CLIENT_CREATED', clientFromBody: true },
  'POST /clients/restore': { action: 'ARCHIVE_RESTORED' },
  'PUT /clients/:clientId': { action: 'CLIENT_UPDATED' },
  'DELETE /clients/:clientId': { action: 'CLIENT_ARCHIVED' },
  'POST /clients/:clientId/performance': { action: 'PERFORMANCE_LOGGED' },
  'DELETE /clients/:clientId/daily-logs/:date': { action: 'PERFORMANCE_ARCHIVED' },
  'POST /clients/:clientId/sync-meta': { action: 'META_SYNCED' },
  'POST /clients/:clientId/import-csv': { action: 'CSV_IMPORTED' },
  'POST /clients/:clientId/extra-services': { action: 'EXTRA_SERVICE_ADDED' },
  'DELETE /clients/:clientId/extra-services/:serviceId': { action: 'EXTRA_SERVICE_ARCHIVED' },
  'POST /clients/:clientId/payments': { action: 'PAYMENT_ADDED' },
  'DELETE /clients/:clientId/payments/:paymentId': { action: 'PAYMENT_DELETED' },
  'POST /clients/:clientId/expenses': { action: 'CLIENT_EXPENSE_ADDED' },
  'DELETE /clients/:clientId/expenses/:expenseId': { action: 'CLIENT_EXPENSE_DELETED' },
  'POST /services': { action: 'CATALOG_SERVICE_CREATED' },
  'DELETE /services/:serviceId': { action: 'CATALOG_SERVICE_ARCHIVED' },
  'PUT /clients/:clientId/services': { action: 'SERVICES_UPDATED' },
  'PATCH /clients/:clientId/invoices/:month/status': {
    action: (req) => (req.body?.isPaid ? 'INVOICE_PAID' : 'INVOICE_UNPAID'),
  },
  'POST /approvals': { action: 'APPROVAL_CREATED' },
  'PUT /approvals/:approvalId': { action: 'APPROVAL_UPDATED' },
  'DELETE /approvals/:approvalId': { action: 'APPROVAL_ARCHIVED' },
  'POST /archive/:entryId/restore': { action: 'ARCHIVE_RESTORED' },
  'DELETE /archive/:entryId': { action: 'ARCHIVE_PURGED' },
  'POST /proposals': { action: 'PROPOSAL_CREATED' },
  'PUT /proposals/:proposalId': { action: 'PROPOSAL_UPDATED' },
  'DELETE /proposals/:proposalId': { action: 'PROPOSAL_ARCHIVED' },
  'PUT /visual-identity': { action: 'VISUAL_IDENTITY_UPDATED' },
  'PUT /finance/policy': { action: 'FINANCE_POLICY_UPDATED' },
  'POST /finance/collections/:paymentId/confirm': { action: 'COLLECTION_CONFIRMED' },
  'POST /finance/collections/:paymentId/void': { action: 'COLLECTION_VOIDED' },
  'POST /tasks': { action: 'TASK_SCHEDULED' },
  'PATCH /tasks/:taskId': { action: 'TASK_UPDATED' },
  'DELETE /tasks/:taskId': { action: 'TASK_DELETED' },
};

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function money(value) {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US');
}

/** وصف عربي مقروء للحركة من بيانات الطلب نفسه. */
function describe(spec, req, resBody) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const data = resBody && typeof resBody === 'object' ? resBody : {};
  const clientId = req.params?.clientId || data?.data?.clientId || data?.data?.id || null;
  const clientName = req.agencyClientName || data?.data?.name || body.clientName || null;

  let description = null;
  switch (spec.action) {
    case 'CLIENT_CREATED':
      description = `إضافة عميل${clientName ? `: ${clientName}` : ''}`;
      break;
    case 'CLIENT_UPDATED':
      description = `تحديث بيانات العميل${clientName ? `: ${clientName}` : ''}`;
      break;
    case 'CLIENT_DELETED':
      description = `حذف العميل${clientName ? `: ${clientName}` : ''} من كشف الوكالة`;
      break;
    case 'CLIENT_ARCHIVED':
      description = `أرشفة العميل${clientName ? `: ${clientName}` : ''} — بيتحذف نهائيًا بعد ٣٠ يوم`;
      break;
    case 'PERFORMANCE_ARCHIVED':
      description = `أرشفة أرقام يوم ${req.params?.date || ''}`.trim();
      break;
    case 'EXTRA_SERVICE_ARCHIVED':
      description = 'أرشفة بند إضافي من الشهر';
      break;
    case 'APPROVAL_ARCHIVED':
      description = 'أرشفة موافقة محتوى';
      break;
    case 'PROPOSAL_ARCHIVED':
      description = 'أرشفة عرض نمو';
      break;
    case 'CATALOG_SERVICE_ARCHIVED':
      description = 'أرشفة خدمة من كتالوج الوكالة';
      break;
    case 'ARCHIVE_RESTORED':
      description = `استرجاع من الأرشيف${data?.data?.name ? `: ${data.data.name}` : ''}`;
      break;
    case 'ARCHIVE_PURGED':
      description = `حذف نهائي من الأرشيف${data?.data?.name ? `: ${data.data.name}` : ''}`;
      break;
    case 'PERFORMANCE_LOGGED': {
      const day = body.date || body.month || data?.date || '';
      description = `تسجيل أرقام أداء${day ? ` (${day})` : ''}${
        body.adSpend !== undefined ? ` · صرف ${money(body.adSpend)} ج.م` : ''
      }`;
      break;
    }
    case 'PERFORMANCE_DELETED':
      description = `حذف أرقام يوم ${req.params?.date || ''}`.trim();
      break;
    case 'META_SYNCED':
      description = `مزامنة صرف Meta${data?.synced !== undefined ? ` · ${data.synced} يوم` : ''}`;
      break;
    case 'CSV_IMPORTED':
      description = `استيراد أرقام من CSV${data?.synced !== undefined ? ` · ${data.synced} يوم` : ''}`;
      break;
    case 'EXTRA_SERVICE_ADDED':
      description = `بند إضافي${body.title ? `: ${body.title}` : ''}${body.amount ? ` · ${money(body.amount)} ج.م` : ''}`;
      break;
    case 'EXTRA_SERVICE_DELETED':
      description = 'حذف بند إضافي من الشهر';
      break;
    case 'PAYMENT_ADDED':
      description = `دفعة${body.amount ? ` ${money(body.amount)} ج.م` : ''}${body.method ? ` · ${body.method}` : ''}`;
      break;
    case 'PAYMENT_DELETED':
      description = 'حذف دفعة';
      break;
    case 'CLIENT_EXPENSE_ADDED':
      description = `مصروف على العميل${body.title ? `: ${body.title}` : ''}${
        body.amount ? ` · ${money(body.amount)} ج.م` : ''
      }`;
      break;
    case 'CLIENT_EXPENSE_DELETED':
      description = 'حذف مصروف من مصروفات العميل';
      break;
    case 'COLLECTION_CONFIRMED':
      description = 'تأكيد تحصيل الدفعة في الخزينة';
      break;
    case 'COLLECTION_VOIDED':
      description = 'إلغاء تحصيل الدفعة من الخزينة';
      break;
    case 'INVOICE_PAID':
      description = `تحصيل فاتورة شهر ${req.params?.month || ''}`.trim();
      break;
    case 'INVOICE_UNPAID':
      description = `تعيين فاتورة شهر ${req.params?.month || ''} كغير مسددة`.trim();
      break;
    case 'SERVICES_UPDATED':
      description = `تحديث الخدمات المتعاقدة${
        Array.isArray(body.services) ? ` (${body.services.length} خدمة)` : ''
      }`;
      break;
    case 'CATALOG_SERVICE_CREATED':
      description = `إضافة خدمة للكتالوج${body.name ? `: ${body.name}` : ''}`;
      break;
    case 'CATALOG_SERVICE_DELETED':
      description = 'حذف خدمة من كتالوج الوكالة';
      break;
    case 'APPROVAL_CREATED':
      description = `موافقة جديدة${body.title ? `: ${body.title}` : ''}`;
      break;
    case 'APPROVAL_UPDATED':
      description = body.status ? `تحديث موافقة إلى ${body.status}` : 'تحديث موافقة';
      break;
    case 'APPROVAL_DELETED':
      description = 'حذف موافقة';
      break;
    case 'PROPOSAL_CREATED':
      description = `عرض نمو جديد${body.clientName ? `: ${body.clientName}` : ''}`;
      break;
    case 'PROPOSAL_UPDATED':
      description = 'تحديث عرض نمو';
      break;
    case 'PROPOSAL_DELETED':
      description = 'حذف عرض نمو';
      break;
    case 'VISUAL_IDENTITY_UPDATED':
      description = 'تحديث الهوية البصرية للوكالة';
      break;
    case 'FINANCE_POLICY_UPDATED':
      description = 'تحديث سياسة الربط المالي بين الوكالة والخزينة';
      break;
    case 'TASK_SCHEDULED':
      description = `جدولة نشاط${body.title ? `: ${body.title}` : ''}`;
      break;
    case 'TASK_UPDATED':
      description = body.status ? `تحديث نشاط إلى ${body.status}` : 'تحديث نشاط مجدول';
      break;
    case 'TASK_DELETED':
      description = 'حذف نشاط مجدول';
      break;
    default:
      description = spec.action;
  }

  return { description, clientId, clientName, amount: Number(body.amount) || null };
}

function record(req, spec, resBody) {
  try {
    const authUser = req.user || {};
    const companyId = authUser.companyId || authUser.effectiveCompanyId || null;
    if (!companyId) return;

    const action = typeof spec.action === 'function' ? spec.action(req, resBody) : spec.action;
    const { description, clientId, clientName, amount } = describe({ ...spec, action }, req, resBody);

    const roleUpper = String(authUser.role || '').toUpperCase();
    const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
    const rawUserId = roleUpper === 'AI_SERVICE'
      ? (headerAsker && headerAsker !== 'ai-service' ? headerAsker : null)
      : (authUser.id || authUser.userId || null);
    const safeUserId = rawUserId && rawUserId !== 'ai-service' ? rawUserId : null;

    void logAgencyActivity({
      companyId,
      userId: safeUserId,
      userName: [authUser.firstName, authUser.lastName].filter(Boolean).join(' ') || null,
      action,
      clientId,
      clientName,
      description,
      metadata: {
        path: `${req.method} ${req.route?.path || req.path}`,
        amount,
        params: req.params || {},
      },
    });
  } catch (error) {
    console.error('[AGENCY_ACTIVITY] record failed:', error.message);
  }
}

function agencyActivityRecorder(req, res, next) {
  if (!MUTATING.has(req.method)) return next();

  const originalJson = res.json.bind(res);
  res.json = (payload) => {
    try {
      const succeeded = res.statusCode < 400 && payload?.success !== false;
      if (succeeded && req.route?.path) {
        const spec = ROUTE_MAP[`${req.method} ${req.route.path}`];
        if (spec) {
          // بعد ما الرد يخرج — مفيش أي إضافة على زمن الاستجابة.
          setImmediate(() => record(req, spec, payload));
        }
      }
    } catch (error) {
      console.error('[AGENCY_ACTIVITY] hook failed:', error.message);
    }
    return originalJson(payload);
  };

  next();
}

module.exports = agencyActivityRecorder;
module.exports.ROUTE_MAP = ROUTE_MAP;
module.exports.describe = describe;

/**
 * Middleware مساعد للحذف: بيقرأ اسم العميل قبل الحذف عشان الحركة تتسجل باسمه
 * (بعد الحذف الاسم مش موجود في البيانات).
 */
module.exports.peekClientName = async function peekClientName(req, res, next) {
  try {
    const companyId = req.user?.companyId || req.user?.effectiveCompanyId;
    const clientId = req.params?.clientId;
    if (companyId && clientId) {
      const prisma = require('../services/sharedDatabase').getSharedPrismaClient();
      const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
      const agencyData = (company?.settings ? safeParse(company.settings) : {}).agencyData || {};
      const client = (Array.isArray(agencyData.clients) ? agencyData.clients : []).find((c) => c && c.id === clientId);
      if (client?.name) req.agencyClientName = String(client.name);
    }
  } catch (error) {
    console.error('[AGENCY_ACTIVITY] peekClientName failed:', error.message);
  }
  next();
};

function safeParse(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value) || {};
  } catch (_) {
    return {};
  }
}
