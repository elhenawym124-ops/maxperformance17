/**
 * Lighthouse CI theme gate config + theme-specific JS transfer budget checker.
 *
 * Usage as LHCI config:
 *   LHCI_URL="http://127.0.0.1:5199/store?companyId=company123&previewTheme=<id>&previewSource=marketplace&preview=1&lang=ar" \
 *     npx --yes @lhci/cli@0.14.x autorun --config=scripts/lighthouse-theme-gate.cjs
 *
 * Usage as post-run theme-JS checker:
 *   node scripts/lighthouse-theme-gate.cjs --check-theme-js <themeId> [--report-dir .lhci-report]
 */
const fs = require('node:fs');
const path = require('node:path');

const THEME_JS_BUDGET_BYTES = 256000;

const isLhciProcess = process.argv.some((arg) => /lhci/i.test(String(arg)));
const lhciUrl = (process.env.LHCI_URL || '').trim();

if (isLhciProcess && !lhciUrl) {
  throw new Error(
    'LHCI_URL environment variable is required (e.g. http://127.0.0.1:5199/store?companyId=company123&previewTheme=<id>&previewSource=marketplace&preview=1&lang=ar)',
  );
}

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extractThemeIdFromUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl, 'http://127.0.0.1');
    const id = parsed.searchParams.get('previewTheme');
    return id && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
};

/**
 * Sums transferSize of network requests whose URL filename matches the current
 * theme id (tpl-<id> / <themeId>) and ends in .js or .mjs.
 * Shared app/vendor bundles are excluded because they do not match the theme id.
 *
 * @param {object} lhrJson - Lighthouse result object (LHR)
 * @param {string} [explicitThemeId] - Optional theme id override
 * @returns {{ bytes: number, over: boolean, budget: number, themeId: string | null, matchedFiles: Array<{ url: string, bytes: number }> }}
 */
const checkThemeJs = (lhrJson, explicitThemeId) => {
  const resolvedThemeId =
    (explicitThemeId && String(explicitThemeId).trim()) ||
    extractThemeIdFromUrl(lhrJson?.finalDisplayedUrl) ||
    extractThemeIdFromUrl(lhrJson?.finalUrl) ||
    extractThemeIdFromUrl(lhrJson?.requestedUrl) ||
    extractThemeIdFromUrl(process.env.LHCI_URL) ||
    null;

  if (!resolvedThemeId) {
    return {
      bytes: 0,
      over: false,
      budget: THEME_JS_BUDGET_BYTES,
      themeId: null,
      matchedFiles: [],
    };
  }

  const normalized = resolvedThemeId.toLowerCase();
  const candidates = normalized.startsWith('tpl-')
    ? [normalized]
    : [normalized, `tpl-${normalized}`];
  const candidateMatchers = candidates.map(
    (id) => new RegExp(`(?:^|[-_.])${escapeRegExp(id)}(?:[-_.]|$)`, 'i'),
  );

  const items = lhrJson?.audits?.['network-requests']?.details?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return {
      bytes: 0,
      over: false,
      budget: THEME_JS_BUDGET_BYTES,
      themeId: resolvedThemeId,
      matchedFiles: [],
    };
  }

  let bytes = 0;
  const matchedFiles = [];

  for (const item of items) {
    const rawUrl = item?.url;
    if (!rawUrl || typeof rawUrl !== 'string') continue;
    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) continue;

    let filename = '';
    try {
      const parsed = new URL(rawUrl, 'http://127.0.0.1');
      filename = path.posix.basename(parsed.pathname).toLowerCase();
    } catch {
      continue;
    }

    if (!/\.(?:js|mjs)$/i.test(filename)) continue;

    const baseWithoutExt = filename.replace(/\.(?:js|mjs)$/i, '');
    const isThemeFile = candidateMatchers.some((re) => re.test(baseWithoutExt));
    if (!isThemeFile) continue;

    const transferBytes = Number(item.transferSize) || 0;
    bytes += transferBytes;
    matchedFiles.push({ url: rawUrl, bytes: transferBytes });
  }

  return {
    bytes,
    over: bytes > THEME_JS_BUDGET_BYTES,
    budget: THEME_JS_BUDGET_BYTES,
    themeId: resolvedThemeId,
    matchedFiles,
  };
};

const config = {
  ci: {
    collect: {
      url: lhciUrl ? [lhciUrl] : [],
      numberOfRuns: 3,
      settings: {
        preset: 'desktop',
        chromeFlags: '--headless=new --no-sandbox',
      },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'errors-in-console': 'off',
        'uses-responsive-images': 'off',
        'unused-javascript': 'off',
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lhci-report',
    },
  },
  THEME_JS_BUDGET_BYTES,
  checkThemeJs,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const checkIdx = args.indexOf('--check-theme-js');
  if (checkIdx === -1) {
    if (!lhciUrl) {
      console.error(
        'ERROR LHCI_URL environment variable is required when running Lighthouse gate',
      );
      process.exit(1);
    }
    console.log(JSON.stringify(config.ci, null, 2));
    process.exit(0);
  }

  const themeId = args[checkIdx + 1];
  if (!themeId || themeId.startsWith('--')) {
    console.error('ERROR --check-theme-js requires <themeId>');
    process.exit(1);
  }

  const dirIdx = args.indexOf('--report-dir');
  const reportDir = path.resolve(
    dirIdx >= 0 && args[dirIdx + 1] ? args[dirIdx + 1] : '.lhci-report',
  );

  if (!fs.existsSync(reportDir)) {
    console.error(`ERROR LHCI report directory not found: ${reportDir}`);
    process.exit(1);
  }

  const lhrFiles = fs
    .readdirSync(reportDir)
    .filter((f) => /^lhr-.*\.json$/i.test(f))
    .sort()
    .map((f) => path.join(reportDir, f));

  if (lhrFiles.length === 0) {
    console.error(`ERROR no lhr-*.json files found in ${reportDir}`);
    process.exit(1);
  }

  const matchingRuns = [];
  for (const file of lhrFiles) {
    const lhr = JSON.parse(fs.readFileSync(file, 'utf8'));
    const runThemeId =
      extractThemeIdFromUrl(lhr.finalDisplayedUrl) ||
      extractThemeIdFromUrl(lhr.finalUrl) ||
      extractThemeIdFromUrl(lhr.requestedUrl);
    if (!runThemeId || runThemeId === themeId) {
      matchingRuns.push({ file, lhr });
    }
  }

  if (matchingRuns.length === 0) {
    console.error(`ERROR no LHR reports matched theme "${themeId}" in ${reportDir}`);
    process.exit(1);
  }

  let maxBytes = 0;
  let anyOver = false;
  for (const { lhr } of matchingRuns) {
    const res = checkThemeJs(lhr, themeId);
    if (res.bytes > maxBytes) maxBytes = res.bytes;
    if (res.over) anyOver = true;
  }

  const status = anyOver ? 'FAIL' : 'PASS';
  console.log(
    `${status} theme-JS ${themeId} | max=${maxBytes}B budget=${THEME_JS_BUDGET_BYTES}B runs=${matchingRuns.length}`,
  );
  process.exit(anyOver ? 1 : 0);
}

module.exports = config;
