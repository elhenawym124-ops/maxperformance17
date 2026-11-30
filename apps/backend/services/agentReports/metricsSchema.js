const crypto = require('crypto');

const ALLOWED_SEVERITIES = new Set(['high', 'medium', 'info', 'low', 'critical']);

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function isNonNegativeNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

/**
 * Validates structured report metrics against the ARC-1 contract.
 * @param {unknown} metrics
 * @returns {{ ok: boolean, errors: string[] }}
 */
function validateMetrics(metrics) {
  const errors = [];

  if (!isPlainObject(metrics)) {
    return { ok: false, errors: ['metrics must be a non-null JSON object'] };
  }

  if (!isNonEmptyString(metrics.period)) {
    errors.push('metrics.period must be a non-empty string');
  }

  // kpis
  if (!Array.isArray(metrics.kpis)) {
    errors.push('metrics.kpis must be an array');
  } else {
    metrics.kpis.forEach((kpi, idx) => {
      if (!isPlainObject(kpi)) {
        errors.push(`metrics.kpis[${idx}] must be an object`);
        return;
      }
      if (!isNonEmptyString(kpi.key)) {
        errors.push(`metrics.kpis[${idx}].key must be a non-empty string`);
      }
      if (!isNonEmptyString(kpi.label)) {
        errors.push(`metrics.kpis[${idx}].label must be a non-empty string`);
      }
      const validValue =
        (typeof kpi.value === 'number' && Number.isFinite(kpi.value)) ||
        (typeof kpi.value === 'string' && kpi.value.trim().length > 0);
      if (!validValue) {
        errors.push(`metrics.kpis[${idx}].value must be a finite number or non-empty string`);
      }
      if (kpi.unit !== undefined && kpi.unit !== null && typeof kpi.unit !== 'string') {
        errors.push(`metrics.kpis[${idx}].unit must be a string`);
      }
      if (
        kpi.delta !== undefined &&
        kpi.delta !== null &&
        typeof kpi.delta !== 'string' &&
        !(typeof kpi.delta === 'number' && Number.isFinite(kpi.delta))
      ) {
        errors.push(`metrics.kpis[${idx}].delta must be a string or finite number`);
      }
    });
  }

  // items
  if (!Array.isArray(metrics.items)) {
    errors.push('metrics.items must be an array');
  } else {
    metrics.items.forEach((item, idx) => {
      if (!isPlainObject(item)) {
        errors.push(`metrics.items[${idx}] must be an object`);
        return;
      }
      if (!isNonEmptyString(item.id)) {
        errors.push(`metrics.items[${idx}].id must be a non-empty string`);
      }
      if (!isNonEmptyString(item.title)) {
        errors.push(`metrics.items[${idx}].title must be a non-empty string`);
      }
      if (item.url !== undefined && item.url !== null && typeof item.url !== 'string') {
        errors.push(`metrics.items[${idx}].url must be a string`);
      }
      if (item.severity !== undefined && item.severity !== null) {
        if (
          typeof item.severity !== 'string' ||
          !ALLOWED_SEVERITIES.has(item.severity.trim().toLowerCase())
        ) {
          errors.push(`metrics.items[${idx}].severity must be one of: high, medium, info`);
        }
      }
      if (item.tags !== undefined && item.tags !== null) {
        if (!Array.isArray(item.tags) || item.tags.some((t) => typeof t !== 'string')) {
          errors.push(`metrics.items[${idx}].tags must be an array of strings`);
        }
      }
    });
  }

  // sources
  if (!Array.isArray(metrics.sources)) {
    errors.push('metrics.sources must be an array');
  } else {
    metrics.sources.forEach((src, idx) => {
      if (!isPlainObject(src)) {
        errors.push(`metrics.sources[${idx}] must be an object`);
        return;
      }
      if (!isNonEmptyString(src.name)) {
        errors.push(`metrics.sources[${idx}].name must be a non-empty string`);
      }
      if (!isNonEmptyString(src.status)) {
        errors.push(`metrics.sources[${idx}].status must be a non-empty string`);
      }
      if (src.url !== undefined && src.url !== null && typeof src.url !== 'string') {
        errors.push(`metrics.sources[${idx}].url must be a string`);
      }
      if (src.fetchedAt !== undefined && src.fetchedAt !== null && typeof src.fetchedAt !== 'string') {
        errors.push(`metrics.sources[${idx}].fetchedAt must be a string`);
      }
    });
  }

  // coverage
  if (!isPlainObject(metrics.coverage)) {
    errors.push('metrics.coverage must be a non-null object');
  } else {
    const covFields = ['sourcesOk', 'sourcesTotal', 'itemsNew', 'windowHours'];
    for (const field of covFields) {
      if (!isNonNegativeNumber(metrics.coverage[field])) {
        errors.push(`metrics.coverage.${field} must be a non-negative number`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validates optional tags array (<= 20 items, each string <= 40 chars).
 * @param {unknown} tags
 * @returns {{ ok: boolean, tags: string[], errors: string[] }}
 */
function validateTags(tags) {
  if (tags === undefined) {
    return { ok: true, tags: [], errors: [] };
  }
  if (!Array.isArray(tags)) {
    return { ok: false, tags: [], errors: ['tags must be an array of strings'] };
  }
  const errors = [];
  if (tags.length > 20) {
    errors.push('tags must contain at most 20 items');
  }
  const normalized = [];
  tags.forEach((tag, idx) => {
    if (typeof tag !== 'string') {
      errors.push(`tags[${idx}] must be a string`);
      return;
    }
    const trimmed = tag.trim();
    if (trimmed.length === 0 || trimmed.length > 40) {
      errors.push(`tags[${idx}] must be 1..40 characters`);
      return;
    }
    normalized.push(trimmed);
  });

  return { ok: errors.length === 0, tags: normalized, errors };
}

function decodeBasicEntities(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/**
 * Derives baseline structured metrics from legacy HTML report content.
 * @param {string} html
 * @param {{ periodLabel?: string, createdAt?: string|Date }} [meta]
 */
function deriveMetricsFromHtml(html, meta = {}) {
  let period = '';
  if (isNonEmptyString(meta?.periodLabel)) {
    period = meta.periodLabel.trim();
  } else if (meta?.createdAt) {
    const d = new Date(meta.createdAt);
    if (!Number.isNaN(d.getTime())) {
      period = d.toISOString().slice(0, 10);
    }
  }
  if (!period) {
    period = new Date().toISOString().slice(0, 10);
  }

  const items = [];
  const domainMap = new Map(); // domain -> origin

  const sourceHtml = typeof html === 'string' ? html : '';
  const anchorRe = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRe.exec(sourceHtml)) !== null) {
    const rawUrl = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (!rawUrl || rawUrl.startsWith('#') || /^javascript:/i.test(rawUrl) || /^mailto:/i.test(rawUrl) || /^tel:/i.test(rawUrl)) {
      continue;
    }

    let domain = '';
    if (/^https?:\/\//i.test(rawUrl)) {
      try {
        const parsed = new URL(rawUrl);
        domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
        if (domain && !domainMap.has(domain)) {
          domainMap.set(domain, parsed.origin);
        }
      } catch {
        // Ignore malformed URL for source extraction, keep item
      }
    }

    const innerText = decodeBasicEntities(String(match[4] || '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    const title = innerText || domain || rawUrl;
    const id = crypto
      .createHash('sha1')
      .update(`${rawUrl}|${title}|${items.length}`)
      .digest('hex')
      .slice(0, 10);

    items.push({
      id,
      title,
      url: rawUrl,
      severity: 'info',
    });
  }

  const sources = Array.from(domainMap.entries()).map(([domain, origin]) => ({
    name: domain,
    url: origin,
    status: 'ok',
  }));

  const coverage = {
    sourcesOk: sources.length,
    sourcesTotal: sources.length,
    itemsNew: items.length,
    windowHours: 24,
  };

  const kpis = [
    { key: 'items_new', label: 'العناصر المستخرجة', value: items.length },
    { key: 'sources_total', label: 'المصادر', value: sources.length },
  ];

  return {
    period,
    kpis,
    items,
    sources,
    coverage,
  };
}

module.exports = {
  validateMetrics,
  validateTags,
  deriveMetricsFromHtml,
};
