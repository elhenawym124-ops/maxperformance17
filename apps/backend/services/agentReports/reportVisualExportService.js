/**
 * Visual Report Renderer (PNG & Multi-Page PDF) with full Arabic RTL support.
 *
 * Uses @napi-rs/canvas + NotoSansArabic-Regular.ttf (zero headless-browser dependency)
 * to render branded KPI cards, multi-table weekly/daily/campaign reports, and
 * executive summaries identically into high-DPI PNG images and A4 PDF documents.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

const FONT_PATH = path.join(__dirname, '..', '..', 'fonts', 'NotoSansArabic-Regular.ttf');
const FONT_FAMILY = 'MaxpNotoArabic';

let fontRegistered = false;
function ensureFontRegistered() {
  if (fontRegistered) return;
  if (fs.existsSync(FONT_PATH)) {
    GlobalFonts.registerFromPath(FONT_PATH, FONT_FAMILY);
  }
  fontRegistered = true;
}

const FONT_STACK = `"${FONT_FAMILY}", "Noto Sans Arabic", "Cairo", "Segoe UI", Tahoma, Arial, sans-serif`;

const UPLOADS_REPORTS_ROOT = path.resolve(__dirname, '..', '..', 'uploads', 'reports');

const PAGE_WIDTH = 1200;
const PAGE_MARGIN = 44;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;
const A4_MAX_HEIGHT = 1690;

const PALETTE = {
  bg: '#f8fafc',
  cardBg: '#ffffff',
  border: '#e2e8f0',
  borderStrong: '#cbd5e1',
  headerStart: '#0f172a',
  headerEnd: '#0f3d3e',
  accent: '#0d9488',
  accentSoft: '#ccfbf1',
  indigo: '#4f46e5',
  indigoSoft: '#eef2ff',
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  tableHeadBg: '#f1f5f9',
  tableZebra: '#f8fafc',
  successBg: '#dcfce7',
  successText: '#166534',
  dangerBg: '#fee2e2',
  dangerText: '#991b1b',
  warnBg: '#fef3c7',
  warnText: '#92400e',
};

function stripEmoji(text) {
  return String(text ?? '')
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(text) {
  return stripEmoji(String(text ?? '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1'));
}

function formatLocalTimestamp(dateInput, timeZone = 'Africa/Cairo') {
  const d = dateInput ? new Date(dateInput) : new Date();
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(safeDate);
  } catch {
    return safeDate.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function decodeHtmlEntities(str) {
  return String(str ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function extractHtmlTables(html) {
  if (!html || typeof html !== 'string') return [];
  const tables = [];
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let match;
  let idx = 1;
  while ((match = tableRegex.exec(html)) !== null) {
    const inner = match[1];
    const rows = [];
    let headers = [];
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch;
    while ((trMatch = trRegex.exec(inner)) !== null) {
      const rowHtml = trMatch[1];
      const ths = [];
      const tds = [];
      const cellRegex = /<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi;
      let cellMatch;
      while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
        const tag = cellMatch[1].toLowerCase();
        const text = cleanText(decodeHtmlEntities(cellMatch[2].replace(/<[^>]+>/g, ' ')));
        if (tag === 'th') ths.push(text);
        else tds.push(text);
      }
      if (ths.length > 0 && headers.length === 0) {
        headers = ths;
      } else if (tds.length > 0) {
        rows.push(tds);
      } else if (ths.length > 0) {
        rows.push(ths);
      }
    }
    if (headers.length === 0 && rows.length > 1) {
      headers = rows.shift();
    }
    if (headers.length > 0 || rows.length > 0) {
      tables.push({
        title: `جدول البيانات ${idx}`,
        columns: headers.length > 0 ? headers : rows[0].map((_, i) => `عمود ${i + 1}`),
        rows,
      });
      idx += 1;
    }
  }
  return tables;
}

/**
 * Parse a markdown report message (headings, maxp-card blocks, KPI bullets, pipe tables)
 * into a structured visual report specification.
 */
function parseMarkdownReportToSpec(markdown, meta = {}) {
  const raw = String(markdown || '');
  const lines = raw.split(/\r?\n/);

  let title = cleanText(meta.title || '');
  let periodLabel = cleanText(meta.periodLabel || '');
  const kpis = Array.isArray(meta.kpis) ? [...meta.kpis] : [];
  const tables = Array.isArray(meta.tables) ? [...meta.tables] : [];
  const highlights = Array.isArray(meta.highlights) ? [...meta.highlights] : [];
  const summaryParts = [];

  let currentHeading = '';
  const TABLE_SEP = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;

  const splitPipeRow = (line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => cleanText(c));

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (!trimmed) continue;

    // 1. maxp-card / a2ui-card JSON block
    if (trimmed.startsWith('```maxp-card') || trimmed.startsWith('```a2ui-card')) {
      const buf = [];
      let j = i + 1;
      while (j < lines.length && !(lines[j] ?? '').trim().startsWith('```')) {
        buf.push(lines[j] ?? '');
        j += 1;
      }
      try {
        const card = JSON.parse(buf.join('\n'));
        if (!title && card.title) title = cleanText(card.title);
        if (!periodLabel && card.subtitle) periodLabel = cleanText(card.subtitle);
        if (Array.isArray(card.metrics)) {
          for (const m of card.metrics) {
            if (m && m.label && m.value !== undefined) {
              kpis.push({
                label: cleanText(m.label),
                value: cleanText(String(m.value)),
                unit: m.unit ? cleanText(m.unit) : undefined,
                delta: m.delta !== undefined ? cleanText(String(m.delta)) : undefined,
              });
            }
          }
        }
      } catch {
        // ignore malformed block
      }
      i = j;
      continue;
    }

    // Skip other code fences
    if (trimmed.startsWith('```')) {
      let j = i + 1;
      while (j < lines.length && !(lines[j] ?? '').trim().startsWith('```')) j += 1;
      i = j;
      continue;
    }

    // 2. Headings
    const headingMatch = /^#{1,4}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const h = cleanText(headingMatch[1]);
      if (!title && trimmed.startsWith('# ')) {
        title = h;
      } else if (!title) {
        title = h;
      }
      currentHeading = h;
      continue;
    }

    // 3. Markdown pipe table
    const nextTrimmed = (lines[i + 1] ?? '').trim();
    if (trimmed.includes('|') && nextTrimmed.includes('|') && TABLE_SEP.test(nextTrimmed)) {
      const columns = splitPipeRow(trimmed);
      const rows = [];
      let j = i + 2;
      while (j < lines.length) {
        const rTrim = (lines[j] ?? '').trim();
        if (!rTrim || !rTrim.includes('|')) break;
        rows.push(splitPipeRow(rTrim));
        j += 1;
      }
      tables.push({
        title: currentHeading && currentHeading !== title ? currentHeading : `جدول ${tables.length + 1}`,
        columns,
        rows,
      });
      i = j - 1;
      continue;
    }

    // 4. Bullet / numbered lines -> detect KPI key:value or highlight
    const bulletMatch = /^(?:[-•*]|\d{1,3}[.)])\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      const itemText = cleanText(bulletMatch[1]);
      const kvMatch = /^([^:]{2,42}):\s*(.{1,40})$/.exec(itemText);
      if (kvMatch && kpis.length < 9 && /\d/.test(kvMatch[2])) {
        kpis.push({
          label: kvMatch[1].trim(),
          value: kvMatch[2].trim(),
        });
      } else if (itemText) {
        highlights.push(itemText);
      }
      continue;
    }

    // 5. Bold standalone line acting as section heading before a table
    if (/^\*\*[^*]+\*\*:?$/.test(trimmed)) {
      const boldText = cleanText(trimmed).replace(/:$/, '');
      if (!title) title = boldText;
      currentHeading = boldText;
      continue;
    }

    // 6. Plain prose -> period hint or summary
    const cleanedLine = cleanText(trimmed);
    if (!periodLabel && /(?:من|الفترة|أسبوع|week|202\d)/i.test(cleanedLine) && cleanedLine.length <= 70) {
      periodLabel = cleanedLine;
    } else if (cleanedLine && !/^\[.+\]\(.+\)$/.test(trimmed) && !/^!\[.*\]\(.+\)$/.test(trimmed)) {
      summaryParts.push(cleanedLine);
    }
  }

  return normalizeReportSpec({
    title: title || 'تقرير الأداء',
    subtitle: meta.subtitle || '',
    periodLabel,
    companyName: meta.companyName || '',
    currency: meta.currency || 'ج.م',
    timezone: meta.timezone || 'Africa/Cairo',
    generatedAt: meta.generatedAt,
    summary: meta.summary || summaryParts.slice(0, 3).join(' • '),
    kpis,
    tables,
    highlights: highlights.slice(0, 8),
  });
}

function extractReportSpecFromAgentReport(report, company = {}) {
  const m = report?.metrics && typeof report.metrics === 'object' ? report.metrics : {};
  const rawKpis = Array.isArray(m.kpis) ? m.kpis : [];
  const kpis = rawKpis.map((k) => ({
    label: cleanText(k.label || k.key || ''),
    value: cleanText(String(k.value ?? '—')),
    unit: k.unit ? cleanText(k.unit) : '',
    delta: k.delta !== undefined && k.delta !== null ? cleanText(String(k.delta)) : '',
  }));

  let tables = Array.isArray(m.tables)
    ? m.tables.map((t) => ({
        title: cleanText(t.title || 'جدول'),
        columns: Array.isArray(t.columns) ? t.columns.map(cleanText) : [],
        rows: Array.isArray(t.rows) ? t.rows.map((r) => (Array.isArray(r) ? r.map(cleanText) : [])) : [],
      }))
    : [];

  if (tables.length === 0 && Array.isArray(m.items) && m.items.length > 0) {
    tables.push({
      title: 'العناصر والتحديثات',
      columns: ['العنصر', 'الأهمية', 'الوسوم'],
      rows: m.items.slice(0, 30).map((it) => [
        cleanText(it.title || it.id || '—'),
        cleanText(it.severity || 'info'),
        Array.isArray(it.tags) ? it.tags.map(cleanText).join('، ') : '—',
      ]),
    });
  }

  if (tables.length === 0 && report?.html) {
    tables = extractHtmlTables(report.html);
  }

  if (Array.isArray(m.sources) && m.sources.length > 0) {
    tables.push({
      title: 'المصادر والتغطية',
      columns: ['المصدر', 'الحالة'],
      rows: m.sources.slice(0, 20).map((s) => [cleanText(s.name || '—'), cleanText(s.status || '—')]),
    });
  }

  return normalizeReportSpec({
    title: cleanText(report?.title || 'تقرير الوكيل'),
    subtitle: cleanText(report?.type?.name || ''),
    periodLabel: cleanText(report?.periodLabel || m.period || ''),
    companyName: cleanText(company?.name || ''),
    currency: company?.currency || 'ج.م',
    timezone: company?.timezone || 'Africa/Cairo',
    generatedAt: report?.createdAt || new Date(),
    summary: cleanText(report?.summary || ''),
    kpis,
    tables,
    highlights: Array.isArray(m.highlights) ? m.highlights.map(cleanText) : [],
  });
}

function normalizeReportSpec(input = {}) {
  const kpis = Array.isArray(input.kpis)
    ? input.kpis
        .filter((k) => k && (k.label || k.key) && k.value !== undefined)
        .slice(0, 12)
        .map((k) => ({
          label: cleanText(k.label || k.key),
          value: cleanText(String(k.value)),
          unit: k.unit ? cleanText(k.unit) : '',
          delta: k.delta !== undefined && k.delta !== null ? cleanText(String(k.delta)) : '',
          tone: k.tone || '',
        }))
    : [];

  const tables = Array.isArray(input.tables)
    ? input.tables
        .filter((t) => t && Array.isArray(t.columns) && t.columns.length > 0)
        .map((t) => ({
          title: cleanText(t.title || 'جدول البيانات'),
          columns: t.columns.map((c) => cleanText(c)),
          rows: Array.isArray(t.rows)
            ? t.rows.map((r) => t.columns.map((_, ci) => cleanText(Array.isArray(r) ? r[ci] ?? '—' : '—')))
            : [],
        }))
    : [];

  const highlights = Array.isArray(input.highlights)
    ? input.highlights.map((h) => cleanText(h)).filter(Boolean)
    : [];

  return {
    title: cleanText(input.title || 'تقرير الأداء'),
    subtitle: cleanText(input.subtitle || ''),
    periodLabel: cleanText(input.periodLabel || ''),
    companyName: cleanText(input.companyName || ''),
    currency: String(input.currency || 'ج.م').trim() || 'ج.م',
    timezone: String(input.timezone || 'Africa/Cairo').trim() || 'Africa/Cairo',
    generatedAt: formatLocalTimestamp(input.generatedAt, input.timezone || 'Africa/Cairo'),
    summary: cleanText(input.summary || ''),
    kpis,
    tables,
    highlights,
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const raw = String(text ?? '').trim();
  if (!raw) return ['—'];
  const words = raw.split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Hard-break a single long token
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

function classifyBadgeTone(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return null;
  if (/(scale|مضاعفة|مؤكد|مكتمل|تم التوصيل|delivered|confirmed|success|ok|نشط|active|^\+)/i.test(s)) {
    return { bg: PALETTE.successBg, text: PALETTE.successText };
  }
  if (/(kill|إيقاف|ملغي|ملغى|مرتجع|cancelled|canceled|returned|failed|فشل|high|critical|^-)/i.test(s)) {
    return { bg: PALETTE.dangerBg, text: PALETTE.dangerText };
  }
  if (/(watch|مراقبة|معلق|قيد|pending|medium|warn)/i.test(s)) {
    return { bg: PALETTE.warnBg, text: PALETTE.warnText };
  }
  return null;
}

function computeTableLayout(measureCtx, table) {
  const colCount = Math.max(1, table.columns.length);
  const minColW = Math.min(115, Math.floor(CONTENT_WIDTH / colCount));
  const rawWeights = table.columns.map((col, ci) => {
    measureCtx.font = `700 16px ${FONT_STACK}`;
    let maxW = Math.max(minColW, measureCtx.measureText(col).width + 28);
    measureCtx.font = `400 15px ${FONT_STACK}`;
    for (const row of table.rows.slice(0, 40)) {
      const val = String(row[ci] ?? '');
      maxW = Math.max(maxW, Math.min(320, measureCtx.measureText(val).width + 28));
    }
    return maxW;
  });
  const totalRaw = rawWeights.reduce((a, b) => a + b, 0) || CONTENT_WIDTH;
  const colWidths = rawWeights.map((w) => Math.max(76, (w / totalRaw) * CONTENT_WIDTH));
  // Re-normalize exact sum to CONTENT_WIDTH
  const sumW = colWidths.reduce((a, b) => a + b, 0);
  const scale = CONTENT_WIDTH / sumW;
  const normalizedWidths = colWidths.map((w) => w * scale);

  measureCtx.font = `700 15px ${FONT_STACK}`;
  const headerLinesList = table.columns.map((col, ci) => wrapLines(measureCtx, col, normalizedWidths[ci] - 20));
  const headerMaxLines = Math.max(1, ...headerLinesList.map((l) => l.length));
  const headerHeight = headerMaxLines * 22 + 20;

  measureCtx.font = `400 15px ${FONT_STACK}`;
  const rowMetas = table.rows.map((row) => {
    const cellLines = table.columns.map((_, ci) =>
      wrapLines(measureCtx, row[ci] ?? '—', normalizedWidths[ci] - 20),
    );
    const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
    const height = maxLines * 22 + 18;
    return { cellLines, height };
  });

  return { colWidths: normalizedWidths, headerLinesList, headerHeight, rowMetas };
}

/**
 * Build a sequence of drawing blocks for the report so both single-canvas PNG
 * and paginated multi-page PDF use the exact same visual geometry.
 */
function buildLayoutBlocks(spec) {
  ensureFontRegistered();
  const probe = createCanvas(10, 10);
  const ctx = probe.getContext('2d');
  ctx.direction = 'rtl';

  const blocks = [];

  // 1. Header Banner
  const headerHeight = spec.subtitle || spec.periodLabel ? 148 : 122;
  blocks.push({ kind: 'header', height: headerHeight, spec });

  // 2. Summary callout
  if (spec.summary) {
    ctx.font = `400 16px ${FONT_STACK}`;
    const summaryLines = wrapLines(ctx, spec.summary, CONTENT_WIDTH - 48);
    const h = summaryLines.length * 25 + 32;
    blocks.push({ kind: 'summary', height: h, lines: summaryLines });
  }

  // 3. KPI Cards (rows of up to 3 cards)
  if (spec.kpis.length > 0) {
    const cols = spec.kpis.length === 2 ? 2 : spec.kpis.length === 4 ? 2 : 3;
    const gap = 16;
    const cardW = (CONTENT_WIDTH - gap * (cols - 1)) / cols;
    const cardH = 112;
    for (let i = 0; i < spec.kpis.length; i += cols) {
      blocks.push({
        kind: 'kpiRow',
        height: cardH,
        cols,
        gap,
        cardW,
        items: spec.kpis.slice(i, i + cols),
      });
    }
  }

  // 4. Tables (split into tableStart + individual row chunks if a table is huge)
  for (const table of spec.tables) {
    const layout = computeTableLayout(ctx, table);
    blocks.push({
      kind: 'tableTitle',
      height: 44,
      title: table.title,
      rowCount: table.rows.length,
    });
    blocks.push({
      kind: 'tableHeader',
      height: layout.headerHeight,
      colWidths: layout.colWidths,
      headerLinesList: layout.headerLinesList,
    });
    if (table.rows.length === 0) {
      blocks.push({
        kind: 'tableEmpty',
        height: 48,
      });
    } else {
      table.rows.forEach((row, idx) => {
        blocks.push({
          kind: 'tableRow',
          height: layout.rowMetas[idx].height,
          row,
          rowIdx: idx,
          isLast: idx === table.rows.length - 1,
          colWidths: layout.colWidths,
          cellLines: layout.rowMetas[idx].cellLines,
          tableHeaderBlock: {
            height: layout.headerHeight,
            colWidths: layout.colWidths,
            headerLinesList: layout.headerLinesList,
            title: `${table.title} (تابع)`,
          },
        });
      });
    }
  }

  // 5. Highlights
  if (spec.highlights.length > 0) {
    ctx.font = `400 15px ${FONT_STACK}`;
    const wrapped = spec.highlights.map((h) => wrapLines(ctx, `• ${h}`, CONTENT_WIDTH - 48));
    const totalLines = wrapped.reduce((s, arr) => s + arr.length, 0);
    const h = 50 + totalLines * 24 + 16;
    blocks.push({ kind: 'highlights', height: h, wrapped });
  }

  return blocks;
}

function drawBlock(ctx, block, y, spec) {
  const xStart = PAGE_MARGIN;
  const xRight = PAGE_WIDTH - PAGE_MARGIN;

  if (block.kind === 'header') {
    const grad = ctx.createLinearGradient(xStart, y, xRight, y + block.height);
    grad.addColorStop(0, PALETTE.headerStart);
    grad.addColorStop(1, PALETTE.headerEnd);
    drawRoundedRect(ctx, xStart, y, CONTENT_WIDTH, block.height, 16);
    ctx.fillStyle = grad;
    ctx.fill();

    // Right company/brand pill
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    const companyBadge = spec.companyName ? `${spec.companyName} • MaxP` : 'MaxP Analytics';
    ctx.font = `600 14px ${FONT_STACK}`;
    const badgeW = Math.min(260, ctx.measureText(companyBadge).width + 28);
    drawRoundedRect(ctx, xRight - 28 - badgeW, y + 22, badgeW, 30, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.fillStyle = '#5eead4';
    ctx.fillText(companyBadge, xRight - 42, y + 42);

    // Title
    ctx.font = `700 26px ${FONT_STACK}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(spec.title, xRight - 28, y + 86, CONTENT_WIDTH - 260);

    // Meta line (period + currency + timestamp)
    const metaParts = [];
    if (spec.periodLabel) metaParts.push(`الفترة: ${spec.periodLabel}`);
    if (spec.subtitle && spec.subtitle !== spec.periodLabel) metaParts.push(spec.subtitle);
    metaParts.push(`العملة: ${spec.currency}`);
    metaParts.push(`تاريخ الإصدار (${spec.timezone}): ${spec.generatedAt}`);
    ctx.font = `400 14px ${FONT_STACK}`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(metaParts.join('   |   '), xRight - 28, y + block.height - 22, CONTENT_WIDTH - 56);
    ctx.restore();
    return;
  }

  if (block.kind === 'summary') {
    drawRoundedRect(ctx, xStart, y, CONTENT_WIDTH, block.height, 12);
    ctx.fillStyle = PALETTE.indigoSoft;
    ctx.fill();
    ctx.strokeStyle = '#c7d2fe';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Right accent strip
    drawRoundedRect(ctx, xRight - 6, y + 10, 4, block.height - 20, 2);
    ctx.fillStyle = PALETTE.indigo;
    ctx.fill();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = `400 16px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.textPrimary;
    block.lines.forEach((line, li) => {
      ctx.fillText(line, xRight - 22, y + 30 + li * 25);
    });
    ctx.restore();
    return;
  }

  if (block.kind === 'kpiRow') {
    const { items, cols, gap, cardW } = block;
    items.forEach((kpi, idx) => {
      // RTL: first card sits on the right side
      const cardX = xRight - cardW * (idx + 1) - gap * idx;
      drawRoundedRect(ctx, cardX, y, cardW, block.height, 12);
      ctx.fillStyle = PALETTE.cardBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Top accent bar
      drawRoundedRect(ctx, cardX + 14, y + 10, cardW - 28, 3.5, 2);
      ctx.fillStyle = idx % 2 === 0 ? PALETTE.accent : PALETTE.indigo;
      ctx.fill();

      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';

      // Label
      ctx.font = `600 14px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(kpi.label, cardX + cardW - 18, y + 38, cardW - 36);

      // Value + unit
      const valText = kpi.unit && !kpi.value.includes(kpi.unit) ? `${kpi.value} ${kpi.unit}` : kpi.value;
      ctx.font = `700 24px ${FONT_STACK}`;
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText(valText, cardX + cardW - 18, y + 76, cardW - 36);

      // Delta badge on left of card
      if (kpi.delta) {
        const tone = classifyBadgeTone(kpi.delta) || { bg: PALETTE.tableHeadBg, text: PALETTE.textSecondary };
        ctx.font = `700 13px ${FONT_STACK}`;
        const dW = Math.min(110, ctx.measureText(kpi.delta).width + 18);
        drawRoundedRect(ctx, cardX + 14, y + 20, dW, 24, 12);
        ctx.fillStyle = tone.bg;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = tone.text;
        ctx.fillText(kpi.delta, cardX + 14 + dW / 2, y + 37);
      }

      ctx.restore();
    });
    return;
  }

  if (block.kind === 'tableTitle') {
    drawRoundedRect(ctx, xStart, y, CONTENT_WIDTH, block.height, 10);
    ctx.fillStyle = PALETTE.headerStart;
    ctx.fill();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(block.title, xRight - 18, y + 28, CONTENT_WIDTH - 140);

    ctx.textAlign = 'left';
    ctx.font = `600 13px ${FONT_STACK}`;
    ctx.fillStyle = '#99f6e4';
    ctx.fillText(`${block.rowCount} صف`, xStart + 18, y + 27);
    ctx.restore();
    return;
  }

  if (block.kind === 'tableHeader') {
    ctx.fillStyle = PALETTE.tableHeadBg;
    ctx.fillRect(xStart, y, CONTENT_WIDTH, block.height);
    ctx.strokeStyle = PALETTE.borderStrong;
    ctx.lineWidth = 1;
    ctx.strokeRect(xStart, y, CONTENT_WIDTH, block.height);

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.textPrimary;

    let cursorRight = xRight;
    block.colWidths.forEach((colW, ci) => {
      const lines = block.headerLinesList[ci] || [''];
      lines.forEach((ln, li) => {
        ctx.fillText(ln, cursorRight - 12, y + 24 + li * 22, colW - 20);
      });
      cursorRight -= colW;
      if (ci < block.colWidths.length - 1) {
        ctx.beginPath();
        ctx.moveTo(cursorRight, y);
        ctx.lineTo(cursorRight, y + block.height);
        ctx.strokeStyle = PALETTE.border;
        ctx.stroke();
      }
    });
    ctx.restore();
    return;
  }

  if (block.kind === 'tableEmpty') {
    ctx.fillStyle = PALETTE.cardBg;
    ctx.fillRect(xStart, y, CONTENT_WIDTH, block.height);
    ctx.strokeStyle = PALETTE.border;
    ctx.strokeRect(xStart, y, CONTENT_WIDTH, block.height);
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = `400 15px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('لا توجد بيانات مسجلة في هذا الجدول', PAGE_WIDTH / 2, y + 30);
    ctx.restore();
    return;
  }

  if (block.kind === 'tableRow') {
    ctx.fillStyle = block.rowIdx % 2 === 1 ? PALETTE.tableZebra : PALETTE.cardBg;
    ctx.fillRect(xStart, y, CONTENT_WIDTH, block.height);
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(xStart, y, CONTENT_WIDTH, block.height);

    ctx.save();
    ctx.direction = 'rtl';
    let cursorRight = xRight;
    block.colWidths.forEach((colW, ci) => {
      const rawVal = block.row[ci] ?? '—';
      const tone = block.cellLines[ci]?.length === 1 ? classifyBadgeTone(rawVal) : null;
      if (tone && rawVal.length <= 22) {
        ctx.font = `700 14px ${FONT_STACK}`;
        const pillW = Math.min(colW - 16, ctx.measureText(rawVal).width + 20);
        const pillX = cursorRight - 10 - pillW;
        drawRoundedRect(ctx, pillX, y + 8, pillW, 26, 13);
        ctx.fillStyle = tone.bg;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.fillStyle = tone.text;
        ctx.fillText(rawVal, pillX + pillW / 2, y + 26, pillW - 10);
      } else {
        ctx.font = ci === 0 ? `600 15px ${FONT_STACK}` : `400 15px ${FONT_STACK}`;
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.textAlign = 'right';
        const lines = block.cellLines[ci] || ['—'];
        lines.forEach((ln, li) => {
          ctx.fillText(ln, cursorRight - 12, y + 24 + li * 22, colW - 20);
        });
      }
      cursorRight -= colW;
      if (ci < block.colWidths.length - 1) {
        ctx.beginPath();
        ctx.moveTo(cursorRight, y);
        ctx.lineTo(cursorRight, y + block.height);
        ctx.strokeStyle = PALETTE.border;
        ctx.stroke();
      }
    });
    ctx.restore();
    return;
  }

  if (block.kind === 'highlights') {
    drawRoundedRect(ctx, xStart, y, CONTENT_WIDTH, block.height, 12);
    ctx.fillStyle = PALETTE.cardBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.headerEnd;
    ctx.fillText('أبرز الملاحظات والتوصيات', xRight - 20, y + 32);

    ctx.font = `400 15px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.textSecondary;
    let lineY = y + 60;
    for (const lines of block.wrapped) {
      for (const ln of lines) {
        ctx.fillText(ln, xRight - 22, lineY, CONTENT_WIDTH - 44);
        lineY += 24;
      }
    }
    ctx.restore();
  }
}

function drawFooter(ctx, pageHeight, spec, pageInfo = null) {
  ctx.save();
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAGE_MARGIN, pageHeight - 44);
  ctx.lineTo(PAGE_WIDTH - PAGE_MARGIN, pageHeight - 44);
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.font = `400 13px ${FONT_STACK}`;
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(
    `MaxP Platform • ${spec.companyName || 'تقرير الوكيل'} • ${spec.generatedAt}`,
    PAGE_WIDTH - PAGE_MARGIN,
    pageHeight - 18,
  );
  if (pageInfo) {
    ctx.textAlign = 'left';
    ctx.fillText(`صفحة ${pageInfo.page} من ${pageInfo.total}`, PAGE_MARGIN, pageHeight - 18);
  }
  ctx.restore();
}

function blockGap(prevKind, nextKind) {
  if (prevKind === 'tableTitle' && nextKind === 'tableHeader') return 0;
  if (prevKind === 'tableHeader' && (nextKind === 'tableRow' || nextKind === 'tableEmpty')) return 0;
  if (prevKind === 'tableRow' && nextKind === 'tableRow') return 0;
  return 18;
}

/**
 * Render report specification to a single full-height PNG Buffer.
 */
async function renderReportVisualPng(specInput) {
  const spec = normalizeReportSpec(specInput);
  const blocks = buildLayoutBlocks(spec);

  let totalHeight = PAGE_MARGIN;
  blocks.forEach((b, idx) => {
    if (idx > 0) totalHeight += blockGap(blocks[idx - 1].kind, b.kind);
    totalHeight += b.height;
  });
  totalHeight += 64; // footer + bottom margin

  const canvas = createCanvas(PAGE_WIDTH, Math.max(420, totalHeight));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, PAGE_WIDTH, canvas.height);

  let y = PAGE_MARGIN;
  blocks.forEach((b, idx) => {
    if (idx > 0) y += blockGap(blocks[idx - 1].kind, b.kind);
    drawBlock(ctx, b, y, spec);
    y += b.height;
  });

  drawFooter(ctx, canvas.height, spec);
  return canvas.toBuffer('image/png');
}

/**
 * Render report specification to a multi-page A4 PDF Buffer (zero row clipping).
 */
async function renderReportVisualPdf(specInput) {
  const spec = normalizeReportSpec(specInput);
  const blocks = buildLayoutBlocks(spec);

  const usableBottom = A4_MAX_HEIGHT - 64;
  const pages = [];
  let current = [];
  let y = PAGE_MARGIN;

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const prev = current[current.length - 1];
    const gap = prev ? blockGap(prev.kind, b.kind) : 0;

    // Keep tableTitle + tableHeader + first row together when starting a table
    let minNeeded = gap + b.height;
    if (b.kind === 'tableTitle' && blocks[i + 1]?.kind === 'tableHeader') {
      minNeeded += blocks[i + 1].height + (blocks[i + 2]?.height || 0);
    }

    if (current.length > 0 && y + minNeeded > usableBottom) {
      pages.push(current);
      current = [];
      y = PAGE_MARGIN;
      // Repeat table header when continuing a table on a new page
      if (b.kind === 'tableRow' && b.tableHeaderBlock) {
        const contTitle = { kind: 'tableTitle', height: 40, title: b.tableHeaderBlock.title, rowCount: 'تابع' };
        const contHeader = {
          kind: 'tableHeader',
          height: b.tableHeaderBlock.height,
          colWidths: b.tableHeaderBlock.colWidths,
          headerLinesList: b.tableHeaderBlock.headerLinesList,
        };
        current.push(contTitle, contHeader);
        y += contTitle.height + contHeader.height;
      }
    } else {
      y += gap;
    }

    current.push(b);
    y += b.height;
  }
  if (current.length > 0) pages.push(current);

  const pagePngs = pages.map((pageBlocks, pIdx) => {
    const canvas = createCanvas(PAGE_WIDTH, A4_MAX_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, PAGE_WIDTH, A4_MAX_HEIGHT);

    let py = PAGE_MARGIN;
    pageBlocks.forEach((b, idx) => {
      if (idx > 0) py += blockGap(pageBlocks[idx - 1].kind, b.kind);
      drawBlock(ctx, b, py, spec);
      py += b.height;
    });

    drawFooter(ctx, A4_MAX_HEIGHT, spec, { page: pIdx + 1, total: pages.length });
    return canvas.toBuffer('image/png');
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: {
        Title: spec.title,
        Author: spec.companyName || 'MaxP Platform',
      },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    pagePngs.forEach((pngBuf, idx) => {
      if (idx > 0) doc.addPage();
      doc.image(pngBuf, 0, 0, {
        width: doc.page.width,
        height: doc.page.height,
      });
    });

    doc.end();
  });
}

function getPublicBaseUrl(req = null) {
  const envUrl =
    process.env.PUBLIC_BASE_URL ||
    (process.env.WEBHOOK_BASE_URL ? process.env.WEBHOOK_BASE_URL.replace(/\/webhooks\/?$/i, '') : '') ||
    process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req && typeof req.get === 'function' && req.get('host')) {
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    return `${proto}://${req.get('host')}`.replace(/\/+$/, '');
  }
  return 'https://maxp.online';
}

function sanitizeSlug(raw) {
  const cleaned = String(raw || 'report')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'report';
}

/**
 * Render and persist report export files under /uploads/reports/<companyId>/
 * so links work identically in chat UI, browser downloads, merchant inbox, and WhatsApp.
 */
async function saveReportExportFiles({ companyId, spec, formats = ['png', 'pdf'], req = null, slugHint = 'report' }) {
  const safeCompany = String(companyId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  const dir = path.join(UPLOADS_REPORTS_ROOT, safeCompany);
  fs.mkdirSync(dir, { recursive: true });

  const token = crypto.randomBytes(10).toString('hex');
  const slug = sanitizeSlug(slugHint);
  const stamp = new Date().toISOString().slice(0, 10);
  const filenameBase = `${slug}-${stamp}-${token}`;
  const baseUrl = getPublicBaseUrl(req);

  const normalized = normalizeReportSpec(spec);
  const result = {
    filenameBase,
    title: normalized.title,
    periodLabel: normalized.periodLabel,
    generatedAt: normalized.generatedAt,
    pngPath: null,
    pngRelativeUrl: null,
    pngUrl: null,
    pdfPath: null,
    pdfRelativeUrl: null,
    pdfUrl: null,
  };

  if (formats.includes('png')) {
    const pngBuffer = await renderReportVisualPng(normalized);
    const pngName = `${filenameBase}.png`;
    const pngPath = path.join(dir, pngName);
    fs.writeFileSync(pngPath, pngBuffer);
    result.pngPath = pngPath;
    result.pngRelativeUrl = `/uploads/reports/${safeCompany}/${pngName}`;
    result.pngUrl = `${baseUrl}${result.pngRelativeUrl}`;
  }

  if (formats.includes('pdf')) {
    const pdfBuffer = await renderReportVisualPdf(normalized);
    const pdfName = `${filenameBase}.pdf`;
    const pdfPath = path.join(dir, pdfName);
    fs.writeFileSync(pdfPath, pdfBuffer);
    result.pdfPath = pdfPath;
    result.pdfRelativeUrl = `/uploads/reports/${safeCompany}/${pdfName}`;
    result.pdfUrl = `${baseUrl}${result.pdfRelativeUrl}`;
  }

  return result;
}

/**
 * Unified orchestration helper: resolve spec from reportId / markdown / structured spec,
 * render & persist PNG/PDF files, and optionally share to merchant inbox and/or WhatsApp.
 */
async function exportAndShareReport({
  companyId,
  reportId = null,
  markdown = null,
  spec = null,
  format = 'both',
  shareToInbox = false,
  whatsappPhone = null,
  req = null,
}) {
  if (!companyId) {
    const err = new Error('معرف الشركة مطلوب');
    err.statusCode = 400;
    throw err;
  }

  const { getSharedPrismaClient } = require('../sharedDatabase');
  const prisma = getSharedPrismaClient();

  const company = prisma?.company?.findUnique
    ? await prisma.company
        .findUnique({
          where: { id: companyId },
          select: { id: true, name: true, currency: true, timezone: true, phone: true },
        })
        .catch(() => null)
    : null;

  let resolvedSpec;
  let slugHint = 'report';

  if (reportId) {
    const report = prisma?.agentReport?.findFirst
      ? await prisma.agentReport.findFirst({
          where: { id: String(reportId).trim(), companyId },
          include: { type: { select: { id: true, slug: true, name: true } } },
        })
      : null;
    if (!report) {
      const err = new Error('التقرير غير موجود');
      err.statusCode = 404;
      throw err;
    }
    slugHint = report.slug || 'agent-report';
    resolvedSpec = extractReportSpecFromAgentReport(report, company || {});
  } else if (markdown && String(markdown).trim()) {
    resolvedSpec = parseMarkdownReportToSpec(markdown, {
      ...(spec && typeof spec === 'object' ? spec : {}),
      companyName: spec?.companyName || company?.name || '',
      currency: spec?.currency || company?.currency || 'ج.م',
      timezone: spec?.timezone || company?.timezone || 'Africa/Cairo',
    });
    slugHint = spec?.slugHint || 'chat-report';
  } else {
    resolvedSpec = normalizeReportSpec({
      ...(spec && typeof spec === 'object' ? spec : {}),
      companyName: spec?.companyName || company?.name || '',
      currency: spec?.currency || company?.currency || 'ج.م',
      timezone: spec?.timezone || company?.timezone || 'Africa/Cairo',
    });
    slugHint = spec?.slugHint || 'visual-report';
  }

  const fmt = String(format || 'both').trim().toLowerCase();
  const formats = fmt === 'png' ? ['png'] : fmt === 'pdf' ? ['pdf'] : ['png', 'pdf'];

  const saved = await saveReportExportFiles({
    companyId,
    spec: resolvedSpec,
    formats,
    req,
    slugHint,
  });

  let sharedInbox = false;
  if (shareToInbox) {
    try {
      const { createNotification } = require('../notificationService');
      await createNotification({
        companyId,
        title: `تقرير جاهز للتحميل: ${resolvedSpec.title}`,
        body: `تم تجهيز التقرير (${resolvedSpec.periodLabel || saved.generatedAt}) بصيغة ${formats.join(' / ').toUpperCase()}.`,
        type: 'SYSTEM',
        metadata: {
          reportId: reportId || null,
          pngUrl: saved.pngUrl,
          pdfUrl: saved.pdfUrl,
          pngRelativeUrl: saved.pngRelativeUrl,
          pdfRelativeUrl: saved.pdfRelativeUrl,
          generatedAt: saved.generatedAt,
        },
      });
      sharedInbox = true;
    } catch (notifErr) {
      console.warn('⚠️ [ReportVisualExport] Inbox notification failed:', notifErr.message);
    }
  }

  let whatsappResult = { sent: false, error: null };
  const targetPhone =
    whatsappPhone && String(whatsappPhone).trim().toLowerCase() === 'company'
      ? company?.phone || ''
      : String(whatsappPhone || '').trim();

  if (targetPhone) {
    try {
      const session = prisma?.whatsAppSession?.findFirst
        ? await prisma.whatsAppSession.findFirst({
            where: { companyId, status: 'CONNECTED' },
            orderBy: { lastConnectedAt: 'desc' },
          })
        : null;
      if (!session) {
        whatsappResult = { sent: false, error: 'لا توجد جلسة واتساب متصلة للشركة حالياً' };
      } else {
        const { WhatsAppMessageHandler } = require('../whatsapp');
        const digits = targetPhone.replace(/\D/g, '');
        const jid = `${digits}@s.whatsapp.net`;
        const caption = `📊 ${resolvedSpec.title}${resolvedSpec.periodLabel ? ` (${resolvedSpec.periodLabel})` : ''}`;
        if (saved.pngUrl) {
          await WhatsAppMessageHandler.sendImage(
            session.id,
            jid,
            { url: saved.pngUrl, filePath: saved.pngPath, mimetype: 'image/png' },
            caption,
            { isAIResponse: true },
          );
        }
        if (saved.pdfUrl) {
          await WhatsAppMessageHandler.sendDocument(
            session.id,
            jid,
            {
              url: saved.pdfUrl,
              filePath: saved.pdfPath,
              mimetype: 'application/pdf',
              fileName: `${saved.filenameBase}.pdf`,
            },
            { caption: saved.pngUrl ? '' : caption },
          );
        }
        whatsappResult = { sent: true, error: null, phone: digits };
      }
    } catch (waErr) {
      whatsappResult = { sent: false, error: waErr.message };
    }
  }

  return {
    ...saved,
    spec: resolvedSpec,
    sharedInbox,
    whatsapp: whatsappResult,
  };
}

module.exports = {
  parseMarkdownReportToSpec,
  extractReportSpecFromAgentReport,
  normalizeReportSpec,
  renderReportVisualPng,
  renderReportVisualPdf,
  saveReportExportFiles,
  exportAndShareReport,
  extractHtmlTables,
};
