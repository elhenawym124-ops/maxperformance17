/**
 * Helpers for Agent Reports API (ARC-1 Phase 1):
 * - Query date & tag filter parsing
 * - createdBy PII/email sanitization
 * - CSV / Markdown report exporters
 * - Cross-report change feed aggregation with legacy fallback
 */

const CSV_HEADER =
  'id,title,type_slug,type_name,period_label,status,tags,created_at,summary,kpis,items_count,sources_ok,sources_total';

function resolveCreatedBy(user) {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  if (name && !name.includes('@')) {
    return name;
  }
  return 'وكيل';
}

function sanitizeCreatedBy(value) {
  if (value === null || value === undefined) return value;
  const str = String(value).trim();
  if (!str || str.includes('@')) {
    return 'وكيل';
  }
  return str;
}

function parseDateBoundary(raw, isEnd = false) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const iso = `${trimmed}T${isEnd ? '23:59:59.999' : '00:00:00.000'}Z`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseTagsFilter(rawTag) {
  if (!rawTag) return [];
  const list = Array.isArray(rawTag) ? rawTag : [rawTag];
  const set = new Set();
  for (const entry of list) {
    if (entry === null || entry === undefined) continue;
    for (const part of String(entry).split(',')) {
      const trimmed = part.trim();
      if (trimmed) set.add(trimmed);
    }
  }
  return Array.from(set);
}

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatKpisInline(kpis) {
  if (!Array.isArray(kpis) || kpis.length === 0) return '';
  return kpis
    .map((k) => {
      const name = k.label || k.key || '';
      const val = k.value ?? '';
      const unit = k.unit ? ` ${k.unit}` : '';
      return `${name}: ${val}${unit}`;
    })
    .join(' | ');
}

function formatReportCsvRow(report) {
  const m = report.metrics && typeof report.metrics === 'object' ? report.metrics : null;
  const kpis = Array.isArray(m?.kpis) ? m.kpis : [];
  const items = Array.isArray(m?.items) ? m.items : [];
  const coverage = m?.coverage && typeof m.coverage === 'object' ? m.coverage : {};
  const tags = Array.isArray(report.tags) ? report.tags : [];
  const createdAt = report.createdAt ? new Date(report.createdAt).toISOString() : '';

  return [
    report.id || '',
    report.title || '',
    report.type?.slug || '',
    report.type?.name || '',
    report.periodLabel || '',
    report.status || '',
    tags.join('|'),
    createdAt,
    report.summary || '',
    formatKpisInline(kpis),
    items.length,
    coverage.sourcesOk ?? 0,
    coverage.sourcesTotal ?? 0,
  ]
    .map(csvEscape)
    .join(',');
}

function formatReportCsv(report) {
  return `${CSV_HEADER}\n${formatReportCsvRow(report)}`;
}

function escapeMdCell(val) {
  return String(val ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function formatReportMarkdown(report) {
  const m = report.metrics && typeof report.metrics === 'object' ? report.metrics : null;
  const kpis = Array.isArray(m?.kpis) ? m.kpis : [];
  const items = Array.isArray(m?.items) ? m.items : [];
  const sources = Array.isArray(m?.sources) ? m.sources : [];
  const coverage = m?.coverage && typeof m.coverage === 'object' ? m.coverage : null;
  const tags = Array.isArray(report.tags) ? report.tags : [];
  const createdAt = report.createdAt ? new Date(report.createdAt).toISOString() : '';

  const lines = [];
  lines.push(`# ${report.title || 'تقرير الوكيل'}`);
  lines.push('');
  lines.push(`- **النوع:** ${report.type?.name || report.type?.slug || '-'}`);
  lines.push(`- **الفترة:** ${report.periodLabel || m?.period || '-'}`);
  lines.push(`- **الحالة:** ${report.status || 'PUBLISHED'}`);
  lines.push(`- **التاريخ:** ${createdAt || '-'}`);
  lines.push(`- **المُنشئ:** ${sanitizeCreatedBy(report.createdBy) || 'وكيل'}`);
  if (tags.length > 0) {
    lines.push(`- **الوسوم:** ${tags.join(', ')}`);
  }

  if (report.summary) {
    lines.push('');
    lines.push('## الملخص');
    lines.push(report.summary);
  }

  lines.push('');
  lines.push('## مؤشرات الأداء (KPIs)');
  if (kpis.length === 0) {
    lines.push('_لا توجد مؤشرات أداء مسجلة._');
  } else {
    lines.push('| المؤشر | القيمة | الوحدة | التغير |');
    lines.push('| --- | --- | --- | --- |');
    for (const k of kpis) {
      lines.push(
        `| ${escapeMdCell(k.label || k.key)} | ${escapeMdCell(k.value)} | ${escapeMdCell(k.unit || '-')} | ${escapeMdCell(k.delta ?? '-')} |`,
      );
    }
  }

  lines.push('');
  lines.push('## العناصر والتحديثات');
  if (items.length === 0) {
    lines.push('_لا توجد عناصر مسجلة._');
  } else {
    for (const item of items) {
      const titlePart = item.url ? `[${item.title}](${item.url})` : item.title;
      const sevPart = item.severity ? ` (${item.severity})` : '';
      const tagPart = Array.isArray(item.tags) && item.tags.length > 0 ? ` — ${item.tags.join(', ')}` : '';
      lines.push(`- ${titlePart}${sevPart}${tagPart}`);
    }
  }

  lines.push('');
  lines.push('## المصادر');
  if (sources.length === 0) {
    lines.push('_لا توجد مصادر مسجلة._');
  } else {
    lines.push('| المصدر | الحالة | الرابط |');
    lines.push('| --- | --- | --- |');
    for (const s of sources) {
      lines.push(`| ${escapeMdCell(s.name)} | ${escapeMdCell(s.status)} | ${escapeMdCell(s.url || '-')} |`);
    }
  }

  lines.push('');
  lines.push('## التغطية (Coverage)');
  if (!coverage) {
    lines.push('_لا توجد بيانات تغطية مسجلة._');
  } else {
    lines.push('| المقياس | القيمة |');
    lines.push('| --- | --- |');
    lines.push(`| المصادر الناجحة (sourcesOk) | ${escapeMdCell(coverage.sourcesOk ?? 0)} |`);
    lines.push(`| إجمالي المصادر (sourcesTotal) | ${escapeMdCell(coverage.sourcesTotal ?? 0)} |`);
    lines.push(`| العناصر الجديدة (itemsNew) | ${escapeMdCell(coverage.itemsNew ?? 0)} |`);
    lines.push(`| نافذة الساعات (windowHours) | ${escapeMdCell(coverage.windowHours ?? 24)} |`);
  }

  return lines.join('\n');
}

function normalizeSeverity(raw) {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'high' || s === 'critical') return 'high';
  if (s === 'medium' || s === 'warn' || s === 'warning') return 'medium';
  return 'info';
}

function collectReportChanges(reports, { fromDate, toDate, limit = 50 }) {
  const rawItems = [];

  for (const report of reports) {
    const typeSlug = report.type?.slug || 'unknown';
    const typeName = report.type?.name || typeSlug;
    const dateIso = report.createdAt ? new Date(report.createdAt).toISOString() : new Date().toISOString();
    const metrics = report.metrics && typeof report.metrics === 'object' ? report.metrics : null;

    if (metrics && Array.isArray(metrics.items)) {
      metrics.items.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const entry = {
          id: item.id ? String(item.id) : `${report.id}-${idx}`,
          title: String(item.title || report.title || ''),
          severity: normalizeSeverity(item.severity),
          typeSlug,
          typeName,
          reportId: report.id,
          reportTitle: report.title,
          date: dateIso,
        };
        if (item.url) entry.url = item.url;
        rawItems.push(entry);
      });
    } else {
      // Legacy fallback for reports without structured metrics
      const fallback = {
        id: `report-${report.id}`,
        title: report.title,
        severity: 'info',
        typeSlug,
        typeName,
        reportId: report.id,
        reportTitle: report.title,
        date: dateIso,
      };
      if (report.summary) {
        fallback.summary = report.summary;
      }
      rawItems.push(fallback);
    }
  }

  // Dedupe by item.id || item.url || reportId+title
  const seen = new Set();
  const deduped = [];
  for (const item of rawItems) {
    const key = item.id || item.url || `${item.reportId}:${item.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  deduped.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const finalItems = deduped.slice(0, limit);
  const byType = {};
  for (const item of finalItems) {
    byType[item.typeSlug] = (byType[item.typeSlug] || 0) + 1;
  }

  return {
    items: finalItems,
    totals: {
      changes: finalItems.length,
      byType,
    },
    range: {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
    },
  };
}

module.exports = {
  CSV_HEADER,
  resolveCreatedBy,
  sanitizeCreatedBy,
  parseDateBoundary,
  parseTagsFilter,
  csvEscape,
  formatReportCsv,
  formatReportCsvRow,
  formatReportMarkdown,
  collectReportChanges,
};
