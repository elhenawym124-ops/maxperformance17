/**
 * 📣 Dev updates WhatsApp digest — "إيه اللي تم جديد ومين عمله".
 *
 * يقرأ كوميتات الـ git من الشيكآوت المنشور، يجمّعها بالاسم (مين عملها)،
 * ويبعت رسالة واتساب واحدة لنفس أرقام إدارة المنصة.
 *
 * المستلمون: DEV_UPDATES_WHATSAPP_PHONES (CSV) ولو مش موجود → الرقم الافتراضي،
 * وبالإضافة لأرقام إدارة المنصة الحالية (WHATSAPP_ADMIN_PHONE / INCIDENT_ALERT_WHATSAPP_PHONE)
 * عشان الرقم القديم يفضل يستقبل.
 *
 * الإرسال: جلسة Baileys النشطة، وإلا أول جلسة CONNECTED في الـ DB (نفس مسار systemIncidentAlertService).
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const tenantContext = require('./tenantContext');

const DEFAULT_HOURS = 24;
const DEFAULT_PHONES = ['201555256213'];
const DEFAULT_REPO_URL = 'https://github.com/elhenawym124-ops/maxperformance17';
const GITHUB_OWNER = 'elhenawym124-ops';
const GITHUB_REPO = 'maxperformance17';
const MAX_COMMITS = 40;
const TIME_ZONE = 'Africa/Cairo';
const MAX_WHATSAPP_TEXT = 4096;
// Leave room for the repeated title/time/total header, part label and footer.
const DIGEST_PART_BUDGET = 3600;

function digitsOnly(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('00') ? digits.slice(2) : digits;
}

/**
 * أرقام الإرسال: DEV_UPDATES_WHATSAPP_PHONES (CSV) وإلا الرقم الافتراضي،
 * + أرقام إدارة المنصة الحالية عشان الرقم القديم يكمّل. بلا تكرار.
 */
function resolvePhones(env = process.env) {
  const configured = String(env.DEV_UPDATES_WHATSAPP_PHONES || '')
    .split(',')
    .map(digitsOnly)
    .filter(Boolean);
  const base = configured.length > 0 ? configured : DEFAULT_PHONES.slice();
  const legacy = [env.WHATSAPP_ADMIN_PHONE, env.INCIDENT_ALERT_WHATSAPP_PHONE]
    .map(digitsOnly)
    .filter(Boolean);

  const seen = new Set();
  const phones = [];
  for (const phone of [...base, ...legacy]) {
    if (seen.has(phone)) continue;
    seen.add(phone);
    phones.push(phone);
  }
  return phones;
}

function resolveRepoRoot({ startDir = __dirname, env = process.env } = {}) {
  const explicit = String(env.DEV_UPDATES_REPO_ROOT || '').trim();
  if (explicit) {
    const resolved = path.resolve(explicit);
    if (fs.existsSync(path.join(resolved, '.git'))) return resolved;
  }

  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function parseGitLog(output) {
  return String(output || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash = '', author = '', date = '', ...rest] = line.split('\x1f');
      return {
        hash: hash.trim(),
        author: author.trim() || 'غير معروف',
        date: date.trim(),
        subject: rest.join(' ').trim(),
      };
    })
    .filter((entry) => entry.subject);
}

function parseGitDate(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*([+-]\d{2})(\d{2})$/);
  if (!match) {
    const fallback = new Date(text);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const parsed = new Date(`${match[1]}T${match[2]}${match[3]}:${match[4]}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * لقطة الريكو اللي الـ CI بيولّدها قبل التغليف — الإنتاج بيتنشر كـ tarball بدون .git.
 */
function loadSnapshotCommits({ env = process.env } = {}) {
  const file =
    String(env.DEV_UPDATES_COMMITS_SNAPSHOT || '').trim() ||
    path.join(__dirname, '..', 'data', 'recent-commits.txt');
  if (!file || !fs.existsSync(file)) return null;
  try {
    return { file, commits: parseGitLog(fs.readFileSync(file, 'utf8')) };
  } catch (error) {
    return { file, commits: [], error: String(error?.message || error) };
  }
}

function withinWindow(dateText, since, until) {
  const parsed = parseGitDate(dateText);
  if (!parsed) return true;
  return parsed.getTime() >= since.getTime() && parsed.getTime() <= until.getTime();
}

/**
 * الإنتاج بيتنشر كـ tarball بدون .git → المصدر الأساسي هناك GitHub API (الريبو public).
 * التوكن اختياري: DEV_UPDATES_GITHUB_TOKEN / GITHUB_TOKEN (يرفع الـ rate limit).
 */
async function collectCommitsFromGitHub({
  sinceHours = DEFAULT_HOURS,
  now = new Date(),
  env = process.env,
  fetchImpl = globalThis.fetch,
  owner = GITHUB_OWNER,
  repo = GITHUB_REPO,
  perPage = 100,
  maxPages = 5,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    return { ok: false, reason: 'no_fetch', commits: [] };
  }

  const since = new Date(now.getTime() - sinceHours * 60 * 60 * 1000);
  const token = env.DEV_UPDATES_GITHUB_TOKEN || env.GITHUB_TOKEN || env.GH_TOKEN || '';
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'maxp-dev-updates-digest',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const commits = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const url =
      `https://api.github.com/repos/${owner}/${repo}/commits` +
      `?per_page=${perPage}&page=${page}&since=${encodeURIComponent(since.toISOString())}` +
      `&until=${encodeURIComponent(now.toISOString())}`;

    let response;
    try {
      response = await fetchImpl(url, { headers });
    } catch (error) {
      return { ok: false, reason: 'github_unreachable', error: String(error?.message || error), commits };
    }

    if (!response.ok) {
      return { ok: false, reason: `github_http_${response.status}`, commits };
    }

    const batch = await response.json();
    if (!Array.isArray(batch) || batch.length === 0) break;

    for (const item of batch) {
      if (Array.isArray(item.parents) && item.parents.length > 1) continue; // merge commit
      const subject = String(item?.commit?.message || '').split('\n')[0].trim();
      if (!subject) continue;
      commits.push({
        hash: String(item.sha || '').slice(0, 9),
        author: item?.commit?.author?.name || item?.author?.login || 'غير معروف',
        date: item?.commit?.author?.date || '',
        subject,
      });
    }

    if (batch.length < perPage) break;
  }

  return { ok: true, source: 'github', commits, repoUrl: `https://github.com/${owner}/${repo}` };
}

/**
 * git (محلي/سيرفر فيه .git) → لقطة CI → GitHub API.
 */
async function collectCommitsAsync(options = {}) {
  const local = collectCommits(options);
  if (local.ok) return local;

  const remote = await collectCommitsFromGitHub(options);
  if (remote.ok) return { ...remote, gitError: local.error || null };
  return local;
}

function collectCommits({ repoRoot = null, sinceHours = DEFAULT_HOURS, now = new Date(), env = process.env } = {}) {
  const root = repoRoot || resolveRepoRoot({ env });
  const since = new Date(now.getTime() - sinceHours * 60 * 60 * 1000);
  let gitError = null;

  if (root) {
    try {
      const output = execFileSync(
        'git',
        [
          'log',
          `--since=${since.toISOString()}`,
          `--until=${now.toISOString()}`,
          '--no-merges',
          '--date=iso-local',
          '--pretty=format:%h%x1f%an%x1f%ad%x1f%s',
        ],
        { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
      );
      return { ok: true, source: 'git', repoRoot: root, commits: parseGitLog(output) };
    } catch (error) {
      gitError = String(error?.message || error).slice(0, 500);
    }
  }

  const snapshot = loadSnapshotCommits({ env });
  if (snapshot) {
    return {
      ok: true,
      source: 'snapshot',
      repoRoot: root,
      snapshotFile: snapshot.file,
      commits: snapshot.commits.filter((commit) => withinWindow(commit.date, since, now)),
      error: snapshot.error || gitError,
    };
  }

  return {
    ok: false,
    reason: root ? 'git_failed' : 'repo_not_found',
    error: gitError,
    repoRoot: root,
    commits: [],
  };
}

function formatStamp(date, timeZone = TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/**
 * نص الرسالة: إجمالي + كل شخص وعدد تحديثاته + سطر لكل تحديث.
 */
function formatDigest({
  commits = [],
  sinceHours = DEFAULT_HOURS,
  now = new Date(),
  timeZone = TIME_ZONE,
  max = MAX_COMMITS,
  repoUrl = DEFAULT_REPO_URL,
} = {}) {
  const total = commits.length;
  const from = new Date(now.getTime() - sinceHours * 60 * 60 * 1000);
  const lines = [
    `*تحديثات النظام — آخر ${sinceHours} ساعة*`,
    `من ${formatStamp(from, timeZone)} إلى ${formatStamp(now, timeZone)} (${timeZone})`,
    `إجمالي التحديثات: ${total}`,
  ];

  if (total === 0) {
    lines.push('', 'مفيش تحديثات جديدة في الفترة دي.');
  } else {
    const byAuthor = new Map();
    for (const commit of commits) {
      if (!byAuthor.has(commit.author)) byAuthor.set(commit.author, []);
      byAuthor.get(commit.author).push(commit);
    }

    let printed = 0;
    const ordered = [...byAuthor.entries()].sort((a, b) => b[1].length - a[1].length);
    for (const [author, list] of ordered) {
      if (printed >= max) break;
      lines.push('', `— *${author}* (${list.length})`);
      for (const commit of list) {
        if (printed >= max) break;
        lines.push(`• ${commit.subject} [${commit.hash}]`);
        printed += 1;
      }
    }
    if (printed < total) {
      lines.push('', `… و ${total - printed} تحديث كمان`);
    }
  }

  if (repoUrl) {
    lines.push('', repoUrl.replace(/\/$/, '') + '/commits/main');
  }

  return { text: lines.join('\n'), total, authors: new Set(commits.map((c) => c.author)).size };
}

/**
 * Meta Cloud rejects text messages longer than 4096 characters. Split long digests
 * on line boundaries instead of dropping updates; short digests stay byte-for-byte the same.
 */
function splitDigestMessage(text, limit = MAX_WHATSAPP_TEXT) {
  const raw = String(text || '');
  if (raw.length <= limit) return [raw];

  const lines = raw.split('\n');
  const header = lines.slice(0, 3);
  const body = lines.slice(3);
  while (body.length && body[body.length - 1].trim() === '') body.pop();
  let footer = '';
  if (body.length && /^https?:\/\//.test(body[body.length - 1].trim())) {
    footer = body.pop().trim();
  }
  while (body.length && body[0].trim() === '') body.shift();

  const budget = Math.min(DIGEST_PART_BUDGET, Math.max(200, limit - 320));
  const chunks = [];
  let current = [];
  let currentAuthor = null;

  const pushChunk = () => {
    while (current.length && current[current.length - 1] === '') current.pop();
    if (current.length) chunks.push(current);
    current = [];
  };

  for (const rawLine of body) {
    if (rawLine.trim() === '') {
      if (current.length && current[current.length - 1] !== '') current.push('');
      continue;
    }

    let line = rawLine.length > budget ? `${rawLine.slice(0, budget - 1)}…` : rawLine;
    const isAuthor = line.startsWith('— ');
    const isCommit = line.startsWith('• ');
    if (isAuthor) currentAuthor = line;

    const extra = (current.length ? 1 : 0) + line.length;
    if (current.length && current.join('\n').length + extra > budget) {
      pushChunk();
      if (isCommit && currentAuthor) current.push(currentAuthor);
    }
    if (isCommit && current.length === 0 && currentAuthor) current.push(currentAuthor);
    current.push(line);
  }
  pushChunk();

  if (!chunks.length) return [raw];
  return chunks.map((chunk, index) => {
    const partTitle = `${header[0]} (${index + 1}/${chunks.length})`;
    const partLines = [partTitle, ...header.slice(1), '', ...chunk];
    if (index === chunks.length - 1 && footer) partLines.push('', footer);
    return partLines.join('\n');
  });
}

/**
 * إرسال النص: جلسات Baileys المتصلة أولاً (نص حر بدون قوالب)، وإلا Meta Cloud.
 * `deps` للاختبار فقط — الافتراضي بيحمّل الخدمات الحقيقية.
 * بيتنفذ دائمًا خارج نطاق الشركة (bypass) لأن تنبيهات المنصة عابرة للتينانت.
 */
async function deliverText(options = {}) {
  return tenantContext.bypass(() => deliverTextUnscoped(options));
}

async function deliverTextUnscoped({ phone, text, deps = {} }) {
  const clean = digitsOnly(phone);
  if (!clean) return { phone, sent: false, reason: 'invalid_phone' };

  const errors = [];
  let sessions = deps.sessions || null;

  if (!sessions) {
    try {
      const getPrisma =
        deps.getPrisma || require('./sharedDatabase').getSharedPrismaClient;
      const prisma = getPrisma();
      sessions = await prisma.whatsAppSession.findMany({
        where: { status: 'CONNECTED' },
        orderBy: [{ lastConnectedAt: 'desc' }, { createdAt: 'desc' }],
        select: { id: true, provider: true },
      });
    } catch (error) {
      errors.push(`sessions:${String(error?.message || error).slice(0, 120)}`);
      sessions = [];
    }
  }

  if (!sessions.length) {
    return { phone: clean, sent: false, reason: 'no_active_session', errors };
  }

  const baileysSessions = sessions.filter((session) => String(session.provider || '').toUpperCase() !== 'META_CLOUD');
  const metaSessions = sessions.filter((session) => String(session.provider || '').toUpperCase() === 'META_CLOUD');

  for (const session of baileysSessions) {
    try {
      const WhatsAppManager = deps.whatsAppManager || require('./whatsapp/WhatsAppManager');
      await WhatsAppManager.sendMessage(session.id, clean, text);
      return { phone: clean, sent: true, via: `baileys:${session.id}` };
    } catch (error) {
      errors.push(`baileys:${session.id}:${String(error?.message || error).slice(0, 120)}`);
    }

    // Fallback داخل PM2 cluster: الجلسة ممكن تكون متصلة في worker تاني.
    // WhatsAppMessageHandler بيسترجع/يعيد توصيل الجلسة من الـ DB قبل الإرسال.
    let handler = deps.whatsAppMessageHandler;
    if (handler === undefined) {
      try {
        handler = require('./whatsapp/WhatsAppMessageHandler');
      } catch (_) {
        handler = null;
      }
    }
    if (handler && typeof handler.sendText === 'function') {
      try {
        const saved = await handler.sendText(session.id, clean, text);
        if (saved) return { phone: clean, sent: true, via: `handler:${session.id}` };
        errors.push(`handler:${session.id}:no_result`);
      } catch (error) {
        errors.push(`handler:${session.id}:${String(error?.message || error).slice(0, 120)}`);
      }
    }
  }

  for (const session of metaSessions) {
    let metaHandler = deps.whatsAppMessageHandler;
    if (metaHandler === undefined) {
      try {
        metaHandler = require('./whatsapp/WhatsAppMessageHandler');
      } catch (_) {
        metaHandler = null;
      }
    }
    if (metaHandler && typeof metaHandler.sendText === 'function') {
      try {
        const saved = await metaHandler.sendText(session.id, clean, text);
        if (saved) return { phone: clean, sent: true, via: `handler:${session.id}` };
        errors.push(`handler:${session.id}:no_result`);
      } catch (error) {
        errors.push(`handler:${session.id}:${String(error?.message || error).slice(0, 120)}`);
      }
    }

    try {
      const MetaCloudProvider = deps.metaCloudProvider || require('./whatsapp/providers/MetaCloudProvider');
      const result = await MetaCloudProvider.sendText(session.id, clean, text);
      if (result && (result.messageId || result.raw)) {
        return { phone: clean, sent: true, via: `meta:${session.id}` };
      }
      errors.push(`meta:${session.id}:no_message_id`);
    } catch (error) {
      errors.push(`meta:${session.id}:${String(error?.message || error).slice(0, 120)}`);
    }
  }

  return { phone: clean, sent: false, reason: 'send_failed', errors };
}

async function sendDevUpdatesDigest({
  hours = Number(process.env.DEV_UPDATES_DIGEST_HOURS || DEFAULT_HOURS) || DEFAULT_HOURS,
  phones = null,
  dryRun = false,
  force = false,
  repoRoot = null,
  now = new Date(),
  env = process.env,
  deps = {},
} = {}) {
  const collected = await collectCommitsAsync({ repoRoot, sinceHours: hours, now, env });
  const digest = formatDigest({ commits: collected.commits, sinceHours: hours, now });
  const parts = splitDigestMessage(digest.text);
  const recipients = (phones && phones.length ? phones : resolvePhones(env)).map(digitsOnly).filter(Boolean);

  const base = {
    text: digest.text,
    parts,
    partsCount: parts.length,
    commits: digest.total,
    authors: digest.authors,
    recipients,
    repoRoot: collected.repoRoot || null,
    source: collected.source || null,
    repoUrl: collected.repoUrl || DEFAULT_REPO_URL,
    windowHours: hours,
  };

  if (!collected.ok) {
    return { ...base, success: false, reason: collected.reason, error: collected.error || null };
  }

  if (dryRun) {
    return { ...base, success: true, dryRun: true, results: [] };
  }

  if (digest.total === 0 && !force) {
    return { ...base, success: true, skipped: 'no_commits', results: [] };
  }

  const results = [];
  for (const phone of recipients) {
    let partsSent = 0;
    let via = null;
    const errors = [];
    for (let index = 0; index < parts.length; index += 1) {
      const outcome = await deliverText({ phone, text: parts[index], deps });
      if (outcome.sent) {
        partsSent += 1;
        via = outcome.via;
        continue;
      }
      const detail = (outcome.errors || []).slice(0, 4).join(' | ');
      errors.push(`part ${index + 1}/${parts.length}: ${outcome.reason || 'send_failed'}${detail ? ` | ${detail}` : ''}`);
      break;
    }
    const sent = partsSent === parts.length;
    results.push({
      phone,
      sent,
      ...(via ? { via } : {}),
      parts: parts.length,
      partsSent,
      ...(sent ? {} : { reason: partsSent > 0 ? 'partial_failure' : 'send_failed', errors }),
    });
  }

  return {
    ...base,
    success: results.some((item) => item.sent),
    results,
  };
}

module.exports = {
  DEFAULT_HOURS,
  DEFAULT_PHONES,
  DEFAULT_REPO_URL,
  MAX_COMMITS,
  TIME_ZONE,
  MAX_WHATSAPP_TEXT,
  DIGEST_PART_BUDGET,
  digitsOnly,
  resolvePhones,
  resolveRepoRoot,
  parseGitLog,
  parseGitDate,
  loadSnapshotCommits,
  collectCommits,
  collectCommitsFromGitHub,
  collectCommitsAsync,
  formatStamp,
  formatDigest,
  splitDigestMessage,
  deliverText,
  sendDevUpdatesDigest,
};
