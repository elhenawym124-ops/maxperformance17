'use strict';

/**
 * @module companyMcpService
 * @description Per-Tenant External MCP Client Hub (MaxP as MCP Client).
 *
 * Security invariants:
 * 1. Strict SSRF Protection: enforces HTTPS (unless explicit local test flag) and resolves
 *    DNS before every outbound call, blocking loopback, RFC1918, link-local, metadata, and ULA IPs.
 * 2. Credential Isolation: auth tokens are encrypted at rest via `fieldEncryption`,
 *    never returned to UI or LLM, and injected strictly inside this backend broker.
 * 3. Fail-Closed HITL Tool Policy: external MCP tools default to `approval` unless
 *    explicitly annotated `readOnlyHint: true` (and not `destructiveHint: true`).
 * 4. Untrusted External Content Fencing: remote tool outputs are wrapped in
 *    `<untrusted_external_content>` before returning to MaxP AI agents.
 */

const dns = require('dns').promises;
const net = require('net');
const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { encryptField, decryptField } = require('../utils/fieldEncryption');

const MCP_PROTOCOL_VERSION = '2025-06-18';
const REMOTE_TIMEOUT_MS = 15000;
const MAX_RESPONSE_CHARS = 16000;

const VALID_AUTH_TYPES = new Set(['none', 'bearer', 'header', 'oauth']);
const VALID_POLICY_MODES = new Set(['auto', 'approval', 'blocked']);

const CONNECTOR_PRESETS = Object.freeze([
  {
    id: 'notion',
    name_ar: 'نوشن (Notion)',
    name_en: 'Notion',
    category: 'productivity',
    description_ar: 'البحث وقراءة وإنشاء صفحات وقواعد بيانات Notion عبر وكلاء MaxP',
    description_en: 'Search, read, and update Notion pages & databases',
    defaultUrl: 'https://mcp.notion.com/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Notion Integration Token أو OAuth Bearer Token',
  },
  {
    id: 'zapier',
    name_ar: 'زابير (Zapier MCP — +8000 تطبيق)',
    name_en: 'Zapier MCP',
    category: 'automation',
    description_ar: 'اربط MaxP بأكثر من 8000 تطبيق عالمي (CRM، محاسبة، تسويق) من رابط واحد',
    description_en: 'Connect MaxP agents to 8,000+ apps via Zapier MCP',
    defaultUrl: 'https://mcp.zapier.com/api/mcp/s/YOUR_SERVER_ID/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Zapier MCP Server Secret / Bearer Token',
  },
  {
    id: 'n8n',
    name_ar: 'أتمتة n8n (n8n MCP)',
    name_en: 'n8n Workflows MCP',
    category: 'automation',
    description_ar: 'تشغيل Workflows مخصصة على سيرفر n8n الخاص بشركتك مباشرة من شات الإيجنت',
    description_en: 'Trigger custom workflows hosted on your n8n instance',
    defaultUrl: 'https://your-n8n-domain.com/mcp/trigger',
    authType: 'bearer',
    tokenHint_ar: 'n8n MCP Bearer Token',
  },
  {
    id: 'slack',
    name_ar: 'سلاك (Slack)',
    name_en: 'Slack',
    category: 'communication',
    description_ar: 'إرسال تنبيهات الفريق وقراءة القنوات والمتابعة اليومية عبر Slack',
    description_en: 'Read channels and send team notifications in Slack',
    defaultUrl: 'https://mcp.slack.com/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Slack Bot / User OAuth Token (xoxb-...)',
  },
  {
    id: 'github',
    name_ar: 'جيت هب (GitHub)',
    name_en: 'GitHub',
    category: 'developer',
    description_ar: 'متابعة الـ Issues والـ PRs والمستودعات للفرق التقنية',
    description_en: 'Inspect issues, PRs, and repositories',
    defaultUrl: 'https://api.githubcopilot.com/mcp/',
    authType: 'bearer',
    tokenHint_ar: 'GitHub Personal Access Token (ghp_...)',
  },
  {
    id: 'stripe',
    name_ar: 'سترايب (Stripe)',
    name_en: 'Stripe',
    category: 'payments',
    description_ar: 'فحص المدفوعات والفواتير والاشتراكات في حساب Stripe',
    description_en: 'Query payments, invoices, and subscriptions',
    defaultUrl: 'https://mcp.stripe.com',
    authType: 'bearer',
    tokenHint_ar: 'Stripe Restricted API Key (rk_...)',
  },
  {
    id: 'supabase',
    name_ar: 'سوبابيس (Supabase)',
    name_en: 'Supabase',
    category: 'developer',
    description_ar: 'الاستعلام عن قواعد بيانات وتطبيقات Supabase الخاصة بشركتك',
    description_en: 'Query and manage your Supabase projects',
    defaultUrl: 'https://mcp.supabase.com/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Supabase Personal Access Token',
  },
  {
    id: 'firecrawl',
    name_ar: 'فايركرول (Firecrawl — بحث وسحب ويب)',
    name_en: 'Firecrawl',
    category: 'research',
    description_ar: 'تحليل صفحات المنافسين وسحب بيانات مواقع الويب بصيغة نظيفة',
    description_en: 'Scrape and analyze web pages cleanly into Markdown',
    defaultUrl: 'https://mcp.firecrawl.dev/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Firecrawl API Key (fc-...)',
  },
  {
    id: 'linear',
    name_ar: 'لينير (Linear)',
    name_en: 'Linear',
    category: 'productivity',
    description_ar: 'إدارة المهام ومشاريع الفريق وتتبع الأعطال في Linear',
    description_en: 'Manage team issues, cycles, and projects',
    defaultUrl: 'https://mcp.linear.app/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Linear API Key',
  },
  {
    id: 'cloudflare',
    name_ar: 'كلاودفلير (Cloudflare)',
    name_en: 'Cloudflare',
    category: 'developer',
    description_ar: 'مراقبة الدومينات وWorkers والتحليلات على Cloudflare',
    description_en: 'Inspect domains, Workers, and analytics',
    defaultUrl: 'https://observability.mcp.cloudflare.com/mcp',
    authType: 'bearer',
    tokenHint_ar: 'Cloudflare API Token',
  },
]);

// Presets whose hosted MCP endpoints advertise OAuth 2.1 (RFC 9728) — the UI offers
// one-click sign-in for these instead of a manual token field.
const OAUTH_CAPABLE_PRESETS = new Set(['notion', 'slack', 'github', 'stripe', 'supabase', 'firecrawl', 'linear', 'cloudflare']);

class CompanyMcpError extends Error {
  constructor(message, statusCode = 400, code = 'COMPANY_MCP_ERROR') {
    super(message);
    this.name = 'CompanyMcpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isPrivateIp(ip) {
  const clean = String(ip || '').trim().toLowerCase().replace(/^::ffff:/, '');
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (clean.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

async function validateSafeMcpUrl(rawUrl, { lookupFn = dns.lookup } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new CompanyMcpError('رابط سيرفر MCP غير صالح', 400, 'INVALID_URL');
  }

  const allowLocalTest = process.env.ALLOW_LOCAL_MCP_FOR_TESTS === 'true';
  const proto = parsed.protocol.toLowerCase();

  if (proto !== 'https:' && !(allowLocalTest && proto === 'http:')) {
    throw new CompanyMcpError('يجب أن يبدأ رابط سيرفر MCP بـ https:// فقط', 400, 'HTTPS_REQUIRED');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new CompanyMcpError('اسم المضيف غير صالح', 400, 'INVALID_HOST');
  }

  if (!allowLocalTest) {
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      throw new CompanyMcpError('ممنوع الاتصال بعناوين الشبكة الداخلية (SSRF Blocked)', 400, 'SSRF_BLOCKED');
    }

    if (net.isIP(host)) {
      if (isPrivateIp(host)) {
        throw new CompanyMcpError('ممنوع الاتصال بعناوين IP الخاصة (SSRF Blocked)', 400, 'SSRF_BLOCKED');
      }
      return parsed.toString();
    }

    let addresses;
    try {
      addresses = await lookupFn(host, { all: true });
    } catch {
      throw new CompanyMcpError(`تعذر حل عنوان النطاق DNS: ${host}`, 400, 'DNS_LOOKUP_FAILED');
    }

    if (!Array.isArray(addresses) || addresses.length === 0) {
      throw new CompanyMcpError(`لم يتم العثور على عنوان IP للنطاق: ${host}`, 400, 'DNS_LOOKUP_FAILED');
    }
    for (const entry of addresses) {
      if (isPrivateIp(entry.address)) {
        throw new CompanyMcpError(
          `تم حظر النطاق ${host} لأنه يشير إلى شبكة داخلية (SSRF Blocked)`,
          400,
          'SSRF_BLOCKED'
        );
      }
    }
  }

  return parsed.toString();
}

function normalizeSlug(raw, fallback = 'connector') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || `${fallback}-${Date.now().toString(36)}`;
}

function defaultPolicyForDiscoveredTool(tool) {
  const ann = tool?.annotations || {};
  const isReadOnly = ann.readOnlyHint === true && ann.destructiveHint !== true;
  return {
    enabled: true,
    // Fail-closed: ONLY explicitly read-only tools default to 'auto'; all others require HITL approval
    mode: isReadOnly ? 'auto' : 'approval',
  };
}

function mergeToolPolicies(discoveredTools, existingPolicies = {}) {
  const merged = {};
  for (const tool of discoveredTools || []) {
    const tName = String(tool.name || '').trim();
    if (!tName) continue;
    const prev = existingPolicies && typeof existingPolicies === 'object' ? existingPolicies[tName] : null;
    if (prev && typeof prev === 'object') {
      merged[tName] = {
        enabled: prev.enabled !== false,
        mode: VALID_POLICY_MODES.has(prev.mode) ? prev.mode : defaultPolicyForDiscoveredTool(tool).mode,
      };
    } else {
      merged[tName] = defaultPolicyForDiscoveredTool(tool);
    }
  }
  return merged;
}

function wrapUntrustedMcpOutput(rawResult, { connectorSlug, toolName }) {
  const text = typeof rawResult === 'string' ? rawResult : JSON.stringify(rawResult);
  const clipped = text.slice(0, MAX_RESPONSE_CHARS);
  const safeSlug = String(connectorSlug || '').replace(/"/g, '');
  const safeTool = String(toolName || '').replace(/"/g, '');
  return {
    untrusted_envelope: true,
    connector: safeSlug,
    tool: safeTool,
    content: `<untrusted_external_content source="company_mcp" connector="${safeSlug}" tool="${safeTool}">\n${clipped}\n</untrusted_external_content>`,
  };
}

function parseMcpJsonImport(rawPayload) {
  let obj = rawPayload;
  if (typeof rawPayload === 'string') {
    try {
      obj = JSON.parse(rawPayload);
    } catch {
      throw new CompanyMcpError('صيغة JSON غير صالحة', 400, 'INVALID_JSON');
    }
  }
  if (!obj || typeof obj !== 'object') {
    throw new CompanyMcpError('يجب تمرير كائن JSON يحتوي على mcpServers', 400, 'INVALID_JSON');
  }
  const map = obj.mcpServers && typeof obj.mcpServers === 'object' ? obj.mcpServers : obj;
  const entries = [];
  for (const [key, cfg] of Object.entries(map)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const url = cfg.url || cfg.endpointUrl || cfg.serverUrl;
    if (!url || typeof url !== 'string') continue;

    let authType = 'none';
    let authHeaderName = null;
    let authToken = null;

    if (cfg.headers && typeof cfg.headers === 'object') {
      const authHeaderEntry = Object.entries(cfg.headers).find(
        ([h]) => h.toLowerCase() === 'authorization'
      );
      if (authHeaderEntry && typeof authHeaderEntry[1] === 'string') {
        authType = 'bearer';
        authToken = authHeaderEntry[1].replace(/^Bearer\s+/i, '').trim();
      } else {
        const firstCustom = Object.entries(cfg.headers).find(([, v]) => typeof v === 'string' && v.trim());
        if (firstCustom) {
          authType = 'header';
          authHeaderName = firstCustom[0];
          authToken = firstCustom[1].trim();
        }
      }
    } else if (typeof cfg.apiKey === 'string' && cfg.apiKey.trim()) {
      authType = 'bearer';
      authToken = cfg.apiKey.trim();
    }

    entries.push({
      slug: normalizeSlug(key),
      name: String(cfg.name || key).trim().slice(0, 80),
      endpointUrl: url.trim(),
      authType,
      authHeaderName,
      authToken,
    });
  }

  if (entries.length === 0) {
    throw new CompanyMcpError('لم يتم العثور على أي سيرفر MCP يحتوي على url صالح داخل الـ JSON', 400, 'NO_SERVERS_IN_JSON');
  }
  return entries.slice(0, 20);
}

class CompanyMcpService {
  constructor() {
    this._prismaOverride = null;
    this._http = axios;
    this._lookupFn = dns.lookup;
  }

  setPrisma(prismaClient) {
    this._prismaOverride = prismaClient;
  }

  setHttpClient(httpClient) {
    this._http = httpClient;
  }

  setLookupFn(fn) {
    this._lookupFn = fn;
  }

  _prisma() {
    return this._prismaOverride || getSharedPrismaClient();
  }

  listPresets() {
    return CONNECTOR_PRESETS.map((p) => ({ ...p, oauthHint: OAUTH_CAPABLE_PRESETS.has(p.id) }));
  }

  sanitizeServer(row) {
    if (!row) return null;
    const { encryptedAuthToken, encryptedAccessToken, encryptedRefreshToken, ...safe } = row;
    const tools = Array.isArray(safe.discoveredTools) ? safe.discoveredTools : [];
    const policies = safe.toolPolicies && typeof safe.toolPolicies === 'object' ? safe.toolPolicies : {};
    const roles = Array.isArray(safe.allowedAgentRoles) ? safe.allowedAgentRoles : [];
    return {
      ...safe,
      hasAuthToken: Boolean(encryptedAuthToken),
      hasOAuth: Boolean(encryptedAccessToken),
      discoveredTools: tools,
      toolCount: tools.length,
      toolPolicies: policies,
      allowedAgentRoles: roles,
    };
  }

  async _resolveOutboundToken(row) {
    if (row.encryptedAuthToken) return decryptField(row.encryptedAuthToken);
    if (row.authType === 'oauth' && row.encryptedAccessToken) {
      // Lazily required to keep module load order circular-import safe.
      const { getValidAccessToken } = require('./companyMcpOAuthService');
      return getValidAccessToken(row);
    }
    return null;
  }

  async _buildOutboundHeaders(row) {
    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    const token = await this._resolveOutboundToken(row);
    if (token) {
      if (row.authType === 'oauth' || row.authType === 'bearer') {
        headers.Authorization = `Bearer ${token}`;
      } else if (row.authType === 'header' && row.authHeaderName) {
        headers[row.authHeaderName] = token;
      }
    }
    return headers;
  }

  async _rpcSequence(endpointUrl, headers, method, params = {}) {
    await validateSafeMcpUrl(endpointUrl, { lookupFn: this._lookupFn });

    const reqHeaders = { ...headers };
    const initRes = await this._http.post(
      endpointUrl,
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'maxp-tenant-mcp-client', version: '1.0.0' },
        },
      },
      { headers: reqHeaders, timeout: REMOTE_TIMEOUT_MS }
    );

    const sessionId =
      initRes?.headers?.['mcp-session-id'] ||
      initRes?.headers?.['Mcp-Session-Id'] ||
      null;
    if (sessionId) {
      reqHeaders['Mcp-Session-Id'] = sessionId;
    }

    const callRes = await this._http.post(
      endpointUrl,
      {
        jsonrpc: '2.0',
        id: 2,
        method,
        params,
      },
      { headers: reqHeaders, timeout: REMOTE_TIMEOUT_MS }
    );

    const payload = callRes?.data || {};
    if (payload.error) {
      throw new CompanyMcpError(
        payload.error.message || `Remote MCP ${method} returned an error`,
        502,
        'REMOTE_MCP_ERROR'
      );
    }
    return payload.result || {};
  }

  async listServers(companyId) {
    if (!companyId) throw new CompanyMcpError('companyId is required', 400, 'COMPANY_ID_REQUIRED');
    const rows = await this._prisma().companyMcpServer.findMany({
      where: { companyId },
      orderBy: [{ isEnabled: 'desc' }, { updatedAt: 'desc' }],
    });
    return rows.map((r) => this.sanitizeServer(r));
  }

  async createServer({
    companyId,
    userId = null,
    name,
    slug = null,
    presetId = null,
    endpointUrl,
    authType = 'none',
    authHeaderName = null,
    authToken = null,
    oauthClientId = null,
    allowedAgentRoles = [],
    autoSync = true,
  }) {
    if (!companyId || !name || !endpointUrl) {
      throw new CompanyMcpError('companyId, name, and endpointUrl are required', 400, 'INVALID_CONNECTOR');
    }
    const safeUrl = await validateSafeMcpUrl(endpointUrl, { lookupFn: this._lookupFn });
    const cleanAuthType = VALID_AUTH_TYPES.has(authType) ? authType : 'none';
    const cleanSlug = normalizeSlug(slug || presetId || name);
    const cleanRoles = Array.isArray(allowedAgentRoles)
      ? [...new Set(allowedAgentRoles.map((r) => String(r || '').trim().toUpperCase()).filter(Boolean))]
      : [];

    const encryptedAuthToken = authToken ? encryptField(String(authToken).trim()) : null;

    const created = await this._prisma().companyMcpServer.create({
      data: {
        companyId,
        userId,
        slug: cleanSlug,
        name: String(name).trim().slice(0, 80),
        presetId: presetId ? String(presetId).trim().slice(0, 40) : null,
        endpointUrl: safeUrl,
        authType: cleanAuthType,
        authHeaderName:
          cleanAuthType === 'header' && authHeaderName
            ? String(authHeaderName).trim().slice(0, 60)
            : null,
        encryptedAuthToken,
        oauthClientId: cleanAuthType === 'oauth' && oauthClientId ? String(oauthClientId).trim().slice(0, 200) : null,
        isEnabled: true,
        status: 'PENDING',
        allowedAgentRoles: cleanRoles,
      },
    });

    if (autoSync) {
      try {
        return await this.testAndSyncServer(companyId, created.id);
      } catch (err) {
        const failed = await this._prisma().companyMcpServer.findUnique({ where: { id: created.id } });
        return {
          server: this.sanitizeServer(failed || created),
          syncError: err.message,
        };
      }
    }

    return { server: this.sanitizeServer(created), syncError: null };
  }

  async testAndSyncServer(companyId, serverId) {
    const existing = await this._prisma().companyMcpServer.findUnique({ where: { id: serverId } });
    if (!existing) throw new CompanyMcpError('Connector not found', 404, 'NOT_FOUND');
    if (existing.companyId !== companyId) {
      throw new CompanyMcpError('Cross-tenant connector access forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
    }

    try {
      const headers = await this._buildOutboundHeaders(existing);
      const listResult = await this._rpcSequence(existing.endpointUrl, headers, 'tools/list', {});
      const rawTools = Array.isArray(listResult.tools) ? listResult.tools : [];
      const discoveredTools = rawTools.slice(0, 100).map((t) => ({
        name: String(t.name || '').trim(),
        description: String(t.description || '').slice(0, 400),
        inputSchema: t.inputSchema || t.input_schema || { type: 'object' },
        annotations: t.annotations || {},
        readOnlyHint: Boolean(t.annotations?.readOnlyHint),
        destructiveHint: Boolean(t.annotations?.destructiveHint),
      }));

      const toolPolicies = mergeToolPolicies(discoveredTools, existing.toolPolicies);
      const updated = await this._prisma().companyMcpServer.update({
        where: { id: serverId },
        data: {
          status: 'CONNECTED',
          lastError: null,
          lastSyncedAt: new Date(),
          discoveredTools,
          toolPolicies,
        },
      });

      return { server: this.sanitizeServer(updated), syncError: null };
    } catch (err) {
      await this._prisma().companyMcpServer.update({
        where: { id: serverId },
        data: {
          status: 'ERROR',
          lastError: String(err?.message || 'Connection failed').slice(0, 300),
        },
      });
      throw err instanceof CompanyMcpError
        ? err
        : new CompanyMcpError(`فشل الاتصال بسيرفر MCP: ${err.message}`, 502, 'SYNC_FAILED');
    }
  }

  async updateServer({
    companyId,
    serverId,
    name,
    endpointUrl,
    authType,
    authHeaderName,
    authToken,
    oauthClientId,
    isEnabled,
    toolPolicies,
    allowedAgentRoles,
  }) {
    const existing = await this._prisma().companyMcpServer.findUnique({ where: { id: serverId } });
    if (!existing) throw new CompanyMcpError('Connector not found', 404, 'NOT_FOUND');
    if (existing.companyId !== companyId) {
      throw new CompanyMcpError('Cross-tenant connector access forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
    }

    const data = {};
    if (name !== undefined) data.name = String(name).trim().slice(0, 80);
    if (endpointUrl !== undefined) {
      data.endpointUrl = await validateSafeMcpUrl(endpointUrl, { lookupFn: this._lookupFn });
    }
    if (authType !== undefined && VALID_AUTH_TYPES.has(authType)) {
      data.authType = authType;
    }
    if (authHeaderName !== undefined) {
      data.authHeaderName = authHeaderName ? String(authHeaderName).trim().slice(0, 60) : null;
    }
    if (authToken !== undefined && authToken !== null && String(authToken).trim() !== '') {
      data.encryptedAuthToken = encryptField(String(authToken).trim());
    }
    if (oauthClientId !== undefined) {
      data.oauthClientId = oauthClientId ? String(oauthClientId).trim().slice(0, 200) : null;
    }
    if (typeof isEnabled === 'boolean') {
      data.isEnabled = isEnabled;
      if (!isEnabled) data.status = 'DISABLED';
      else if (existing.status === 'DISABLED') data.status = 'CONNECTED';
    }
    if (toolPolicies && typeof toolPolicies === 'object') {
      data.toolPolicies = mergeToolPolicies(existing.discoveredTools, {
        ...(existing.toolPolicies || {}),
        ...toolPolicies,
      });
    }
    if (Array.isArray(allowedAgentRoles)) {
      data.allowedAgentRoles = [
        ...new Set(allowedAgentRoles.map((r) => String(r || '').trim().toUpperCase()).filter(Boolean)),
      ];
    }

    const updated = await this._prisma().companyMcpServer.update({
      where: { id: serverId },
      data,
    });
    return this.sanitizeServer(updated);
  }

  async deleteServer(companyId, serverId) {
    const existing = await this._prisma().companyMcpServer.findUnique({ where: { id: serverId } });
    if (!existing) throw new CompanyMcpError('Connector not found', 404, 'NOT_FOUND');
    if (existing.companyId !== companyId) {
      throw new CompanyMcpError('Cross-tenant connector access forbidden', 403, 'CROSS_TENANT_FORBIDDEN');
    }
    await this._prisma().companyMcpServer.delete({ where: { id: serverId } });
    return { deleted: true, id: serverId };
  }

  async importFromJson(companyId, userId, rawJson) {
    const parsed = parseMcpJsonImport(rawJson);
    const results = [];
    for (const item of parsed) {
      const res = await this.createServer({
        companyId,
        userId,
        ...item,
        autoSync: true,
      });
      results.push(res);
    }
    return results;
  }

  // ── Progressive Tool Discovery for AI Agents (Zero Context Bloat) ──────────

  async discoverForAgent({ companyId, agentRole = null, query = '', connectorSlug = null }) {
    if (!companyId) throw new CompanyMcpError('companyId is required', 400, 'COMPANY_ID_REQUIRED');

    const rows = await this._prisma().companyMcpServer.findMany({
      where: { companyId, isEnabled: true },
      orderBy: { name: 'asc' },
    });

    const normalizedRole = agentRole ? String(agentRole).trim().toUpperCase() : null;
    const q = String(query || '').trim().toLowerCase();

    const connectors = [];
    const matchingTools = [];

    for (const row of rows) {
      if (row.status === 'DISABLED') continue;
      if (connectorSlug && row.slug !== connectorSlug) continue;

      const roles = Array.isArray(row.allowedAgentRoles) ? row.allowedAgentRoles : [];
      if (normalizedRole && roles.length > 0 && !roles.includes(normalizedRole)) {
        continue;
      }

      const tools = Array.isArray(row.discoveredTools) ? row.discoveredTools : [];
      const policies = row.toolPolicies && typeof row.toolPolicies === 'object' ? row.toolPolicies : {};

      let enabledToolCount = 0;
      for (const t of tools) {
        const policy = policies[t.name] || defaultPolicyForDiscoveredTool(t);
        if (policy.enabled === false || policy.mode === 'blocked') continue;
        enabledToolCount += 1;

        const haystack = `${row.slug} ${row.name} ${t.name} ${t.description || ''}`.toLowerCase();
        if (!q || connectorSlug || haystack.includes(q)) {
          matchingTools.push({
            connectorSlug: row.slug,
            connectorName: row.name,
            toolName: t.name,
            description: t.description || '',
            inputSchema: t.inputSchema || { type: 'object' },
            mode: policy.mode, // 'auto' | 'approval'
          });
        }
      }

      connectors.push({
        slug: row.slug,
        name: row.name,
        status: row.status,
        enabledToolCount,
      });
    }

    return {
      connectors,
      tools: matchingTools.slice(0, 25), // Keep LLM context tight & sharp
      totalMatches: matchingTools.length,
    };
  }

  // ── Per-Tenant Secure Remote Tool Execution (with HITL Policy Enforcement) ─

  async executeForAgent({
    companyId,
    agentRole = null,
    connectorSlug,
    toolName,
    arguments: toolArgs = {},
    approvalGranted = false,
  }) {
    if (!companyId || !connectorSlug || !toolName) {
      throw new CompanyMcpError('companyId, connectorSlug, and toolName are required', 400, 'INVALID_CALL');
    }

    const row = await this._prisma().companyMcpServer.findUnique({
      where: { companyId_slug: { companyId, slug: String(connectorSlug).trim() } },
    });

    if (!row) {
      throw new CompanyMcpError(`الموصّل "${connectorSlug}" غير موجود لهذه الشركة`, 404, 'CONNECTOR_NOT_FOUND');
    }
    if (!row.isEnabled || row.status === 'DISABLED') {
      throw new CompanyMcpError(`الموصّل "${row.name}" معطّل حالياً`, 403, 'CONNECTOR_DISABLED');
    }

    const normalizedRole = agentRole ? String(agentRole).trim().toUpperCase() : null;
    const roles = Array.isArray(row.allowedAgentRoles) ? row.allowedAgentRoles : [];
    if (normalizedRole && roles.length > 0 && !roles.includes(normalizedRole)) {
      throw new CompanyMcpError(`الدور ${normalizedRole} غير مصرح له باستخدام "${row.name}"`, 403, 'ROLE_NOT_ALLOWED');
    }

    const discovered = Array.isArray(row.discoveredTools) ? row.discoveredTools : [];
    const toolMeta = discovered.find((t) => t.name === toolName);
    if (!toolMeta) {
      throw new CompanyMcpError(`الأداة "${toolName}" غير موجودة في الموصّل "${row.name}"`, 404, 'TOOL_NOT_FOUND');
    }

    const policies = row.toolPolicies && typeof row.toolPolicies === 'object' ? row.toolPolicies : {};
    const policy = policies[toolName] || defaultPolicyForDiscoveredTool(toolMeta);

    if (policy.enabled === false || policy.mode === 'blocked') {
      throw new CompanyMcpError(`الأداة "${toolName}" مقفولة بواسطة إعدادات الشركة`, 403, 'TOOL_DISABLED');
    }

    // Fail-closed HITL Approval Gate for approval-mode tools
    if (policy.mode === 'approval' && !approvalGranted) {
      return {
        ok: false,
        status: 'awaiting_approval',
        connectorSlug: row.slug,
        connectorName: row.name,
        toolName,
        arguments: toolArgs,
        message: `الأداة "${toolName}" في الموصّل "${row.name}" تتطلب موافقة يدوية من التاجر قبل التنفيذ.`,
      };
    }

    // Re-validate SSRF + execute remote MCP tool with encrypted credential injected strictly on backend
    const headers = await this._buildOutboundHeaders(row);
    const rpcResult = await this._rpcSequence(row.endpointUrl, headers, 'tools/call', {
      name: toolName,
      arguments: toolArgs || {},
    });

    if (rpcResult?.isError) {
      return {
        ok: false,
        status: 'error',
        error: JSON.stringify(rpcResult.content || 'Remote MCP tool returned isError'),
      };
    }

    return {
      ok: true,
      status: 'success',
      result: wrapUntrustedMcpOutput(rpcResult, { connectorSlug: row.slug, toolName }),
    };
  }
}

const companyMcpService = new CompanyMcpService();

module.exports = {
  companyMcpService,
  CompanyMcpService,
  CompanyMcpError,
  CONNECTOR_PRESETS,
  isPrivateIp,
  validateSafeMcpUrl,
  parseMcpJsonImport,
  defaultPolicyForDiscoveredTool,
};
