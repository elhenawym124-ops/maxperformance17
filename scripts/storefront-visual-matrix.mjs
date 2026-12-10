#!/usr/bin/env node
/**
 * Storefront Visual Regression Matrix Gate (56 states per theme).
 *
 * Renders 14 storefront pages x 2 locales (ar/en) x 2 viewports (390x844, 1440x900)
 * in Chromium, collects DOM layout fingerprints + runtime health metrics, captures
 * full-page JPEG screenshots, and compares against scripts/storefront-visual-baselines-matrix.json.
 *
 * Usage:
 *   node scripts/storefront-visual-matrix.mjs <theme.json> [...] [options]
 * Options:
 *   --all               Check all theme JSONs under apps/frontend/src/storefront/themes
 *   --list-states       Print all 56 (state, locale, viewport) combinations and exit 0
 *   --update-baseline   Write/update baseline hashes in scripts/storefront-visual-baselines-matrix.json
 *   --strict-baseline   Fail when a state has no baseline entry
 *   --shots-dir <dir>   Save full-page screenshots ({theme}__{state}__{locale}__{viewport}.jpg)
 *   --max-states <n>    Cap states evaluated per theme (for debugging)
 *   --json              Print machine-readable JSON report to stdout
 *
 * Env:
 *   BASE_URL (default http://127.0.0.1:5199)
 *   CHROME_PATH
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5199';
const THEMES_DIR = path.join(ROOT, 'apps', 'frontend', 'src', 'storefront', 'themes');
const BASELINE_FILE = path.join(ROOT, 'scripts', 'storefront-visual-baselines-matrix.json');

const STATE_TIMEOUT_MS = 60_000;
const THEME_TIMEOUT_MS = 20 * 60 * 1000;

export const MATRIX_STATES = [
  'home',
  'shop',
  'pdp',
  'cart',
  'checkout',
  'sale',
  'collections',
  'thank-you',
  'shipping',
  'returns',
  'contact',
  'privacy',
  'terms',
  'registration',
];

export const MATRIX_LOCALES = [
  { locale: 'ar', expectedDir: 'rtl', browserLocale: 'ar-EG' },
  { locale: 'en', expectedDir: 'ltr', browserLocale: 'en-US' },
];

export const MATRIX_VIEWPORTS = [
  {
    name: 'mobile',
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'desktop',
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  },
];

const enumerateStates = () => {
  const list = [];
  for (const state of MATRIX_STATES) {
    for (const loc of MATRIX_LOCALES) {
      for (const vp of MATRIX_VIEWPORTS) {
        list.push({
          state,
          ...loc,
          viewport: vp,
          label: `${state}/${loc.locale}/${vp.name}`,
        });
      }
    }
  }
  return list;
};

const parseArgs = (argv) => {
  const opts = {
    asJson: false,
    allMode: false,
    listStates: false,
    updateBaseline: false,
    strictBaseline: false,
    shotsDir: null,
    maxStates: Infinity,
    files: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.asJson = true;
    } else if (arg === '--all') {
      opts.allMode = true;
    } else if (arg === '--list-states') {
      opts.listStates = true;
    } else if (arg === '--update-baseline') {
      opts.updateBaseline = true;
    } else if (arg === '--strict-baseline') {
      opts.strictBaseline = true;
    } else if (arg === '--shots-dir') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('Invalid --shots-dir value');
      }
      opts.shotsDir = next;
      i += 1;
    } else if (arg.startsWith('--shots-dir=')) {
      opts.shotsDir = arg.slice('--shots-dir='.length) || null;
    } else if (arg === '--max-states') {
      const n = Number(argv[i + 1]);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`Invalid --max-states value: ${argv[i + 1]}`);
      }
      opts.maxStates = Math.floor(n);
      i += 1;
    } else if (arg.startsWith('--max-states=')) {
      const raw = arg.slice('--max-states='.length);
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`Invalid --max-states value: ${raw}`);
      }
      opts.maxStates = Math.floor(n);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else {
      opts.files.push(path.resolve(arg));
    }
  }

  return opts;
};

const resolvePlaywright = () => {
  for (const base of [path.join(ROOT, 'apps', 'frontend'), ROOT]) {
    try {
      return require(path.join(base, 'node_modules', 'playwright'));
    } catch {
      /* next */
    }
  }
  throw new Error('playwright not found - run `npm ci` in apps/frontend');
};

const findChromium = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    'C:/Users/mokhtar/AppData/Local/ms-playwright',
    path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'),
    path.join(process.env.HOME || '', '.cache', 'ms-playwright'),
  ];
  for (const dir of candidates) {
    try {
      const builds = fs
        .readdirSync(dir)
        .filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d))
        .sort();
      for (const build of builds.reverse()) {
        for (const rel of [
          'chrome-headless-shell-win64/chrome-headless-shell.exe',
          'chrome-win64/chrome.exe',
          'chrome-win/chrome.exe',
        ]) {
          const exe = path.join(dir, build, rel);
          if (fs.existsSync(exe)) return exe;
        }
      }
    } catch {
      /* dir missing */
    }
  }
  return undefined;
};

const buildQueryString = (themeId, locale) =>
  `companyId=company123&previewTheme=${encodeURIComponent(themeId)}&previewSource=marketplace&preview=1&lang=${locale}`;

const buildStateUrl = (state, themeId, locale, pdpPathname) => {
  const qs = buildQueryString(themeId, locale);
  if (state === 'home') {
    return `${BASE_URL}/store?${qs}`;
  }
  if (state === 'pdp') {
    return `${BASE_URL}${pdpPathname}?${qs}`;
  }
  return `${BASE_URL}/store/${state}?${qs}`;
};

const extractPageStateMetrics = () => {
  // Executed in browser context - no outer-scope references.
  const q = (sel) => Array.from(document.querySelectorAll(sel));
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      cs.visibility !== 'hidden' &&
      cs.display !== 'none' &&
      cs.opacity !== '0'
    );
  };
  const round4 = (n) => Math.round(n / 4) * 4;

  const imgs = q('img').filter(isVisible);
  const brokenNonProxy = imgs.filter((img) => {
    const src = img.currentSrc || img.src || '';
    const isProxy = /\/api\/proxy-image/.test(src);
    return !isProxy && img.complete && img.naturalWidth === 0;
  }).length;

  const allSectionEls = q('[data-section-index]');
  const visibleSections = allSectionEls
    .filter(isVisible)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        index: Number(el.getAttribute('data-section-index')),
        type:
          el.getAttribute('data-section-type') ||
          el.getAttribute('data-section-key') ||
          'unknown',
        top: round4(r.top + window.scrollY),
        height: round4(r.height),
      };
    });

  const h1 = q('h1').filter(isVisible)[0] || null;
  return {
    brokenImages: brokenNonProxy,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    sections: allSectionEls.length,
    visibleSections,
    dir: (document.documentElement.dir || '').toLowerCase(),
    h1: h1 ? h1.innerText.replace(/\s+/g, ' ').trim().slice(0, 80) : null,
  };
};

const computeFingerprint = ({ dir, sections, visibleSections }) => {
  const payload = {
    dir,
    sections,
    layout: visibleSections,
  };
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 16);
  return { hash, layout: visibleSections };
};

const diffSectionIndexes = (baseEntry, currentLayout, currentSections) => {
  const baseLayout = Array.isArray(baseEntry?.layout) ? baseEntry.layout : null;
  if (!baseLayout) {
    return `sections ${baseEntry?.sections ?? '?'} -> ${currentSections}`;
  }
  const byIndex = new Map(baseLayout.map((s) => [s.index, s]));
  const currByIndex = new Map(currentLayout.map((s) => [s.index, s]));
  const allIndexes = Array.from(new Set([...byIndex.keys(), ...currByIndex.keys()])).sort(
    (a, b) => a - b,
  );
  const changed = [];
  for (const idx of allIndexes) {
    const a = byIndex.get(idx);
    const b = currByIndex.get(idx);
    if (!a || !b || a.type !== b.type || a.top !== b.top || a.height !== b.height) {
      changed.push(`${idx}:${b?.type || a?.type || 'unknown'}`);
    }
  }
  if (changed.length === 0) {
    return `sections ${baseEntry?.sections ?? '?'} -> ${currentSections} (dir/count changed)`;
  }
  const preview = changed.slice(0, 6).join(', ');
  return `changed sections [${preview}${changed.length > 6 ? ', ...' : ''}]`;
};

const settlePage = async (page) => {
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height && y < 24_000; y += 700) {
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(90);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() =>
    Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((res) => {
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
              setTimeout(res, 6000);
            }),
      ),
    ),
  );
  await page.evaluate(() => (document.fonts ? document.fonts.ready : null)).catch(() => {});
  await page.waitForTimeout(250);
};

const discoverProductPathname = async (browser, themeId, localeConfig, viewport) => {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    isMobile: viewport.isMobile,
    hasTouch: viewport.hasTouch,
    locale: localeConfig.browserLocale,
    userAgent: viewport.userAgent,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(STATE_TIMEOUT_MS);
  try {
    const shopUrl = buildStateUrl('shop', themeId, localeConfig.locale, null);
    await page.goto(shopUrl, { waitUntil: 'domcontentloaded', timeout: STATE_TIMEOUT_MS });
    await settlePage(page);
    const href = await page.evaluate(() => {
      const link = document.querySelector('a[href*="/product/"]');
      return link ? link.getAttribute('href') : null;
    });
    if (!href) return null;
    const parsed = new URL(href, BASE_URL);
    return parsed.pathname;
  } catch {
    return null;
  } finally {
    await context.close();
  }
};

const runState = async ({ browser, themeId, item, shotsDir, pdpCache }) => {
  const { state, locale, expectedDir, browserLocale, viewport } = item;
  const label = `${state}/${locale}/${viewport.name}`;
  const stateStart = Date.now();

  if (state === 'pdp') {
    const cacheKey = `${themeId}:${locale}`;
    if (!pdpCache.has(cacheKey)) {
      const found = await discoverProductPathname(browser, themeId, item, viewport);
      pdpCache.set(cacheKey, found);
    }
    const pdpPathname = pdpCache.get(cacheKey);
    if (!pdpPathname) {
      return {
        state,
        locale,
        viewport: viewport.name,
        label,
        ok: false,
        hardFailures: ['no-product-link'],
        durationMs: Date.now() - stateStart,
      };
    }
  }

  const url = buildStateUrl(
    state,
    themeId,
    locale,
    state === 'pdp' ? pdpCache.get(`${themeId}:${locale}`) : null,
  );

  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    isMobile: viewport.isMobile,
    hasTouch: viewport.hasTouch,
    locale: browserLocale,
    userAgent: viewport.userAgent,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(STATE_TIMEOUT_MS);

  let pageErrors = 0;
  page.on('pageerror', () => {
    pageErrors += 1;
  });

  try {
    const runWithTimeout = async () => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: STATE_TIMEOUT_MS });
      await settlePage(page);

      if (state === 'shop') {
        const href = await page.evaluate(() => {
          const link = document.querySelector('a[href*="/product/"]');
          return link ? link.getAttribute('href') : null;
        });
        if (href) {
          const parsed = new URL(href, BASE_URL);
          pdpCache.set(`${themeId}:${locale}`, parsed.pathname);
        }
      }

      const metrics = await page.evaluate(extractPageStateMetrics);
      const { hash, layout } = computeFingerprint(metrics);

      if (shotsDir) {
        fs.mkdirSync(shotsDir, { recursive: true });
        const shotPath = path.join(
          shotsDir,
          `${themeId}__${state}__${locale}__${viewport.name}.jpg`,
        );
        await page.screenshot({
          path: shotPath,
          fullPage: true,
          type: 'jpeg',
          quality: 60,
          scale: 'css',
        });
      }

      return { metrics, hash, layout };
    };

    let timerId;
    const { metrics, hash, layout } = await Promise.race([
      runWithTimeout(),
      new Promise((_, reject) => {
        timerId = setTimeout(
          () => reject(new Error(`state-timeout>${STATE_TIMEOUT_MS}ms`)),
          STATE_TIMEOUT_MS,
        );
      }),
    ]).finally(() => clearTimeout(timerId));

    const hardFailures = [];
    if (pageErrors > 0) hardFailures.push(`pageErrors=${pageErrors}`);
    if (metrics.brokenImages > 0) hardFailures.push(`brokenImages=${metrics.brokenImages}`);
    if (viewport.name === 'mobile' && metrics.overflowX > 2) {
      hardFailures.push(`mobile overflowX=${metrics.overflowX}px`);
    }
    if (metrics.sections === 0) hardFailures.push('sections=0');
    if (metrics.dir !== expectedDir) {
      hardFailures.push(`dir=${metrics.dir || 'unset'} expected=${expectedDir}`);
    }

    return {
      state,
      locale,
      viewport: viewport.name,
      label,
      url,
      ok: hardFailures.length === 0,
      hardFailures,
      pageErrors,
      brokenImages: metrics.brokenImages,
      overflowX: metrics.overflowX,
      sections: metrics.sections,
      dir: metrics.dir,
      h1: metrics.h1,
      hash,
      layout,
      durationMs: Date.now() - stateStart,
    };
  } catch (err) {
    return {
      state,
      locale,
      viewport: viewport.name,
      label,
      url,
      ok: false,
      hardFailures: [`error: ${String(err?.message || err).slice(0, 160)}`],
      durationMs: Date.now() - stateStart,
    };
  } finally {
    await context.close();
  }
};

const loadBaselineStore = () => {
  if (!fs.existsSync(BASELINE_FILE)) {
    return {
      version: 1,
      generatedWith: 'storefront-visual-matrix.mjs',
      themes: {},
    };
  }
  const parsed = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  return {
    version: parsed.version || 1,
    generatedWith: parsed.generatedWith || 'storefront-visual-matrix.mjs',
    themes: parsed.themes && typeof parsed.themes === 'object' ? parsed.themes : {},
  };
};

const resolveInputFiles = (opts) => {
  if (opts.allMode) {
    if (!fs.existsSync(THEMES_DIR)) {
      throw new Error(`Themes directory not found: ${THEMES_DIR}`);
    }
    const all = fs
      .readdirSync(THEMES_DIR)
      .filter((f) => f.endsWith('.json') && f !== 'themes-manifest.json')
      .sort()
      .map((f) => path.join(THEMES_DIR, f));
    if (all.length === 0) {
      throw new Error(`No theme JSON files found in ${THEMES_DIR}`);
    }
    return all;
  }

  if (opts.files.length === 0) {
    throw new Error('No theme JSON files specified (pass <theme.json> ... or --all)');
  }

  for (const file of opts.files) {
    if (!fs.existsSync(file)) {
      throw new Error(`Theme file not found: ${file}`);
    }
    const stat = fs.statSync(file);
    if (!stat.isFile()) {
      throw new Error(`Theme path is not a file: ${file}`);
    }
  }

  return opts.files;
};

const main = async () => {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`ERROR ${err.message}`);
    process.exit(1);
  }

  const allStates = enumerateStates();
  if (opts.listStates) {
    for (const item of allStates) {
      console.log(`${item.state} ${item.locale} ${item.viewport.name} ${item.viewport.width}x${item.viewport.height}`);
    }
    process.exit(0);
  }

  let files;
  try {
    files = resolveInputFiles(opts);
  } catch (err) {
    if (opts.asJson) {
      console.log(JSON.stringify({ ok: false, error: err.message, themes: [] }, null, 2));
    } else {
      console.error(`ERROR ${err.message}`);
    }
    process.exit(1);
  }

  const { chromium } = resolvePlaywright();
  const baselineStore = loadBaselineStore();
  const statesToRun = allStates.slice(0, opts.maxStates);
  const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
  const today = new Date().toISOString().slice(0, 10);

  const themeReports = [];
  let anyFailure = false;

  try {
    for (const file of files) {
      const themeStart = Date.now();
      let themeJson;
      try {
        themeJson = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (err) {
        anyFailure = true;
        const themeId = path.basename(file, '.json');
        const msg = `invalid theme JSON (${file}): ${err.message}`;
        themeReports.push({
          theme: themeId,
          states: 0,
          failures: [{ state: '-', reason: msg }],
          baselinesWritten: 0,
        });
        if (!opts.asJson) console.log(`FAIL ${themeId} | ${msg}`);
        continue;
      }

      const themeId = themeJson.id || path.basename(file, '.json');
      const existingThemeBaseline = baselineStore.themes[themeId]?.states || {};
      const nextThemeStates = JSON.parse(JSON.stringify(existingThemeBaseline));
      const pdpCache = new Map();

      const failures = [];
      const baselinePayload = {};
      let baselinesWritten = 0;
      let evaluatedCount = 0;

      for (const item of statesToRun) {
        if (Date.now() - themeStart > THEME_TIMEOUT_MS) {
          failures.push({
            state: item.label,
            reason: `theme-timeout>${THEME_TIMEOUT_MS}ms`,
          });
          if (!opts.asJson) {
            console.log(`FAIL ${themeId} ${item.label} | theme-timeout>${THEME_TIMEOUT_MS}ms`);
          }
          break;
        }

        const res = await runState({
          browser,
          themeId,
          item,
          shotsDir: opts.shotsDir,
          pdpCache,
        });
        evaluatedCount += 1;

        if (!res.ok) {
          failures.push({
            state: res.label,
            reason: res.hardFailures.join('; '),
          });
          if (!opts.asJson) {
            console.log(`FAIL ${themeId} ${res.label} | ${res.hardFailures.join(' | ')}`);
          }
          continue;
        }

        const baseEntry =
          existingThemeBaseline?.[item.state]?.[item.locale]?.[item.viewport.name];
        const newEntry = {
          hash: res.hash,
          sections: res.sections,
          layout: res.layout,
          updatedAt: today,
        };

        if (opts.updateBaseline) {
          nextThemeStates[item.state] = nextThemeStates[item.state] || {};
          nextThemeStates[item.state][item.locale] =
            nextThemeStates[item.state][item.locale] || {};
          nextThemeStates[item.state][item.locale][item.viewport.name] = newEntry;
          baselinesWritten += 1;
          if (!opts.asJson) {
            console.log(`BASELINED ${themeId} ${res.label} | hash=${res.hash} sections=${res.sections}`);
          }
        } else if (!baseEntry) {
          if (opts.strictBaseline) {
            failures.push({
              state: res.label,
              reason: 'no baseline',
            });
            if (!opts.asJson) {
              console.log(`FAIL ${themeId} ${res.label} | no baseline`);
            }
          } else {
            baselinePayload[item.state] = baselinePayload[item.state] || {};
            baselinePayload[item.state][item.locale] =
              baselinePayload[item.state][item.locale] || {};
            baselinePayload[item.state][item.locale][item.viewport.name] = newEntry;
            baselinesWritten += 1;
            if (!opts.asJson) {
              console.log(`BASELINED ${res.label} | theme=${themeId} hash=${res.hash} sections=${res.sections}`);
            }
          }
        } else if (baseEntry.hash !== res.hash) {
          const diffMsg = diffSectionIndexes(baseEntry, res.layout, res.sections);
          const reason = `layout fingerprint mismatch (expected ${baseEntry.hash}, got ${res.hash}; ${diffMsg})`;
          failures.push({
            state: res.label,
            reason,
          });
          if (!opts.asJson) {
            console.log(`FAIL ${themeId} ${res.label} | ${reason}`);
          }
        } else if (!opts.asJson) {
          console.log(`PASS ${themeId} ${res.label} | hash=${res.hash} sections=${res.sections}`);
        }
      }

      if (opts.updateBaseline && baselinesWritten > 0) {
        baselineStore.themes[themeId] = {
          updatedAt: today,
          states: nextThemeStates,
        };
      }

      if (failures.length > 0) {
        anyFailure = true;
      }

      const reportEntry = {
        theme: themeId,
        states: evaluatedCount,
        failures,
        baselinesWritten,
      };
      if (!opts.updateBaseline && Object.keys(baselinePayload).length > 0) {
        reportEntry.baselinePayload = baselinePayload;
      }
      themeReports.push(reportEntry);
    }
  } finally {
    await browser.close();
  }

  if (opts.updateBaseline) {
    baselineStore.updatedAt = today;
    fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(baselineStore, null, 2)}\n`);
    if (!opts.asJson) {
      console.log(`Updated baseline store: ${path.relative(ROOT, BASELINE_FILE)}`);
    }
  }

  if (opts.asJson) {
    console.log(
      JSON.stringify(
        {
          ok: !anyFailure,
          themes: themeReports,
        },
        null,
        2,
      ),
    );
  } else {
    const passedThemes = themeReports.filter((t) => t.failures.length === 0).length;
    console.log(`Summary: ${passedThemes}/${themeReports.length} theme(s) passed visual matrix.`);
  }

  process.exit(anyFailure ? 1 : 0);
};

main().catch((err) => {
  console.error(`ERROR ${err?.stack || err}`);
  process.exit(1);
});
