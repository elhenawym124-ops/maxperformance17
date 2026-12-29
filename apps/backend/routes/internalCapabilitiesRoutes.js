/**
 * Internal Capability Manifest — machine-readable inventory of every mounted
 * backend route, enriched with the metadata attached by middleware factories
 * (`_maxpMeta.permissionKey` from requireDbPermission, `_maxpMeta.appSlug`
 * from checkAppAccess).
 *
 * Consumed by the ai-service capability bridge + drift detector so that:
 *   1. Every store capability can be compared against agent tools.
 *   2. A NEW backend route becomes visible to the bridge automatically
 *      (read capabilities auto-activate for agents, writes await curation).
 *
 * Auth: shared service token (AI_SERVICE_TOKEN || MAXP_SERVICE_TOKEN),
 * timing-safe comparison — same secret the ai-service already holds.
 */
const express = require('express');
const crypto = require('crypto');

const router = express.Router();

// Prefixes that are platform/super-admin surfaces, not store-owner
// capabilities — excluded from the manifest.
const EXCLUDED_PREFIXES = [
  '/api/v1/super-admin',
  '/api/v1/admin/super',
  '/api/v1/internal',
  '/api/v1/external/dev-tasks',
];

function getAiServiceToken() {
  return process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '';
}

function tokenMatchesServiceToken(provided, expected) {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireServiceToken(req, res, next) {
  const header = req.headers?.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!tokenMatchesServiceToken(token, getAiServiceToken())) {
    return res.status(401).json({ error: 'Service token required' });
  }
  next();
}

/**
 * Recover the mount path of a router layer from its regexp source.
 * Normalizes Express param capture groups to ':param'.
 */
function mountPathOf(layer) {
  let src = (layer.regexp && layer.regexp.source) || '';
  src = src
    .replace('^', '')
    .replace('(?=\\/$|$)', '')
    .replace('(?=\\/|$)', '')
    .replace(/\\\//g, '/')
    // param capture groups → :param (both plain and non-capturing variants)
    .replace(/\(\?:\[\^\/\]\+\??\)/g, ':param')
    .replace(/\(\[\^\/\]\+\)/g, ':param')
    .replace('\\', '');
  src = src.replace(/\/\?$/, '').replace(/\?$/, '');
  return src;
}

function normalizePathSegment(segment) {
  if (typeof segment === 'string') return segment;
  if (segment instanceof RegExp) return segment.source;
  if (Array.isArray(segment)) return normalizePathSegment(segment[0]);
  if (segment == null) return '';
  return String(segment);
}

function joinPath(base, sub) {
  const left = normalizePathSegment(base).replace(/\/+$/, '');
  const right = normalizePathSegment(sub).replace(/^\/+/, '');
  if (!left) return right ? `/${right}` : '/';
  if (!right) return left;
  return `${left}/${right}`;
}

function middlewareMeta(routeLayerStack) {
  const meta = {};
  for (const mw of routeLayerStack || []) {
    const handle = mw && mw.handle;
    const m = handle && handle._maxpMeta;
    if (m && typeof m === 'object') {
      if (m.permissionKey) meta.permissionKey = m.permissionKey;
      if (m.appSlug) meta.appSlug = m.appSlug;
    }
  }
  return meta;
}

function walkStack(stack, basePath, out, inheritedMeta = {}) {
  for (const layer of stack || []) {
    if (layer.route) {
      const fullPath = joinPath(basePath, layer.route.path);
      const meta = { ...inheritedMeta, ...middlewareMeta(layer.route.stack) };
      const methods = Object.keys(layer.route.methods || {});
      for (const method of methods) {
        if (method === '_all') {
          out.push({ method: 'ALL', path: fullPath, ...cloneMeta(meta) });
          continue;
        }
        out.push({ method: method.toUpperCase(), path: fullPath, ...cloneMeta(meta) });
      }
    } else if (layer.name === 'router' && layer.handle && Array.isArray(layer.handle.stack)) {
      // Router-level middleware (e.g. router.use(checkAppAccess('hr-core')))
      // applies to every route inside — inherit its metadata downward.
      const merged = { ...inheritedMeta, ...middlewareMeta(layer.handle.stack) };
      walkStack(layer.handle.stack, joinPath(basePath, mountPathOf(layer)), out, merged);
    }
  }
}

function cloneMeta(meta) {
  return {
    permissionKey: meta.permissionKey || null,
    appSlug: meta.appSlug || null,
  };
}

function buildCapabilityManifest(app) {
  const routes = [];
  // Walk only the main router stack (Express 4). Includes everything mounted
  // via app.use(...) — public storefront routes and authenticated routes.
  walkStack(app._router && app._router.stack, '', routes);

  const seen = new Set();
  const capabilities = [];
  for (const r of routes) {
    if (!r.path || !r.path.startsWith('/')) continue;
    if (EXCLUDED_PREFIXES.some((p) => r.path === p || r.path.startsWith(`${p}/`))) continue;
    const key = `${r.method} ${r.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    capabilities.push(r);
  }

  return {
    generatedAt: new Date().toISOString(),
    total: capabilities.length,
    capabilities,
  };
}

// Manifest cache: reflection over ~300 mounts is not free; capabilities only
// change on deploy/restart, so a 5-minute cache is safe and keeps the
// ai-service drift job cheap.
let manifestCache = null;
let manifestCacheAt = 0;
const MANIFEST_CACHE_TTL_MS = 5 * 60 * 1000;

router.get('/capabilities', requireServiceToken, (req, res) => {
  try {
    const now = Date.now();
    if (!manifestCache || now - manifestCacheAt > MANIFEST_CACHE_TTL_MS) {
      manifestCache = buildCapabilityManifest(req.app);
      manifestCacheAt = now;
    }
    res.json(manifestCache);
  } catch (error) {
    console.error('[internalCapabilities] manifest build failed:', error.message);
    res.status(500).json({ error: 'Failed to build capability manifest' });
  }
});

/**
 * Mint a short-lived permissioned bridge session for a company.
 * The identity is a real User (AI Bridge / AGENT) with an AI_BRIDGE role —
 * permission checks and audit logs apply like any human operator, unlike
 * the legacy AI_SERVICE secret which bypasses requireDbPermission.
 */
router.post('/service-session', requireServiceToken, async (req, res) => {
  const { POSTServiceSession } = require('../services/aiBridgeIdentity');
  return POSTServiceSession(req, res);
});

/**
 * Tenant context for the ai-service tools (service token only).
 *
 * Tools render dates for customers; without the company timezone they either
 * hardcode Africa/Cairo or fall back to the server's UTC clock, which reports
 * "yesterday" for Egypt/Saudi tenants late at night.
 */
router.get('/company/:companyId/context', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.params.companyId || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });
    const prisma = require('../services/sharedDatabase').getSharedPrismaClient();
    const rows = await prisma.$queryRawUnsafe(
      'SELECT id, name, timezone FROM "companies" WHERE id = $1 LIMIT 1',
      companyId,
    );
    if (!rows?.length) return res.status(404).json({ success: false, error: 'company not found' });
    return res.json({
      success: true,
      data: {
        id: rows[0].id,
        name: rows[0].name,
        timezone: rows[0].timezone || 'Africa/Cairo',
      },
    });
  } catch (error) {
    console.error('[internal][company-context] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر قراءة إعدادات الشركة' });
  }
});

/**
 * Agent-facing Demo Day booking (service token only).
 *
 * The education agent has no tenant RBAC, so the write is delegated to the
 * canonical `registerAttendee` controller with a tenant-scoped synthetic
 * identity. Guards that the model must never decide: demo day ownership,
 * closed events, capacity, and idempotency per (demo day, phone) so a parent
 * repeating "احجز" cannot create duplicate rows.
 */
router.post('/education/demo-day/:id/attendee', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const demoDayId = String(req.params.id || '').trim();
    const studentName = String(req.body?.studentName || '').trim();
    const phone = require('../services/educationDemoBookingRules').cleanDemoPhone(req.body?.phone);
    if (!demoDayId || !studentName || !phone) {
      return res.status(400).json({ success: false, error: 'اسم الطالب ورقم الهاتف مطلوبان' });
    }

    const prisma = require('../services/sharedDatabase').getSharedPrismaClient();
    const days = await prisma.$queryRawUnsafe(
      'SELECT * FROM "education_demo_days" WHERE id = $1 AND "companyId" = $2',
      demoDayId,
      companyId,
    );
    const demoDay = days?.[0];
    if (!demoDay) return res.status(404).json({ success: false, error: 'فعالية الديمو داي غير موجودة' });

    const status = String(demoDay.status || '').toUpperCase();
    const startMs = new Date(demoDay.scheduledAt).getTime();
    const durationMs = (parseInt(demoDay.durationMinutes, 10) || 60) * 60000;
    if (status === 'CANCELLED' || status === 'COMPLETED' || (Number.isFinite(startMs) && startMs + durationMs < Date.now())) {
      return res.status(409).json({ success: false, error: 'الفعالية مقفولة — مفيش تسجيل جديد' });
    }

    // idempotency: نفس الطفل (رقم + اسم) في نفس الفعالية. المفتاح القديم كان
    // الرقم فقط → كان بيمنع تسجيل الأشقاء (أخ/أخت بنفس رقم ولي الأمر).
    const normalizeName = (value) => String(value || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const existing = await prisma.$queryRawUnsafe(
      `SELECT "id", "studentName" FROM "education_demo_attendees"
        WHERE "demoDayId" = $1 AND "companyId" = $2
          AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'
          AND (
            regexp_replace("phone", '[^0-9]', '', 'g') = regexp_replace($3, '[^0-9]', '', 'g')
            OR regexp_replace(COALESCE("phone2", ''), '[^0-9]', '', 'g') = regexp_replace($3, '[^0-9]', '', 'g')
          )`,
      demoDayId,
      companyId,
      phone,
    );
    const sameStudent = (existing || []).find(
      (row) => normalizeName(row.studentName) === normalizeName(studentName)
    );
    if (sameStudent) {
      return res.json({
        success: true,
        alreadyRegistered: true,
        data: { id: sameStudent.id, studentName: sameStudent.studentName },
      });
    }

    const [{ count } = { count: 0 }] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS count FROM "education_demo_attendees"
       WHERE "demoDayId" = $1 AND "companyId" = $2
         AND COALESCE("attendanceStatus", 'REGISTERED') <> 'CANCELLED'`,
      demoDayId,
      companyId,
    );
    const capacity = Number(demoDay.capacity) || 0;
    if (capacity > 0 && Number(count) >= capacity) {
      return res.status(409).json({ success: false, error: 'الديمو داي مكتمل العدد' });
    }

    const controller = require('../controller/educationDemoDayController');
    req.user = {
      id: 'ai-agent',
      companyId,
      role: 'AGENT',
      firstName: 'نور',
      lastName: 'وكيل التسجيل',
      name: 'نور (وكيل AI)',
    };
    req.body = { ...req.body, companyId, registeredByType: 'API' };
    return controller.registerAttendee(req, res);
  } catch (error) {
    console.error('[internal][demo-day-attendee] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل الحاضر' });
  }
});

/**
 * Record a Demo Day waitlist request when no upcoming Demo Day event exists.
 * Delegates to the canonical `educationRegistrationsController.createDemoDayRequest`
 * with a tenant-scoped synthetic AI identity so the team is alerted automatically.
 */
router.post('/education/demo-day/request', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const registrationsController = require('../controller/educationRegistrationsController');
    req.user = {
      id: 'ai-agent',
      companyId,
      role: 'AI_SERVICE',
      service: true,
      firstName: 'نور',
      lastName: 'وكيل التسجيل',
      name: 'نور (وكيل AI)',
    };
    req.body = { ...req.body, companyId, registeredByType: 'API' };
    return registrationsController.createDemoDayRequest(req, res);
  } catch (error) {
    console.error('[internal][demo-day-request] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر تسجيل طلب الديمو داي' });
  }
});

router.get('/education/demo-day/requests', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const registrationsController = require('../controller/educationRegistrationsController');
    req.user = {
      id: 'ai-service',
      companyId,
      role: 'AI_SERVICE',
      service: true,
    };
    return registrationsController.listDemoDayRequests(req, res);
  } catch (error) {
    console.error('[internal][demo-day-requests-list] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر جلب طلبات الديمو داي' });
  }
});

function respondLeadToolError(res, error) {
  const status = Number(error?.status || error?.statusCode || 500);
  if (status >= 500) {
    console.error('[internal][demo-lead-agent-tool] failed:', error?.message);
    return res.status(500).json({
      success: false,
      error: 'تعذر تنفيذ العملية حالياً',
      code: 'INTERNAL_ERROR',
      errorCode: 'INTERNAL_ERROR',
    });
  }
  const code = error?.code || null;
  return res.status(status).json({
    success: false,
    error: error?.message || 'تعذر تنفيذ العملية',
    code,
    errorCode: code,
    ...(Array.isArray(error?.matches) ? { matches: error.matches } : {}),
  });
}

router.get('/education/demo-day/lead-workload', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || req.get('x-company-id') || '').trim();
    const actingUserId = String(req.query?.actingUserId || '').trim();
    if (!companyId) return respondLeadToolError(res, { status: 400, code: 'COMPANY_REQUIRED', message: 'companyId مطلوب' });
    const { getAgentWorkload } = require('../services/educationDemoLeads/agentTools');
    const data = await getAgentWorkload({ companyId, userId: actingUserId });
    return res.json({ success: true, data });
  } catch (error) {
    return respondLeadToolError(res, error);
  }
});

router.post('/education/demo-day/lead-assign', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    const actingUserId = String(req.body?.actingUserId || '').trim();
    if (!companyId) return respondLeadToolError(res, { status: 400, code: 'COMPANY_REQUIRED', message: 'companyId مطلوب' });
    const { assignFromAgent } = require('../services/educationDemoLeads/agentTools');
    const data = await assignFromAgent({
      companyId,
      userId: actingUserId,
      fromEmployee: req.body?.fromEmployee,
      toEmployees: req.body?.toEmployees,
      leadIds: req.body?.leadIds,
      count: req.body?.count,
      dryRun: Boolean(req.body?.dryRun),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return respondLeadToolError(res, error);
  }
});

/**
 * Customer omnichannel chat history for internal/dashboard AI agents (service token only).
 * Aggregates WhatsApp Baileys messages (whatsapp_messages), omnichannel conversations
 * (Messenger / Facebook / Cloud WhatsApp), and automated WhatsApp notification logs.
 */
router.get('/customer-chat-history', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.query?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const { getCustomerChatHistory } = require('../services/customerChatHistoryService');
    const result = await getCustomerChatHistory({
      companyId,
      phone: req.query?.phone ? String(req.query.phone) : null,
      orderNumber: req.query?.orderNumber ? String(req.query.orderNumber) : null,
      customerId: req.query?.customerId ? String(req.query.customerId) : null,
      channel: req.query?.channel ? String(req.query.channel) : 'ALL',
      limit: req.query?.limit ? Number(req.query.limit) : 40,
    });
    return res.json(result);
  } catch (error) {
    console.error('[internal][customer-chat-history] failed:', error.message);
    return res.status(500).json({ success: false, error: 'تعذر قراءة سجل محادثات العميل' });
  }
});

/**
 * Render a visual report card (PNG / PDF) from structured KPIs/tables, markdown, or reportId
 * for AI agents (e.g., Media Buyer, CEO, Store Manager), optionally notifying the merchant
 * inbox and/or sending to WhatsApp.
 */
router.post('/reports/export-visual', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const {
      reportId,
      markdown,
      title,
      subtitle,
      periodLabel,
      summary,
      kpis,
      tables,
      highlights,
      format = 'both',
      shareToInbox = true,
      whatsappPhone = null,
    } = req.body || {};

    if (!reportId && !markdown && !title && !Array.isArray(tables) && !Array.isArray(kpis)) {
      return res.status(400).json({
        success: false,
        error: 'بيانات التقرير مطلوبة (markdown أو kpis/tables أو reportId)',
      });
    }

    const { exportAndShareReport } = require('../services/agentReports/reportVisualExportService');
    const result = await exportAndShareReport({
      companyId,
      reportId,
      markdown,
      spec: { title, subtitle, periodLabel, summary, kpis, tables, highlights },
      format,
      shareToInbox: Boolean(shareToInbox),
      whatsappPhone,
      req,
    });

    return res.json({
      success: true,
      data: {
        title: result.title,
        periodLabel: result.periodLabel,
        generatedAt: result.generatedAt,
        pngUrl: result.pngUrl,
        pdfUrl: result.pdfUrl,
        pngRelativeUrl: result.pngRelativeUrl,
        pdfRelativeUrl: result.pdfRelativeUrl,
        sharedInbox: result.sharedInbox,
        whatsapp: result.whatsapp,
      },
    });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('[internal][reports-export-visual] failed:', error.message);
    return res.status(status).json({
      success: false,
      error: error.message || 'تعذر تصدير التقرير بصرياً',
    });
  }
});

/**
 * Persist a product image (from chat dataUrl/base64 or safe public URL) into /uploads/products
 * so AI tools can attach merchant-uploaded chat images directly to catalog products.
 */
router.post('/products/upload-image', requireServiceToken, async (req, res) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const axios = require('axios');
    const { v4: uuidv4 } = require('uuid');
    const companyId = String(req.body?.companyId || req.get('x-company-id') || '').trim();
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });

    const dataUrl = String(req.body?.dataUrl || '').trim();
    const base64Data = String(req.body?.base64Data || '').trim();
    const imageUrl = String(req.body?.imageUrl || '').trim();
    const requestedMime = String(req.body?.mimeType || '').trim().toLowerCase();

    const ALLOWED_EXT = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
    };

    let mime = '';
    let buffer = null;

    if (dataUrl.startsWith('data:image/')) {
      const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl);
      if (!m) return res.status(400).json({ success: false, error: 'صيغة dataUrl غير صالحة' });
      mime = m[1].toLowerCase();
      buffer = Buffer.from(m[2], 'base64');
    } else if (base64Data) {
      mime = ALLOWED_EXT[requestedMime] ? requestedMime : 'image/jpeg';
      buffer = Buffer.from(base64Data, 'base64');
    } else if (imageUrl) {
      const dns = require('dns').promises;
      const net = require('net');
      const isPrivateIp = (ip) => {
        if (!ip || !net.isIP(ip)) return true;
        if (ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
        const clean = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
        const parts = clean.split('.').map(Number);
        if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
        const [a, b] = parts;
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
      };
      let parsed;
      try {
        parsed = new URL(imageUrl);
      } catch {
        return res.status(400).json({ success: false, error: 'رابط الصورة غير صالح' });
      }
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return res.status(400).json({ success: false, error: 'يُسمح بروابط http/https فقط' });
      }
      const host = (parsed.hostname || '').toLowerCase();
      if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
        return res.status(400).json({ success: false, error: 'رابط غير مسموح' });
      }
      const resolved = await dns.lookup(host, { all: true }).catch(() => []);
      if (!resolved.length || resolved.some((r) => isPrivateIp(r.address))) {
        return res.status(400).json({ success: false, error: 'رابط غير مسموح' });
      }
      const resp = await axios.get(imageUrl, {
        responseType: 'arraybuffer',
        timeout: 10000,
        maxContentLength: 8 * 1024 * 1024,
        maxRedirects: 0,
      });
      mime = String(resp.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
      buffer = Buffer.from(resp.data);
    } else {
      return res.status(400).json({ success: false, error: 'dataUrl أو base64Data أو imageUrl مطلوب' });
    }

    const ext = ALLOWED_EXT[mime];
    if (!ext || !buffer || buffer.length === 0) {
      return res.status(400).json({ success: false, error: 'نوع الصورة غير مدعوم (المسموح: jpg, png, webp, gif)' });
    }
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(413).json({ success: false, error: 'حجم الصورة يتجاوز الحد الأقصى (8 ميجابايت)' });
    }

    const productsDir = path.join(__dirname, '../uploads/products');
    fs.mkdirSync(productsDir, { recursive: true });
    let filename = `product-agent-${uuidv4()}${ext}`;
    let filePath = path.join(productsDir, filename);

    if (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png') {
      try {
        const sharp = require('sharp');
        const webpName = `product-agent-${uuidv4()}.webp`;
        const webpPath = path.join(productsDir, webpName);
        await sharp(buffer)
          .rotate()
          .resize(1600, null, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84, effort: 4 })
          .toFile(webpPath);
        filename = webpName;
        filePath = webpPath;
      } catch (_) {
        fs.writeFileSync(filePath, buffer);
      }
    } else {
      fs.writeFileSync(filePath, buffer);
    }

    const relativeUrl = `/uploads/products/${filename}`;
    const hostHeader = req.get('host');
    const fullUrl = hostHeader ? `${req.protocol}://${hostHeader}${relativeUrl}` : relativeUrl;
    return res.json({
      success: true,
      url: relativeUrl,
      fullUrl,
      filename,
      size: fs.existsSync(filePath) ? fs.statSync(filePath).size : buffer.length,
    });
  } catch (error) {
    console.error('[internal][products-upload-image] failed:', error.message);
    return res.status(500).json({ success: false, error: error.message || 'تعذر حفظ صورة المنتج' });
  }
});

router.post('/products/purge-cache', requireServiceToken, async (req, res) => {
  try {
    const companyId = String(req.body?.companyId || '').trim();
    const productId = String(req.body?.productId || '').trim();
    if (!companyId) {
      return res.status(400).json({ success: false, error: 'companyId is required' });
    }
    const redisCacheService = require('../services/redisCacheService');
    const tasks = [
      redisCacheService.delPattern(`public_products:${companyId}:*`),
      redisCacheService.delPattern(`public_product_detail:${companyId}:*`),
      redisCacheService.del(`public_categories:${companyId}`),
      redisCacheService.delPattern(`public_categories:${companyId}*`),
    ];
    if (productId) {
      tasks.push(redisCacheService.del(`product_demand_signals:${productId}`));
    }
    await Promise.allSettled(tasks);
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message || 'Failed to purge product cache' });
  }
});

module.exports = router;
module.exports.buildCapabilityManifest = buildCapabilityManifest;
module.exports.mountPathOf = mountPathOf;
