const express = require("express");
const router = express.Router();
const http = require("http");
const https = require("https");

const { authenticateToken, requireSuperAdmin, checkPermission } = require("../middleware/superAdminMiddleware");
const { addPublicCORS } = require("../middleware/companyMiddleware");

function getAiServiceUrl() {
  return (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(/\/$/, "");
}

router.use(addPublicCORS);
router.use(authenticateToken);

// Custom access check: allow Super Admin (system) OR company Owner/Admin (merchant)
const MERCHANT_AGENT_ROLES = new Set(["OWNER", "COMPANY_ADMIN", "ADMIN", "MANAGER"]);

// Merchant admins own their agents' guardrails/tools/skills — but never the
// platform's central AI keys, which stay super-admin only.
const AGENT_SCOPED_PATH = /^agents\/([^/]+)\/(guardrails|skills|tools|files|model|persona)(?:\/|$)/;

const allowMerchantOrSystemAdmin = async (req, res, next) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Unauthorized' });

    // 1. SUPER_ADMIN always passes
    if (req.user.role === 'SUPER_ADMIN') return next();

    // 2. Check system-level permission strictly for verified platform admin roles
    // (company roles like "Team Lead"/"Project Manager" must never inherit platform admin access)
    const devSettingsService = require("../services/devSettingsService");
    try {
      const settings = await devSettingsService.getSettings();
      const systemRoles = Array.isArray(settings.platformAdminRoles)
        ? ["SUPER_ADMIN", ...settings.platformAdminRoles]
        : ["SUPER_ADMIN"];
      if (systemRoles.includes(req.user.role)) {
        const rolePerms = settings.permissions?.[req.user.role];
        if (rolePerms?.canAccessSettings) return next();
      }
    } catch { /* ignore */ }

    // 3. Merchant admins may manage an agent that belongs to their own company.
    const scoped = AGENT_SCOPED_PATH.exec(String(req.params.path || ""));
    if (MERCHANT_AGENT_ROLES.has(String(req.user.role || "").toUpperCase()) && scoped) {
      const agentId = scoped[1];
      const companyId = req.user.companyId;
      if (agentId && companyId) {
        try {
          const aiServiceAdminClient = require("../services/aiServiceAdminClient");
          const agent = await aiServiceAdminClient.getAgent(companyId, agentId);
          const owner = agent?.company_id || agent?.companyId || null;
          if (agent && (!owner || String(owner) === String(companyId))) return next();
        } catch (err) {
          console.warn('[ai-admin-proxy] ownership check failed:', err.message);
        }
      }
    }

    // Central AI Admin routes manage platform-wide AI keys and global configs.
    // Merchant owners/admins are strictly forbidden from central keys.
    return res.status(403).json({
      success: false,
      message: 'ليس لديك الصلاحية الكافية للوصول لإعدادات ومفاتيح الذكاء الاصطناعي المركزية'
    });
  } catch (error) {
    console.error('[ai-admin-proxy] Access check error:', error.message);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const SEGMENT_LABELS = {
  guardrails: "قواعد الوكيل",
  skills: "مهارات الوكيل",
  tools: "أدوات الوكيل",
  persona: "شخصية الوكيل",
  files: "ملفات الوكيل",
  model: "موديل الوكيل",
  status: "حالة الوكيل",
};

// POST is also used for read-only checks (conflict-check, preview, chat…):
// these must never look like a change in the audit trail.
const NON_MUTATING_TAILS = new Set([
  "conflict-check",
  "check",
  "test",
  "preview",
  "simulate",
  "evaluate",
  "validate",
  "search",
  "chat",
  "re-evaluate",
]);

/**
 * Central audit hook: every mutating /ai-admin call that targets a single agent
 * gets a row in the agent's change log, so no surface can change an agent silently.
 */
async function logAgentMutation(req) {
  try {
    if (!MUTATING_METHODS.has(String(req.method).toUpperCase())) return;
    const targetPath = String(req.params.path || "");
    const match = /^agents\/([^/]+)\/(.+)$/.exec(targetPath);
    if (!match) return;
    const [, agentId, rest] = match;
    if (!agentId || agentId === "spawn" || agentId === "bulk-status" || agentId === "chat") return;

    const companyId = req.user?.companyId;
    if (!companyId) return;

    const segment = rest.split("/")[0];
    const tail = rest.split("/").filter(Boolean).pop() || "";
    if (NON_MUTATING_TAILS.has(tail)) return;

    const label = SEGMENT_LABELS[segment] || segment;
    const verb =
      req.method === "DELETE" ? "حذف" : req.method === "POST" ? "إضافة" : "تعديل";

    const SEGMENT_NOUNS = { guardrails: "قاعدة", skills: "مهارة", tools: "أداة" };
    const noun = SEGMENT_NOUNS[segment];
    const description = noun
      ? `${verb} ${noun} ${verb === "حذف" ? "من" : "لل"} الوكيل`
      : `${verb} في ${label}`;

    const agentChangeLogService = require("../services/agentChangeLogService");
    const { getSharedPrismaClient } = require("../services/sharedDatabase");
    await agentChangeLogService.recordAgentEvent({
      prisma: getSharedPrismaClient(),
      companyId,
      agentId,
      userId: req.user?.id,
      action: "AGENT_CONFIG_UPDATED",
      description,
      source: "agent-profile",
      metadata: { path: targetPath, method: req.method },
    });
  } catch (error) {
    console.warn("[ai-admin-proxy] change log hook failed:", error.message);
  }
}

router.all("/:path(*)", allowMerchantOrSystemAdmin, async (req, res) => {

  try {
    const aiServiceBase = getAiServiceUrl();
    const targetPath = String(req.params.path || "");
    if (!targetPath || targetPath.includes("..") || targetPath.includes("\\") || /%2e/i.test(targetPath)) {
      return res.status(400).json({ success: false, error: "Invalid proxy path" });
    }
    const url = new URL(`${aiServiceBase}/admin/${targetPath}`);
    if (!url.pathname.startsWith("/admin/")) {
      return res.status(400).json({ success: false, error: "Proxy path escape blocked" });
    }
    
    // Forward query params
    Object.entries(req.query).forEach(([k, v]) => url.searchParams.set(k, v));
    
    const isHttps = url.protocol === "https:";
    const lib = isHttps ? https : http;
    const token = process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || "";

    const payload = ["POST", "PUT", "PATCH"].includes(req.method.toUpperCase()) && req.body
      ? JSON.stringify(req.body)
      : null;

    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: req.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
      },
      timeout: 30000,
    };

    const proxyReq = lib.request(options, (proxyRes) => {
      let data = "";
      proxyRes.on("data", (chunk) => { data += chunk; });
      proxyRes.on("end", () => {
        if ((proxyRes.statusCode || 200) < 400) {
          void logAgentMutation(req);
        }
        try {
          const parsed = data ? JSON.parse(data) : {};
          res.status(proxyRes.statusCode || 200).json(parsed);
        } catch {
          res.status(proxyRes.statusCode || 200).send(data);
        }
      });
    });

    proxyReq.on("error", (err) => {
      console.error("[ai-admin-proxy] Error:", err.message);
      if (!res.headersSent) {
        res.status(502).json({ success: false, error: `AI service proxy error: ${err.message}` });
      }
    });

    proxyReq.on("timeout", () => {
      proxyReq.destroy();
      if (!res.headersSent) {
        res.status(504).json({ success: false, error: "AI service timeout" });
      }
    });

    if (payload) proxyReq.write(payload);
    proxyReq.end();
  } catch (err) {
    console.error("[ai-admin-proxy] Fatal:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
