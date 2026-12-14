#!/usr/bin/env node
/**
 * Builds `scripts/vo_manifest.json` directly from all 52 scenario files
 * in `scenarios/tours/` and `scenarios/features/`, applying the MaxP
 * Egyptian Arabic TTS phonetic dictionary for ElevenLabs API.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACK_ROOT = path.resolve(__dirname, '..');
const TOURS_DIR = path.join(PACK_ROOT, 'scenarios', 'tours');
const FEAT_DIR = path.join(PACK_ROOT, 'scenarios', 'features');

function phoneticClean(str) {
  return str
    .replace(/<br\s*\/?>/gi, ' [0.25s] ')
    .replace(/[*`]/g, '')
    .replace(/\(\s*AST-0[12].*?\)/gi, '')
    .replace(/\((?:الحد الصريح|ثم|مدة|اختياري|أو Hook[^)]*|رقم[^)]*|#[^)]*|تمييز[^)]*)[^)]*\)/gi, '')
    .replace(/\s+\/\s+/g, ' أو ')
    .replace(/\/[a-zA-Z0-9_:\-/]+/g, '')
    .replace(/#[0-9A-Fa-f]{6}/g, '')
    .replace(/\bMaxP Workspace\b/gi, 'ماكس بي وورك سبيس')
    .replace(/\bMaxP Agent Studio\b/gi, 'ماكس بي إيجنت ستوديو')
    .replace(/\bMaxP Copilot\b/gi, 'ماكس بي كوبيلوت')
    .replace(/\bChrome Copilot\b/gi, 'كروم كوبيلوت')
    .replace(/\bmaxp\.online\b/gi, 'ماكس بي دوت أونلاين')
    .replace(/\bMaxP\b/gi, 'ماكس بي')
    .replace(/Ctrl\+J/gi, 'كُنْتْرول جيه')
    .replace(/Alt\+Space/gi, 'ألت سبيس')
    .replace(/\bproduct-creator-agent\b/gi, 'وكيل إنشاء المنتجات')
    .replace(/\bBattlecardViewer\b/gi, 'شاشة بطاقات المنافسين')
    .replace(/\bGap Analysis\b/gi, 'تحليل الفجوات')
    .replace(/\bAd Library\b/gi, 'مكتبة الإعلانات')
    .replace(/\bListingHealthPanel\b/gi, 'فحص صحة المنتج')
    .replace(/\bStockSyncTicketsPanel\b/gi, 'تذاكر مزامنة المخزون')
    .replace(/\bReportDetailsViewer\b/gi, 'عارض تفاصيل التقرير')
    .replace(/\bAuto-Posting\b/gi, 'الترحيل التلقائي')
    .replace(/\bTimeline\b/gi, 'خط زمني')
    .replace(/\bRTL\b/g, 'عربي')
    .replace(/\bPDF\b/g, 'بي دي إف')
    .replace(/\bplan\b/gi, 'التخطيط')
    .replace(/\btrain\b/gi, 'التدريب')
    .replace(/\bexec\b/gi, 'التنفيذ')
    .replace(/\bCOD\b/g, 'الدفع عند الاستلام')
    .replace(/\bCRM\b/g, 'سي آر إم')
    .replace(/\bROI\b/g, 'العائد')
    .replace(/\bQC\b/g, 'فحص الجودة')
    .replace(/\bChecklist\b/gi, 'قائمة فحص')
    .replace(/\bQuickOrder\b/gi, 'طلب سريع')
    .replace(/\b1-Click Post-Purchase Upsell\b/gi, 'عرض ما بعد الطلب بضغطة واحدة')
    .replace(/\bUpsell\b/gi, 'عرض ما بعد الشراء')
    .replace(/\bAnti-Jiggler\b/gi, 'كشف الماوس الوهمي')
    .replace(/\bOdontogram\b/gi, 'أودونتوجرام')
    .replace(/\bOmniSeller\b/gi, 'أومني سيلر')
    .replace(/\bBooking\.com\b/gi, 'بوكينج دوت كوم')
    .replace(/\bWhatsApp\b/gi, 'واتساب')
    .replace(/\bInstagram\b/gi, 'إنستجرام')
    .replace(/\bMessenger\b/gi, 'ماسنجر')
    .replace(/\bFacebook\b/gi, 'فيسبوك')
    .replace(/\bTikTok Shop\b/gi, 'تيك توك شوب')
    .replace(/\bTikTok\b/gi, 'تيك توك')
    .replace(/\bYouTube\b/gi, 'يوتيوب')
    .replace(/\bTelegram Userbot\b/gi, 'تليجرام يوزربوت')
    .replace(/\bTelegram\b/gi, 'تليجرام')
    .replace(/\bWooCommerce\b/gi, 'ووكومرس')
    .replace(/\bEasyOrders\b/gi, 'إيزي أوردرز')
    .replace(/\bShopify\b/gi, 'شوبيفاي')
    .replace(/\bTurbo\b/gi, 'تيربو')
    .replace(/\bBosta\b/gi, 'بوسطة')
    .replace(/\bMeta Ads\b/gi, 'إعلانات ميتا')
    .replace(/\bMeta\b/gi, 'ميتا')
    .replace(/\bDICOM\b/gi, 'دايكوم')
    .replace(/\bZirconia Lot\b/gi, 'تشغيلة الزيركونيا')
    .replace(/\bZirconia\b/gi, 'الزيركونيا')
    .replace(/\bOCR\b/gi, 'أو سي آر')
    .replace(/\bMCP\b/gi, 'إم سي بي')
    .replace(/\bn8n\b/gi, 'إن إيت إن')
    .replace(/\bClaude\b/gi, 'كلود')
    .replace(/\bVapi\b/gi, 'فابي')
    .replace(/\bATS\b/gi, 'إيه تي إس')
    .replace(/\bKudos\b/gi, 'كودوس')
    .replace(/\bPMS\b/gi, 'بي إم إس')
    .replace(/\bMES\b/gi, 'إم إي إس')
    .replace(/\bPOS\b/gi, 'نقطة البيع')
    .replace(/\bBOM\b/gi, 'مكونات الوصفة')
    .replace(/\bP&L\b/gi, 'الأرباح والخسائر')
    .replace(/\bAOV\b/gi, 'متوسط قيمة الطلب')
    .replace(/\bCAC\b/gi, 'تكلفة العميل')
    .replace(/\bROAS\b/gi, 'عائد الإعلان')
    .replace(/\bCLV\b/gi, 'القيمة الدائمة للعميل')
    .replace(/\b3D\b/g, 'ثلاثي الأبعاد')
    .replace(/\bAI\b/g, 'الذكاء الاصطناعي')
    .replace(/[«»]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSeason(text, filename) {
  if (/^(T0|T1|T2|T3|T4)-/.test(filename)) return 1;
  if (/^S[123]_F1_0(0[1-9]|1[0-4])_/.test(filename)) return 1;
  if (/الموسم الثالث|Season 3/i.test(text)) return 3;
  if (/الموسم الثاني|Season 2/i.test(text)) return 2;
  return 2;
}

function extractVoFromSlice(slice, skipC) {
  const lines = slice.split(/\r?\n/);
  const parts = [];
  let voColIdx = 3;

  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 5) continue;

    // Reset VO column index on any table header row
    const headerVoIdx = cells.findIndex((c) => /تعليق مصري|النص الصوتي|\bVO\b/i.test(c));
    if (headerVoIdx !== -1) {
      voColIdx = headerVoIdx;
      continue;
    }

    const first = cells[0];
    if (!/^`?(\*\*)?([A-H]|S\d+|R\d+|\d+)/.test(first)) continue;
    if (skipC && /^\*\*C\b/.test(first)) continue;
    if (/R02_AST01|AST01_Context|EndCard/i.test(first)) continue;

    const voCell = cells[voColIdx] || '';
    if (!voCell || voCell === '---' || voCell === '—' || /^—\s*\(/.test(voCell) || /تعليق مصري|النص الصوتي/i.test(voCell)) continue;
    if (/AST-01 بالحرف/i.test(voCell)) continue;

    const cleaned = phoneticClean(voCell);
    if (cleaned) parts.push(cleaned);
  }
  return parts.join(' [0.4s] ');
}

function getSection3(md) {
  const sec3Start = md.search(/##\s*3\./);
  const sec4Start = md.search(/##\s*4\./);
  return sec3Start !== -1
    ? md.slice(sec3Start, sec4Start !== -1 && sec4Start > sec3Start ? sec4Start : md.length)
    : md;
}

function extractVoSegments(md, skipC) {
  return extractVoFromSlice(getSection3(md), skipC);
}

function extractHooks(md) {
  const hooks = {};
  const lines = md.split(/\r?\n/);
  let hookVoCol = 2;
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length >= 4 && /النسخة/i.test(cells[0])) {
      const idx = cells.findIndex((c) => /تعليق مصري|VO/i.test(c));
      if (idx !== -1) hookVoCol = idx;
      continue;
    }
    const m = cells[0]?.match(/^\*\*Hook ([ABC])\b/i);
    if (m && cells[hookVoCol]) hooks[m[1]] = phoneticClean(cells[hookVoCol]);
  }
  return hooks;
}

const items = [
  {
    id: 'vo_ast01_tour_12s',
    season: 0,
    type: 'shared',
    filename: 'vo_ast01_tour_12s.mp3',
    targetSeconds: 12.0,
    stability: 0.5,
    similarity_boost: 0.8,
    style: 0.2,
    text: 'رسالة وصلت. [0.9s] بقت طلب. [0.9s] اتأكدنا منه. [0.9s] خرج للشحن. [0.9s] رجع تاني. [0.9s] ووصلت الخزنة.',
  },
];

const tourFiles = fs.readdirSync(TOURS_DIR).filter((f) => f.endsWith('.md')).sort();
for (const f of tourFiles) {
  const md = fs.readFileSync(path.join(TOURS_DIR, f), 'utf8');
  const code = f.split('-')[0];
  const season = getSeason(md, f);
  const hooks = extractHooks(md);

  const sec3 = getSection3(md);
  const shortIdx = sec3.search(/###\s*3\.ب|النسخة القصيرة/);
  const longIdx = sec3.search(/###\s*3\.أ|النسخة الطويلة/);
  if (shortIdx !== -1 && longIdx !== -1) {
    const firstIsShort = shortIdx < longIdx;
    const splitPt = Math.max(shortIdx, longIdx);
    const part1 = sec3.slice(0, splitPt);
    const part2 = sec3.slice(splitPt);
    const shortMd = firstIsShort ? part1 : part2;
    const longMd = firstIsShort ? part2 : part1;

    items.push({
      id: `vo_${code}_short`,
      season,
      type: 'tour_short',
      sourceFile: `scenarios/tours/${f}`,
      filename: `vo_${code}_short.mp3`,
      targetSeconds: 58.0,
      stability: 0.45,
      similarity_boost: 0.78,
      style: 0.25,
      text: extractVoFromSlice(shortMd, false),
      hookVariants: hooks,
    });
    items.push({
      id: `vo_${code}_long`,
      season,
      type: 'tour_long',
      sourceFile: `scenarios/tours/${f}`,
      filename: `vo_${code}_long.mp3`,
      targetSeconds: code === 'T0' ? 315.0 : 105.0,
      stability: 0.48,
      similarity_boost: 0.78,
      style: 0.22,
      text: extractVoFromSlice(longMd, false),
    });
  } else {
    items.push({
      id: `vo_${code}`,
      season,
      type: 'tour',
      sourceFile: `scenarios/tours/${f}`,
      filename: `vo_${code}.mp3`,
      targetSeconds: code === 'T0' ? 315.0 : 105.0,
      stability: 0.45,
      similarity_boost: 0.78,
      style: 0.25,
      text: extractVoSegments(md, false),
      hookVariants: hooks,
    });
  }
}

const featFiles = fs.readdirSync(FEAT_DIR).filter((f) => f.endsWith('.md')).sort();
for (const f of featFiles) {
  const md = fs.readFileSync(path.join(FEAT_DIR, f), 'utf8');
  const m = f.match(/F1_(\d{3})/);
  const num = m ? m[1] : f;
  const season = getSeason(md, f);
  items.push({
    id: `vo_${num}`,
    season,
    type: 'feature',
    sourceFile: `scenarios/features/${f}`,
    filename: `vo_${num}.mp3`,
    targetSeconds: 60.0,
    stability: 0.45,
    similarity_boost: 0.78,
    style: 0.25,
    text: extractVoSegments(md, true),
    hookVariants: extractHooks(md),
  });
}

const outPath = path.join(__dirname, 'vo_manifest.json');
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      version: '2.1',
      totalItems: items.length,
      note: 'Auto-synced Egyptian Arabic phonetic scripts for ElevenLabs API across all 52 scenarios + AST-01',
      items,
    },
    null,
    2
  ),
  'utf8'
);

const empty = items.filter((i) => !i.text || i.text.length < 20);
console.log('Generated items:', items.length, 'Empty/Short:', empty.map((e) => e.id));
console.log('By season:', {
  shared: items.filter((i) => i.season === 0).length,
  s1: items.filter((i) => i.season === 1).length,
  s2: items.filter((i) => i.season === 2).length,
  s3: items.filter((i) => i.season === 3).length,
});
