#!/usr/bin/env node
/**
 * Pre-push gate — فحص ثابت وسريع قبل أي رفع.
 *
 * بيمنع 5 حالات كسرت النشر قبل كده:
 *   1. ملف مطلوب بـ require موجود على الديسك وغير مرفوع في git → 500 فوري بعد النشر.
 *   2. راوت بيشاور على handler مش موجود في الكنترولر → 404/500 صامت.
 *   3. require لملف مش موجود خالص.
 *   4. باسورد/سر مكتوب في ملف داخل الرفع.
 *   5. جدول أو عمود بيتعمل بـ SQL وقت التشغيل ومش متعرّف في prisma/schema → النشر بيترفض.
 *
 * الاستخدام:
 *   node scripts/prepush-gate.cjs            # فحص كامل
 *   node scripts/prepush-gate.cjs --quiet    # مخرجات الفشل فقط (للهوك)
 *   node scripts/prepush-gate.cjs --push     # نفس الوضع الافتراضي (توافق)
 *
 * خروج: 0 = سليم، 1 = في مشكلة مانعة، 2 = خطأ في الفحص نفسه.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { checkCommit } = require('./runtime-ddl-check.cjs');

const ROOT = path.resolve(__dirname, '..');
const QUIET = process.argv.includes('--quiet');
const MAX_REPORT = 12;

const out = (line = '') => {
  if (!QUIET) console.log(line);
};
const header = (title) => out(`\n${title}`);

const blocks = [];
const warns = [];

function runGit(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (_) {
    return '';
  }
}

function splitLines(text) {
  return String(text || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isTrackedSet() {
  return new Set(splitLines(runGit(['ls-files'])));
}

function listUntracked() {
  return splitLines(runGit(['ls-files', '--others', '--exclude-standard']));
}

/** الملفات اللي هتترفع فعلاً: كوميتات فوق origin/main + الـ staged. */
function pushSet() {
  const ahead = splitLines(runGit(['diff', '--name-only', 'origin/main...HEAD']));
  const staged = splitLines(runGit(['diff', '--cached', '--name-only', '--diff-filter=ACMR']));
  const mergeBase = splitLines(runGit(['diff', '--name-only', 'HEAD']));
  return {
    ahead,
    staged,
    unstaged: mergeBase,
    files: [...new Set([...ahead, ...staged])],
  };
}

function resolveRequire(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')];
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return { path: candidate, missing: false };
    } catch (_) {
      /* next */
    }
  }
  return { missing: true, path: base };
}

const REQUIRE_RE = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;

function checkRequires(files, tracked, untrackedSet) {
  const problems = [];
  for (const rel of files) {
    if (!/\.(js|cjs|mjs)$/.test(rel)) continue;
    if (rel === 'scripts/prepush-gate.cjs') continue; // أمثلة require جوه الـ selftest نصوص، مش ملفات
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const source = fs.readFileSync(abs, 'utf-8');
    REQUIRE_RE.lastIndex = 0;
    let match;
    while ((match = REQUIRE_RE.exec(source))) {
      const resolved = resolveRequire(abs, match[1]);
      if (!resolved) continue;
      if (resolved.missing) {
        problems.push({ kind: 'MISSING', from: rel, spec: match[1] });
        continue;
      }
      const relResolved = path.relative(ROOT, resolved.path).replace(/\\/g, '/');
      if (untrackedSet.has(relResolved) && !tracked.has(relResolved)) {
        problems.push({ kind: 'UNTRACKED', from: rel, spec: match[1], target: relResolved });
      }
    }
  }
  return problems;
}

/* ── فحص الراوتس ↔ الكنترولر ─────────────────────────────────────────── */

const ROUTE_CALL_RE = /(?:router|app)\.(get|post|put|patch|delete|all)\s*\(\s*['"`]([^'"`]+)['"`]/g;

/**
 * هل الملف بيعرّف الرمز ده بأي شكل؟ (function/const/let/var أو شكله في كائن التصدير)
 * فحص نصّي مقصود: مش بنحمّل الموديول عشان ما نشغّلش side effects،
 * والمطلوب هنا هو "الرمز متعرّف ولا لأ" — وده بالظبط اللي بيكسر وقت التشغيل.
 */
function definesSymbol(source, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    `function\\s+${escaped}\\b`,
    `(?:const|let|var)\\s+${escaped}\\s*=`,
    `\\b${escaped}\\s*,`,
    `\\b${escaped}\\s*:`,
    `\\b${escaped}\\s*=\\s*(?:async\\s*)?(?:function|\\()`,
    // methods داخل كلاس: static async listAccounts(...) / async listAccounts(...)
    `static\\s+(?:async\\s+)?${escaped}\\s*\\(`,
    `^\\s{2,}(?:async\\s+)?${escaped}\\s*\\(`,
  ];
  return new RegExp(`(?:${patterns.join('|')})`, 'm').test(source);
}

/**
 * بيرجّع محتوى الملف + أي ملفات بيعيد تصديرها (barrel files):
 *   module.exports = require('./facebookAds/index')
 *   module.exports = { ...require('./a'), ...require('./b') }
 * عشان الفحص ما يطلعش false positives على الكنترولرات المجزّأة.
 */
function collectSourceChain(file, depth = 0, seen = new Set()) {
  if (depth > 3 || seen.has(file)) return '';
  seen.add(file);
  let source;
  try {
    source = fs.readFileSync(file, 'utf-8');
  } catch (_) {
    return '';
  }
  let combined = source;
  const targets = [];
  const direct = source.match(/module\.exports\s*=\s*require\(\s*['"](\.[^'"]+)['"]\s*\)/);
  if (direct) targets.push(direct[1]);
  const spreadRe = /\.\.\.require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  let m;
  while ((m = spreadRe.exec(source))) targets.push(m[1]);
  for (const spec of targets) {
    const resolved = resolveRequire(file, spec);
    if (resolved && !resolved.missing) combined += `\n${collectSourceChain(resolved.path, depth + 1, seen)}`;
  }
  return combined;
}

function checkRouteHandlers(routesDir, changedSet) {
  const problems = [];
  const routeFiles = fs.existsSync(routesDir)
    ? fs.readdirSync(routesDir).filter((f) => f.endsWith('.js'))
    : [];
  const controllerCache = new Map();

  for (const fileName of routeFiles) {
    const abs = path.join(routesDir, fileName);
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    const source = fs.readFileSync(abs, 'utf-8');

    const modules = new Map();
    const reqRe = /const\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
    let r;
    while ((r = reqRe.exec(source))) {
      const resolved = resolveRequire(abs, r[2]);
      if (!resolved || resolved.missing) continue;
      modules.set(r[1], resolved.path);
    }

    ROUTE_CALL_RE.lastIndex = 0;
    let route;
    while ((route = ROUTE_CALL_RE.exec(source))) {
      const method = route[1];
      const routePath = route[2];
      const tail = source.slice(route.index, route.index + 1200);
      const closeIdx = tail.indexOf(');');
      const statement = closeIdx === -1 ? tail : tail.slice(0, closeIdx);
      const handlerMatches = [...statement.matchAll(/\b([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\b/g)];
      if (handlerMatches.length === 0) continue;
      const [varName, handlerName] = handlerMatches[handlerMatches.length - 1].slice(1);
      const targetFile = modules.get(varName);
      if (!targetFile) continue; // مش require — inline handler أو ميدلوير

      let controllerSource = controllerCache.get(targetFile);
      if (controllerSource === undefined) {
        controllerSource = collectSourceChain(targetFile) || null;
        controllerCache.set(targetFile, controllerSource);
      }

      if (controllerSource === null) continue; // قراءة فشلت — مش نطاق الفحص
      if (!definesSymbol(controllerSource, handlerName)) {
        const targetRel = path.relative(ROOT, targetFile).replace(/\\/g, '/');
        problems.push({
          kind: 'HANDLER_MISSING',
          route: `${fileName}:${method.toUpperCase()} ${routePath}`,
          handler: `${varName}.${handlerName}`,
          target: targetRel,
          changed: changedSet.has(rel) || changedSet.has(targetRel),
        });
      }
    }
  }
  return problems;
}

/* ── فحص الأسرار ─────────────────────────────────────────────────────── */

function officialTestPassword() {
  const accountsFile = path.join(ROOT, '.opencode', 'memory', 'saved-accounts.md');
  try {
    const doc = fs.readFileSync(accountsFile, 'utf-8');
    const match = doc.match(/Password:\**\s*([^\s|]+)/);
    return match ? match[1].trim() : '';
  } catch (_) {
    return '';
  }
}

function scanSecrets(files, secret) {
  if (!secret || secret.length < 6) return { leaks: [], scanned: 0 };
  const leaks = [];
  let scanned = 0;
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).size > 2 * 1024 * 1024) continue;
    if (!/\.(js|cjs|mjs|ts|tsx|jsx|json|md|yml|yaml|sh|ps1|env|txt)$/.test(rel)) continue;
    scanned += 1;
    const source = fs.readFileSync(abs, 'utf-8');
    if (!source.includes(secret)) continue;
    const line = source.slice(0, source.indexOf(secret)).split('\n').length;
    leaks.push({ file: rel, line });
  }
  return { leaks, scanned };
}

function scanIgnoredTempSecrets(secret) {
  if (!secret) return [];
  const dir = path.join(ROOT, '.tmp');
  if (!fs.existsSync(dir)) return [];
  const hits = [];
  const walk = (current, depth = 0) => {
    if (depth > 3) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(abs, depth + 1);
        continue;
      }
      if (!/\.(js|cjs|mjs|ts|json|md|sh|ps1|txt)$/.test(entry.name)) continue;
      try {
        if (fs.statSync(abs).size > 1024 * 1024) continue;
        const source = fs.readFileSync(abs, 'utf-8');
        if (source.includes(secret)) hits.push(path.relative(ROOT, abs).replace(/\\/g, '/'));
      } catch (_) {
        /* ignore */
      }
    }
  };
  walk(dir);
  return hits;
}

/* ── التشغيل ─────────────────────────────────────────────────────────── */

/** اختبار ذاتي: يتأكد إن الفحص بيكشف فعلاً (مش بيعدّي كل حاجة). */
function selftest() {
  const fixtureRoot = path.join(ROOT, '.tmp', 'gate-selftest');
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
  fs.mkdirSync(path.join(fixtureRoot, 'routes'), { recursive: true });
  fs.mkdirSync(path.join(fixtureRoot, 'controller'), { recursive: true });

  const controllerFile = path.join(fixtureRoot, 'controller', 'fixtureController.js');
  fs.writeFileSync(
    controllerFile,
    "const existsHandler = async (req, res) => res.json({ ok: true });\nmodule.exports = { existsHandler };\n",
    'utf-8',
  );
  const realFile = path.join(fixtureRoot, 'controller', 'real.js');
  fs.writeFileSync(realFile, "function listItems(req, res) { res.json([]); }\nmodule.exports = { listItems };\n", 'utf-8');
  const barrelFile = path.join(fixtureRoot, 'controller', 'barrel.js');
  fs.writeFileSync(barrelFile, "module.exports = require('./real');\n", 'utf-8');
  const helperFile = path.join(fixtureRoot, 'helper.js');
  fs.writeFileSync(helperFile, 'module.exports = {};\n', 'utf-8');

  const routesFile = path.join(fixtureRoot, 'routes', 'fixtureRoutes.js');
  fs.writeFileSync(
    routesFile,
    [
      "const express = require('express');",
      "const router = express.Router();",
      "const fixtureController = require('../controller/fixtureController');",
      "const barrel = require('../controller/barrel');",
      "const untrackedHelper = require('../helper');",
      "router.get('/ok', fixtureController.existsHandler);",
      "router.get('/broken', fixtureController.thisHandlerDoesNotExist);",
      "router.get('/barrel', barrel.listItems);",
      'module.exports = router;',
    ].join('\n'),
    'utf-8',
  );

  const changedSet = new Set(
    [routesFile, controllerFile, barrelFile, realFile, helperFile].map((f) => path.relative(ROOT, f).replace(/\\/g, '/')),
  );

  const problems = checkRouteHandlers(path.join(fixtureRoot, 'routes'), changedSet);
  const missingDetected = problems.some((p) => p.handler === 'fixtureController.thisHandlerDoesNotExist');
  const falsePositive = problems.length !== 1;

  const requireProblems = checkRequires(
    [path.relative(ROOT, routesFile).replace(/\\/g, '/')],
    new Set(),
    new Set([path.relative(ROOT, helperFile).replace(/\\/g, '/')]),
  );
  const untrackedDetected = requireProblems.some((p) => p.kind === 'UNTRACKED');

  const checks = [
    ['يكشف handler مش موجود', missingDetected],
    ['ما يطلعش false positives (بما فيها الـ barrel)', !falsePositive],
    ['يكشف require لملف غير مرفوع', untrackedDetected],
  ];

  let ok = true;
  console.log('PREPUSH GATE — SELFTEST');
  for (const [label, passed] of checks) {
    console.log(`${passed ? 'PASS' : 'FAIL'} :: ${label}`);
    if (!passed) ok = false;
  }
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
}

function main() {
  if (process.argv.includes('--selftest')) return selftest();

  const tracked = isTrackedSet();
  const untracked = new Set(listUntracked());
  const push = pushSet();
  const changedSet = new Set([...push.ahead, ...push.staged, ...push.unstaged]);

  out('PREPUSH GATE');
  out(`push set: ${push.files.length} committed + ${push.staged.length} staged`);

  header('[1] requires داخل الرفع');
  const requireProblems = checkRequires(push.files, tracked, untracked);
  for (const p of requireProblems) {
    if (p.kind === 'UNTRACKED') {
      blocks.push(`ملف مطلوب بـ require وغير مرفوع: ${p.target}  ←  ${p.from}`);
    } else {
      blocks.push(`require لملف غير موجود: '${p.spec}'  ←  ${p.from}`);
    }
  }
  out(requireProblems.length ? `❌ ${requireProblems.length} مشكلة` : '✅ سليم');

  header('[2] راوتس ↔ كنترولر');
  const routeDir = path.join(ROOT, 'apps', 'backend', 'routes');
  const handlerProblems = checkRouteHandlers(routeDir, tracked, changedSet);
  const blockingHandlers = handlerProblems.filter((p) => p.changed);
  const legacyHandlers = handlerProblems.filter((p) => !p.changed);
  for (const p of blockingHandlers) {
    blocks.push(`راوت بيشاور على handler مش موجود: ${p.route} → ${p.handler} (${p.target})`);
  }
  for (const p of legacyHandlers) {
    warns.push(`(قديم) ${p.route} → ${p.handler} غير موجود في ${p.target}`);
  }
  out(handlerProblems.length ? `❌ ${handlerProblems.length} مشكلة` : '✅ سليم');

  header('[3] أسرار في الملفات المرفوعة');
  const secret = officialTestPassword();
  const scanned = scanSecrets([...push.files, ...push.staged], secret);
  for (const leak of scanned.leaks) blocks.push(`باسورد تينانت الاختبار مكتوب في ملف داخل الرفع: ${leak.file}:${leak.line}`);
  out(scanned.leaks.length ? `❌ ${scanned.leaks.length} تسريب` : `✅ سليم (${scanned.scanned} ملف)`);

  const tempLeaks = scanIgnoredTempSecrets(secret);
  if (tempLeaks.length) {
    warns.push(`باسورد في ${tempLeaks.length} سكربت داخل .tmp (مش هيتـcommit لكنه على الديسك): ${tempLeaks.slice(0, 3).join(', ')}`);
  }

  header('[4] نطاق الـ staged');
  const areas = new Set(push.staged.map((f) => f.split('/').slice(0, 2).join('/')));
  if (push.staged.length > 0 && areas.size > 2) {
    warns.push(`الـ staged بيلمس ${areas.size} مناطق مختلفة — راجع إنك مش بترفع شغل وكيل تاني: ${[...areas].slice(0, 5).join(', ')}`);
  }
  out(push.staged.length === 0 ? '— مفيش staged (الرفع هيبعت كوميتات موجودة)' : `${push.staged.length} ملف / ${areas.size} منطقة`);

  header('[5] جداول وقت التشغيل ↔ prisma/schema');
  if (push.files.some((f) => f.startsWith('apps/backend/'))) {
    const undeclared = checkCommit(ROOT);
    const hasBase = Boolean(runGit(['rev-parse', '--verify', '--quiet', 'origin/main']));
    const alreadyOnMain = new Set(undeclared.length && hasBase ? checkCommit(ROOT, 'origin/main').map((p) => p.name) : []);
    const touchesSchema = push.files.some((f) => f.startsWith('apps/backend/prisma/schema/'));
    for (const p of undeclared) {
      const text = `${p.kind === 'table' ? 'جدول' : 'عمود'} مش متعرّف في prisma/schema: ${p.name}  ←  ${p.file}:${p.line}`;
      if (touchesSchema || !alreadyOnMain.has(p.name)) {
        blocks.push(`${text} (عرّفه بنفس النوع الموجود في الـ SQL، وما تشيلش الباقي من الـ schema)`);
      } else warns.push(`(موجود على main) ${text}`);
    }
    out(undeclared.length ? `❌ ${undeclared.length} مشكلة` : '✅ سليم');
  } else out('— الرفع مفيهوش باك إند');

  if (warns.length) {
    console.log('\n⚠️  تحذيرات (مش مانعة):');
    warns.slice(0, MAX_REPORT).forEach((w) => console.log(`   • ${w}`));
    if (warns.length > MAX_REPORT) console.log(`   … و${warns.length - MAX_REPORT} كمان`);
  }

  if (blocks.length) {
    console.log('\n❌ PREPUSH GATE — الرفع متوقف:');
    blocks.slice(0, 30).forEach((b) => console.log(`   • ${b}`));
    if (blocks.length > 30) console.log(`   … و${blocks.length - 30} كمان`);
    console.log('\n   إصلاح: ارجع الملف الناقص للـ staging، أو صلّح الـ handler، أو شيل السر من الملف، أو عرّف الجدول في prisma/schema.');
    console.log('   تجاوز طارئ فقط: git push --no-verify\n');
    process.exit(1);
  }

  console.log('\n✅ PREPUSH GATE — سليم، الرفع ماشي.\n');
  process.exit(0);
}

try {
  main();
} catch (err) {
  console.error('PREPUSH GATE error:', err.message);
  process.exit(2);
}
