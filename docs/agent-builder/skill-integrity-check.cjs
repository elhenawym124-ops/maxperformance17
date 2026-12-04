#!/usr/bin/env node
/**
 * حارس تقادم مهارة maxp-agent-builder (Aging Guard)
 * ---------------------------------------------------
 * يتحقق أن كل مسار/صنف/دور مذكور في المهارة ما زال موجودًا فعليًا في الكود،
 * وأن الأساس ≤500 سطر، وأن الأخطاء التاريخية المصححة لم تعدت.
 *
 * تشغيل:  node docs/agent-builder/skill-integrity-check.cjs
 * خروج:   0 = سليم، 1 = مخالفات (اطبعها وأصلحها قبل commit)
 * أُنشئ:  2026-12-04 مع إعادة هيكلة المهارة (commit الوكيل zcode)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL_DIR = path.join(ROOT, '.agents', 'skills', 'maxp-agent-builder');
const SKILL_MD = path.join(SKILL_DIR, 'SKILL.md');

const violations = [];
const fail = (m) => violations.push(m);

// ---------- 1) وجود الملفات ----------
const refs = ['incident-laws.md', 'roles-and-ui.md', 'checklist-full.md', '2026-gap-register.md'];
if (!fs.existsSync(SKILL_MD)) fail(`SKILL.md مفقود: ${SKILL_MD}`);
for (const r of refs) {
  if (!fs.existsSync(path.join(SKILL_DIR, 'references', r))) fail(`مرجع مفقود: references/${r}`);
}
if (!fs.existsSync(path.join(ROOT, 'docs', 'agent-builder', 'skill-integrity-check.cjs'))) {
  fail('الحارس نفسه مفقود من docs/agent-builder/');
}

// ---------- 2) حجم الأساس + الوصف ----------
if (fs.existsSync(SKILL_MD)) {
  const body = fs.readFileSync(SKILL_MD, 'utf-8');
  const lines = body.split('\n').length;
  if (lines > 500) fail(`SKILL.md تجاوز 500 سطر (${lines}) — انقل الزيادة إلى references/`);
  const m = body.match(/^description:\s*(.+)$/m);
  if (!m) fail('frontmatter description مفقود');
  else if (m[1].length > 1024) fail(`description أطول من 1024 حرفًا (${m[1].length})`);

  // ---------- 3) أخطاء تاريخية ممنوع رجوعها ----------
  const BANNED = [
    ['strip_governance_leakage', 'الدالة القديمة غير موجودة — استخدم _strip_internal_tags (validate_reply.py:462)'],
    ['MicroCompactor', 'الصنف الحقيقي ToolResultCompactor (compactor.py)'],
    ['src/scripts/seed_agent_templates.py', 'المسار الحقيقي apps/ai-service/scripts/seed_agent_templates.py'],
    ['deploy-remote.sh:329', 'السطر الحقيقي deploy-remote.sh:455'],
    ['MarketingAiController', 'غير موجود — _resolveStudioAgent في inventoryAiController.js فقط'],
    ['test_agent_evals.py', 'غير موجود — اختبارات العقد الثلاثة هي المرجع'],
    ['CUSTOMER_SUPPORT', 'الدور الحقيقي في المانيفست هو SUPPORT'],
  ];
  for (const [needle, why] of BANNED) {
    if (body.includes(needle)) fail(`نص محظور في SKILL.md: «${needle}» — ${why}`);
  }
  for (const r of refs) {
    const rf = path.join(SKILL_DIR, 'references', r);
    if (!fs.existsSync(rf)) continue;
    const txt = fs.readFileSync(rf, 'utf-8');
    for (const [needle, why] of BANNED) {
      if (txt.includes(needle)) fail(`نص محظور في references/${r}: «${needle}» — ${why}`);
    }
  }

  // ---------- 4) نصوص إلزامية في الأساس ----------
  const REQUIRED = [
    'ToolResultCompactor',
    'apps/ai-service/scripts/seed_agent_templates.py',
    'deploy-remote.sh:455',
    'escalate_to_human',
    'knowledge_ask_merchant',
    'forbiddenTools',
    'allowedSkills',
    'roles.manifest.yaml',
    'thinking_level.py',
    'identity_sanitizer.py',
    'references/incident-laws.md',
    'references/roles-and-ui.md',
    'references/checklist-full.md',
    'references/2026-gap-register.md',
    'skill-integrity-check.cjs',
  ];
  for (const s of REQUIRED) if (!body.includes(s)) fail(`SKILL.md لا يذكر النص الإلزامي: «${s}»`);
}

// ---------- 5) كل مسار apps/ مذكور يجب أن يوجد ----------
const filesToScan = [SKILL_MD, ...refs.map(r => path.join(SKILL_DIR, 'references', r))].filter(f => fs.existsSync(f));
const pathRe = /apps\/[A-Za-z0-9_@.\-][A-Za-z0-9_@\/.\-]*\.(py|ya?ml|tsx?|jsx?|json|cjs|mjs|sh|md)/g;
const seen = new Set();
for (const f of filesToScan) {
  const txt = fs.readFileSync(f, 'utf-8');
  const rel = path.relative(ROOT, f);
  for (const match of txt.matchAll(pathRe)) {
    let p = match[0].replace(/[).,;:»]+$/g, '');
    if (p.includes('<') || p.includes('*') || p.includes('…') || seen.has(p)) continue;
    seen.add(p);
    if (!fs.existsSync(path.join(ROOT, p))) fail(`مسار مذكور غير موجود (${rel}): ${p}`);
  }
}

// ---------- 6) الأدوار المدرجة في roles-and-ui.md يجب أن تكون في المانيفست ----------
const rolesFile = path.join(SKILL_DIR, 'references', 'roles-and-ui.md');
const manifestFile = path.join(ROOT, 'apps', 'ai-service', 'src', 'agents', 'roles.manifest.yaml');
if (fs.existsSync(rolesFile) && fs.existsSync(manifestFile)) {
  const man = fs.readFileSync(manifestFile, 'utf-8');
  const txt = fs.readFileSync(rolesFile, 'utf-8');
  const block = txt.split(/^##\s+الأدوار المعتمدة من المانيفست.*$/m)[1];
  if (block) {
    const stop = block.indexOf('\n## ');
    const listSection = stop >= 0 ? block.slice(0, stop) : block;
    for (const line of listSection.split('\n')) {
      const mm = line.match(/^- `([A-Z][A-Z_]{2,})`/);
      if (!mm) continue;
      const role = mm[1];
      if (!new RegExp(`^  ${role}:$`, 'm').test(man)) {
        fail(`دور مذكور غير موجود في roles.manifest.yaml: ${role}`);
      }
    }
  } else {
    fail('roles-and-ui.md بلا قسم «الأدوار المعتمدة من المانيفست» — أعد توليده');
  }
}

// ---------- النتيجة ----------
if (violations.length) {
  console.error(`❌ skill-integrity-check: ${violations.length} مخالفة`);
  for (const v of violations) console.error('  - ' + v);
  process.exit(1);
} else {
  const n = fs.existsSync(SKILL_MD) ? fs.readFileSync(SKILL_MD, 'utf-8').split('\n').length : 0;
  console.log(`✅ skill-integrity-check OK — SKILL.md ${n} سطر، ${seen.size} مسار مذكور كله موجود، الأدوار مطابقة للمانيفست.`);
}
