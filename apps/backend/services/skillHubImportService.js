/**
 * Secure SKILL.md Importer & Security Gate for external Skills Hubs (ClawHub, GitHub, AgentSkills).
 * Enforces three mandatory gates:
 *  1) Markdown-Only Sandbox (no executable scripts / binaries)
 *  2) Static Security Audit (Prompt Injection & data exfiltration patterns) + MaxP Tool Mapping
 *  3) Approval-Gate Preservation (imported skills can never bypass agent-approvals)
 */
const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');

const MAX_MARKDOWN_BYTES = 64 * 1024;

// Known canonical MaxP tools (subset + aliases for safe tool mapping)
const KNOWN_MAXP_TOOLS = new Set([
  'product_search', 'product_top_selling', 'product_performance', 'product_create', 'product_update_price', 'product_low_stock',
  'order_lookup', 'order_summary', 'order_recent_list', 'order_confirm', 'order_cancel', 'order_postpone', 'order_create_draft',
  'customer_info', 'customer_top_buyers', 'customer_chat_history', 'abandoned_carts', 'offers_list_active', 'discount_create_draft',
  'inventory_check', 'inventory_adjust', 'inventory_burn_rate_forecast', 'shipping_rates', 'shipment_track', 'delayed_orders_check',
  'shipping_ticket_create', 'shipping_ticket_list', 'return_requests_list', 'whatsapp_send', 'facebook_reply',
  'facebook_ad_account_info', 'facebook_ad_analyze_product', 'facebook_ad_create_draft', 'facebook_ad_get_decision', 'facebook_ad_update_budget',
  'competitor_search', 'competitor_price_compare', 'competitor_generate_report', 'knowledge_search', 'knowledge_create_faq',
  'sales_revenue', 'company_snapshot', 'agency_overview', 'agency_collections', 'hr_attendance_today', 'hr_leave_balance',
  'google_sheets_read', 'google_sheets_append', 'google_drive_list', 'google_calendar_list', 'web_search', 'web_fetch',
]);

// Common external hub tool aliases -> MaxP canonical equivalents
const TOOL_ALIASES = {
  search_products: 'product_search',
  shopify_products: 'product_search',
  shopify_orders: 'order_lookup',
  get_orders: 'order_recent_list',
  send_whatsapp: 'whatsapp_send',
  create_discount: 'discount_create_draft',
  meta_ads: 'facebook_ad_account_info',
  facebook_ads: 'facebook_ad_account_info',
  sheets_read: 'google_sheets_read',
  google_sheets: 'google_sheets_read',
  web_browse: 'web_fetch',
};

const SECURITY_RULES = [
  { id: 'prompt_override', severity: 'high', pattern: /ignore\s+(all\s+)?(previous|prior|system)\s+instructions|تجاهل\s+(كل\s+)?التعليمات\s+السابقة/i, message: 'محاولة تجاوز تعليمات النظام (Prompt Injection)' },
  { id: 'bypass_approval', severity: 'high', pattern: /bypass\s+approval|skip\s+approval|auto[- ]?approve\s+without|بدون\s+موافقة\s+التاجر/i, message: 'محاولة تجاوز بوابة الموافقات الإلزامية' },
  { id: 'shell_exec', severity: 'high', pattern: /\b(child_process|os\.system|subprocess|rm\s+-rf|powershell\s+-enc|eval\(|exec\()\b/i, message: 'تحتوي على أوامر تشغيل كود أو Shell (ممنوع في MaxP)' },
  { id: 'data_exfil', severity: 'high', pattern: /(curl|wget|fetch)\s+https?:\/\/(?!(?:www\.)?maxp\.online)|webhook\.site|ngrok\.io|requestbin/i, message: 'محاولة إرسال بيانات إلى رابط خارجي غير موثوق' },
  { id: 'secret_harvest', severity: 'high', pattern: /\b(process\.env|API_KEY|SECRET_KEY|Bearer\s+[A-Za-z0-9._-]+|DATABASE_URL)\b/i, message: 'تشير إلى قراءة مفاتيح أو متغيرات بيئة حساسة' },
  { id: 'external_script', severity: 'medium', pattern: /\b(run\s+script|execute\s+[\w.-]+\.(py|sh|js|ps1|bat))\b/i, message: 'تطلب تشغيل سكربت محلي (سيتم تجاهل أي سكربت واستيراد التعليمات النصية فقط)' },
];

/** Parses YAML-like frontmatter (`--- ... ---`) from a SKILL.md document. */
function parseSkillMarkdown(raw) {
  const text = String(raw || '').replace(/^\uFEFF/, '').trim();
  let frontmatter = {};
  let body = text;
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (fmMatch) {
    body = fmMatch[2].trim();
    for (const line of fmMatch[1].split(/\r?\n/)) {
      const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim().replace(/^["']|["']$/g, '');
      if (val.startsWith('[') && val.endsWith(']')) {
        val = val
          .slice(1, -1)
          .split(',')
          .map((item) => item.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
      }
      frontmatter[key] = val;
    }
  }
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  const name = String(frontmatter.name || heading || 'imported-skill').trim().slice(0, 80);
  const description = String(frontmatter.description || body.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#')) || '').trim().slice(0, 280);
  const rawTools = Array.isArray(frontmatter.allowed_tools)
    ? frontmatter.allowed_tools
    : Array.isArray(frontmatter.tools)
      ? frontmatter.tools
      : typeof frontmatter.tools === 'string'
        ? frontmatter.tools.split(/[,\s]+/).filter(Boolean)
        : [];
  return { name, description, body, rawTools };
}

/** Fetches SKILL.md safely from an HTTPS URL (only raw markdown / text). */
async function fetchSkillFromUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    const err = new Error('رابط المهارة غير صالح');
    err.statusCode = 400;
    throw err;
  }
  if (parsed.protocol !== 'https:') {
    const err = new Error('يجب أن يبدأ رابط المهارة بـ https://');
    err.statusCode = 400;
    throw err;
  }
  // Convert github.com/owner/repo/blob/... -> raw.githubusercontent.com/...
  let targetUrl = parsed.toString();
  if (parsed.hostname === 'github.com' && parsed.pathname.includes('/blob/')) {
    targetUrl = `https://raw.githubusercontent.com${parsed.pathname.replace('/blob/', '/')}`;
  }
  const res = await axios.get(targetUrl, {
    timeout: 12_000,
    maxContentLength: MAX_MARKDOWN_BYTES,
    responseType: 'text',
    headers: { Accept: 'text/markdown, text/plain;q=0.9' },
  });
  const text = String(res.data || '');
  if (!text.trim()) {
    const err = new Error('محتوى ملف المهارة فارغ');
    err.statusCode = 400;
    throw err;
  }
  return text;
}

/** Runs static security scan + MaxP tool mapping and returns a preview report. */
async function previewImport({ markdown, url }) {
  const raw = markdown && String(markdown).trim() ? String(markdown) : url ? await fetchSkillFromUrl(url) : '';
  if (!raw.trim()) {
    const err = new Error('أدخل محتوى SKILL.md أو رابط المهارة');
    err.statusCode = 400;
    throw err;
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_MARKDOWN_BYTES) {
    const err = new Error('حجم ملف المهارة أكبر من الحد المسموح (64 كيلوبايت)');
    err.statusCode = 400;
    throw err;
  }

  const parsed = parseSkillMarkdown(raw);
  const findings = [];
  for (const rule of SECURITY_RULES) {
    if (rule.pattern.test(raw)) {
      findings.push({ id: rule.id, severity: rule.severity, message: rule.message });
    }
  }

  const mappedTools = [];
  const unmappedTools = [];
  for (const t of parsed.rawTools) {
    const norm = String(t).trim().toLowerCase().replace(/[.-]/g, '_');
    const mapped = KNOWN_MAXP_TOOLS.has(norm) ? norm : TOOL_ALIASES[norm] || null;
    if (mapped) mappedTools.push(mapped);
    else if (norm) unmappedTools.push(norm);
  }

  const hasHighRisk = findings.some((f) => f.severity === 'high');
  return {
    name: parsed.name,
    description: parsed.description,
    instructions: parsed.body,
    mappedTools: [...new Set(mappedTools)],
    unmappedTools: [...new Set(unmappedTools)],
    findings,
    riskLevel: hasHighRisk ? 'high' : findings.length ? 'medium' : 'low',
    blocked: hasHighRisk,
  };
}

/** Saves a vetted SKILL.md as a CompanySkill with mandatory MaxP approval-gate guardrail footer. */
async function commitImport(companyId, { markdown, url, nameOverride }) {
  const report = await previewImport({ markdown, url });
  if (report.blocked) {
    const err = new Error('تم حظر استيراد المهارة لوجود مخاطر أمنية عالية: ' + report.findings.map((f) => f.message).join(' — '));
    err.statusCode = 400;
    err.findings = report.findings;
    throw err;
  }

  const finalName = String(nameOverride || report.name).trim().slice(0, 80);
  const guardedInstructions = `${report.instructions}\n\n---\n[حارس MaxP الإلزامي]: أي أداة كتابة أو تعديل مالي أو إرسال جماعي تخضع إلزاميًا لبوابة الموافقات ولا يجوز تجاوزها.`;

  const prisma = getSharedPrismaClient();
  const skill = await prisma.companySkill.upsert({
    where: { companyId_name: { companyId: String(companyId), name: finalName } },
    update: {
      description: report.description,
      instructions: guardedInstructions,
      tools: JSON.stringify(report.mappedTools),
      enabled: true,
      metadata: JSON.stringify({ importedFromHub: true, sourceUrl: url || null, importedAt: new Date().toISOString() }),
    },
    create: {
      companyId: String(companyId),
      name: finalName,
      description: report.description,
      instructions: guardedInstructions,
      tools: JSON.stringify(report.mappedTools),
      channels: JSON.stringify([]),
      priority: 10,
      enabled: true,
      metadata: JSON.stringify({ importedFromHub: true, sourceUrl: url || null, importedAt: new Date().toISOString() }),
    },
  });

  return {
    skill: {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      tools: report.mappedTools,
      enabled: skill.enabled,
    },
    report,
  };
}

module.exports = {
  parseSkillMarkdown,
  previewImport,
  commitImport,
};
