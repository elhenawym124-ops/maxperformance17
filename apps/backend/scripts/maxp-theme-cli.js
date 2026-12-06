#!/usr/bin/env node
'use strict';

/**
 * MaxP Theme CLI (maxp-theme-cli.js)
 * Official zero-dependency CLI tool for MaxP Theme Partners.
 *
 * Commands:
 *   node maxp-theme-cli.js init [slug]        Scaffold a starter theme.json & assets directory
 *   node maxp-theme-cli.js login [email]      Authenticate against developer.maxp.online
 *   node maxp-theme-cli.js validate [file]    Validate theme.json locally + against live spec
 *   node maxp-theme-cli.js push [file]        Upload assets + create draft (--submit to send for review)
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const DEFAULT_API_BASE = process.env.MAXP_API_URL || 'https://maxp.online/api/v1';
const SESSION_FILE = path.join(process.cwd(), '.maxp-dev-session.json');

const promptInput = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });

const readSessionToken = () => {
  if (process.env.MAXP_DEVELOPER_TOKEN) {
    return process.env.MAXP_DEVELOPER_TOKEN.trim();
  }
  try {
    const raw = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    return typeof raw.token === 'string' ? raw.token.trim() : '';
  } catch {
    return '';
  }
};

const apiRequest = async (urlPath, options = {}) => {
  const token = options.token || readSessionToken();
  const headers = {
    ...(options.body && !(options.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(`${DEFAULT_API_BASE}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body || undefined,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.success === false) {
    const err = new Error(json.message || `HTTP ${response.status}`);
    err.status = response.status;
    err.payload = json;
    throw err;
  }
  return json.data !== undefined ? json.data : json;
};

const collectLocalAssets = (value, baseDir, out = new Set()) => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      /\.(png|jpe?g|webp)$/i.test(trimmed) &&
      !trimmed.startsWith('http://') &&
      !trimmed.startsWith('https://') &&
      !trimmed.startsWith('/uploads/')
    ) {
      const candidate = path.resolve(baseDir, trimmed.replace(/^\.\//, ''));
      if (candidate.startsWith(baseDir) && fs.existsSync(candidate)) {
        out.add(trimmed);
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectLocalAssets(item, baseDir, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => collectLocalAssets(v, baseDir, out));
  }
  return out;
};

const replaceAssetReferences = (value, urlMap) => {
  if (typeof value === 'string') {
    return urlMap.get(value.trim()) || value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceAssetReferences(item, urlMap));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = replaceAssetReferences(v, urlMap);
    }
    return out;
  }
  return value;
};

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const uploadLocalImage = async (relativePath, baseDir, token) => {
  const fullPath = path.resolve(baseDir, relativePath.replace(/^\.\//, ''));
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || 'image/png';
  const buf = fs.readFileSync(fullPath);
  const blob = new Blob([buf], { type: mime });
  const form = new FormData();
  form.append('file', blob, path.basename(fullPath));
  const data = await apiRequest('/theme-developer/uploads/image', {
    method: 'POST',
    token,
    body: form,
  });
  return data.url;
};

async function cmdInit(args) {
  const slug = (args[0] || 'my-maxp-theme').toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const starter = {
    id: slug,
    name: `MaxP ${slug}`,
    description: 'قالب متجر احترافي متوافق مع العربية ومواصفات MaxP Theme Store.',
    direction: 'rtl',
    pricing: { pricingModel: 'FREE', monthlyPrice: 0, currency: 'EGP' },
    tokens: {
      colors: {
        primary: '222 47% 11%',
        primaryForeground: '210 40% 98%',
        secondary: '210 40% 96%',
        secondaryForeground: '222 47% 11%',
        accent: '160 84% 39%',
        accentForeground: '0 0% 100%',
        background: '0 0% 100%',
        foreground: '222 47% 11%',
        muted: '210 40% 96%',
        mutedForeground: '215 16% 47%',
        border: '214 32% 91%',
        card: '0 0% 100%',
        cardForeground: '222 47% 11%',
        ring: '160 84% 39%',
      },
      typography: { headingFont: 'Cairo', bodyFont: 'Cairo', baseSize: '16px' },
      shape: { borderRadius: '12px', buttonRadius: '10px' },
    },
    presets: [
      {
        id: 'default-clean',
        name: 'كلاسيك أنيق',
        tokens: { colors: { primary: '222 47% 11%', secondary: '210 40% 96%', accent: '160 84% 39%' } },
      },
    ],
    pages: {
      home: { sections: [{ type: 'hero-banner' }, { type: 'product-grid' }] },
      shop: { sections: [{ type: 'product-grid' }] },
      pdp: { sections: [{ type: 'product-gallery' }, { type: 'product-info' }] },
      cart: { sections: [{ type: 'cart-items' }] },
    },
    customCss: '',
  };
  fs.mkdirSync(path.join(process.cwd(), 'assets'), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), 'theme.json'), JSON.stringify(starter, null, 2), 'utf8');
  console.log(`Created theme.json (${slug}) and assets/ directory.`);
}

async function cmdLogin(args) {
  const email = args[0] || process.env.MAXP_DEV_EMAIL || (await promptInput('Developer email: '));
  const password = process.env.MAXP_DEV_PASSWORD || (await promptInput('Developer password: '));
  const data = await apiRequest('/theme-developer/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  fs.writeFileSync(
    SESSION_FILE,
    JSON.stringify({ token: data.token, email: data.user?.email, slug: data.profile?.slug }, null, 2),
    'utf8',
  );
  console.log(`Logged in as ${data.user?.email} (profile: ${data.profile?.slug || 'pending'})`);
}

async function cmdValidate(args) {
  const filePath = path.resolve(process.cwd(), args[0] || 'theme.json');
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const spec = await apiRequest('/public/themes/developer-spec');
  const errors = [];

  for (const key of spec.requiredRootKeys || []) {
    if (!(key in raw)) errors.push(`Missing root key: ${key}`);
  }
  for (const page of spec.requiredPages || []) {
    if (!Array.isArray(raw.pages?.[page]?.sections) || raw.pages[page].sections.length === 0) {
      errors.push(`Page "${page}" requires a non-empty sections array`);
    }
  }
  const allowedSections = new Set(spec.sectionTypes || []);
  for (const [pageKey, page] of Object.entries(raw.pages || {})) {
    for (const sec of page?.sections || []) {
      const type = typeof sec === 'string' ? sec : sec?.type;
      if (!allowedSections.has(type)) {
        errors.push(`Unknown section "${type}" in page "${pageKey}"`);
      }
    }
  }

  if (errors.length > 0) {
    console.error('Validation failed:\n - ' + errors.join('\n - '));
    process.exit(1);
  }
  console.log(`Validation passed for "${raw.id}" against MaxP live spec (${allowedSections.size} sections).`);
}

async function cmdPush(args) {
  const submitFlag = args.includes('--submit');
  const versionFlagIdx = args.indexOf('--version');
  const explicitVersion = versionFlagIdx !== -1 ? args[versionFlagIdx + 1] : '';
  const positional = args.filter((a, i) => !a.startsWith('--') && i !== versionFlagIdx + 1);
  const filePath = path.resolve(process.cwd(), positional[0] || 'theme.json');
  const baseDir = path.dirname(filePath);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const token = readSessionToken();
  if (!token) {
    console.error('Not authenticated. Run "node maxp-theme-cli.js login" or set MAXP_DEVELOPER_TOKEN.');
    process.exit(1);
  }

  const localAssets = Array.from(collectLocalAssets(raw, baseDir));
  const urlMap = new Map();
  for (const rel of localAssets) {
    console.log(`Uploading asset ${rel}...`);
    urlMap.set(rel, await uploadLocalImage(rel, baseDir, token));
  }

  const hydrated = replaceAssetReferences(raw, urlMap);
  const version = explicitVersion || raw.version || '1.0.0';
  const release = await apiRequest('/theme-developer/releases', {
    method: 'POST',
    token,
    body: JSON.stringify({
      themeJson: hydrated,
      version,
      changelog: raw.changelog || `Release v${version}`,
      previewImage: hydrated.previewImage,
      manifest: hydrated.manifest || {
        pricing: hydrated.pricing,
        presets: hydrated.presets,
        showcaseUrls: hydrated.showcaseUrls,
      },
    }),
  });
  console.log(`Draft created: ${release.slug} v${release.version} (id: ${release.id}, score: ${release.gateReport?.score ?? '—'})`);

  if (submitFlag) {
    const submitted = await apiRequest(`/theme-developer/releases/${release.id}/submit`, {
      method: 'POST',
      token,
    });
    console.log(`Submitted for review: ${submitted.slug} v${submitted.version} (${submitted.status})`);
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || ['--help', '-h'].includes(command)) {
    console.log('Usage: node maxp-theme-cli.js <init|login|validate|push> [options]');
    return;
  }
  if (command === 'init') return cmdInit(rest);
  if (command === 'login') return cmdLogin(rest);
  if (command === 'validate') return cmdValidate(rest);
  if (command === 'push') return cmdPush(rest);
  console.error(`Unknown command: ${command}`);
  process.exit(1);
}

main().catch((err) => {
  console.error('Error:', err.message);
  if (err.payload?.gateReport?.errors?.length) {
    console.error('Gate errors:', err.payload.gateReport.errors.join('; '));
  }
  process.exit(1);
});
