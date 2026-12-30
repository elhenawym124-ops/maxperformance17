import dns from 'node:dns';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Some networks time out on fonts.gstatic.com over IPv6.
dns.setDefaultResultOrder('ipv4first');

const FAMILIES = [
  { name: 'IBM Plex Sans Arabic', weights: [400, 600, 700], license: 'SIL Open Font License 1.1' },
  { name: 'Cairo', weights: [400, 600, 700, 900], license: 'SIL Open Font License 1.1' },
  { name: 'Almarai', weights: [400, 700, 800], license: 'SIL Open Font License 1.1' },
  { name: 'Tajawal', weights: [400, 500, 700, 900], license: 'SIL Open Font License 1.1' },
  { name: 'Alexandria', weights: [400, 600, 700, 900], license: 'SIL Open Font License 1.1' },
  { name: 'Readex Pro', weights: [400, 600, 700], license: 'SIL Open Font License 1.1' },
  { name: 'Manrope', weights: [400, 600, 700, 800], license: 'SIL Open Font License 1.1' },
  { name: 'Baloo Bhaijaan 2', weights: [700, 800], license: 'SIL Open Font License 1.1' },
  { name: 'Noto Naskh Arabic', weights: [400, 600, 700], license: 'SIL Open Font License 1.1' },
];

// Current desktop Chrome UA so Google Fonts serves woff2 with per-subset @font-face comments.
const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_SUBSETS = new Set(['arabic', 'latin']);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const fontsDir = path.join(frontendRoot, 'public', 'fonts');
const registryPath = path.join(frontendRoot, 'src', 'storefront', 'engine', 'selfHostedFonts.ts');
const licensesPath = path.join(fontsDir, 'LICENSES.md');

const toSlug = (familyName) => familyName.toLowerCase().replace(/\s+/g, '-');

const fetchChecked = async (url, headers = {}) => {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} fetching ${url}`);
  }
  return res;
};

const parseFontFaceBlocks = (cssText) => {
  const blocks = [];
  const pattern = /\/\*\s*([^*]+?)\s*\*\/\s*(@font-face\s*\{[\s\S]*?\})/g;
  let match;
  while ((match = pattern.exec(cssText)) !== null) {
    blocks.push({ subset: match[1].trim(), block: match[2].trim() });
  }
  return blocks;
};

const extractFirstWeight = (block) => {
  const match = block.match(/font-weight:\s*(\d+)/);
  if (!match) {
    throw new Error(`Missing font-weight in @font-face block:\n${block}`);
  }
  return match[1];
};

const extractWoff2Url = (block) => {
  const match = block.match(/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)\s*format\(['"]woff2['"]\)/);
  if (!match) {
    throw new Error(`Missing gstatic woff2 src in @font-face block:\n${block}`);
  }
  return match[1];
};

const main = async () => {
  await fs.mkdir(fontsDir, { recursive: true });
  const registryEntries = [];
  const licenseLines = ['# Self-Hosted Fonts Licenses', ''];

  for (const family of FAMILIES) {
    const slug = toSlug(family.name);
    const familyDir = path.join(fontsDir, slug);
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family.name).replace(/%20/g, '+')}:wght@${family.weights.join(';')}&display=swap`;

    const cssRes = await fetchChecked(cssUrl, { 'User-Agent': CHROME_USER_AGENT });
    const cssText = await cssRes.text();
    const keptBlocks = parseFontFaceBlocks(cssText).filter(({ subset }) =>
      ALLOWED_SUBSETS.has(subset),
    );

    if (keptBlocks.length === 0) {
      throw new Error(`No arabic/latin @font-face blocks found for ${family.name}`);
    }

    await fs.rm(familyDir, { recursive: true, force: true });
    await fs.mkdir(familyDir, { recursive: true });

    const urlToFile = new Map();
    const usedFileNames = new Set();
    const outputBlocks = [];

    for (const { subset, block } of keptBlocks) {
      const sourceUrl = extractWoff2Url(block);
      let fileName = urlToFile.get(sourceUrl);

      if (!fileName) {
        const weight = extractFirstWeight(block);
        fileName = `${subset}-${weight}.woff2`;
        if (usedFileNames.has(fileName)) {
          throw new Error(`Duplicate font output filename ${slug}/${fileName} for distinct URL ${sourceUrl}`);
        }
        usedFileNames.add(fileName);
        urlToFile.set(sourceUrl, fileName);

        const fontRes = await fetchChecked(sourceUrl, { 'User-Agent': CHROME_USER_AGENT });
        const buffer = Buffer.from(await fontRes.arrayBuffer());
        await fs.writeFile(path.join(familyDir, fileName), buffer);
      }

      const rewrittenBlock = block.replace(
        /src:\s*url\([^)]+\)\s*format\(['"]woff2['"]\)/,
        `src: url(/fonts/${slug}/${fileName}) format('woff2')`,
      );
      outputBlocks.push(`/* ${subset} */\n${rewrittenBlock}`);
    }

    const cssOutPath = path.join(fontsDir, `${slug}.css`);
    await fs.writeFile(cssOutPath, `${outputBlocks.join('\n\n')}\n`, 'utf8');

    registryEntries.push(`  ${JSON.stringify(family.name.toLowerCase())}: ${JSON.stringify(`/fonts/${slug}.css`)},`);
    licenseLines.push(`- ${family.name}: ${family.license} — Source: Google Fonts`);
    console.log(`${family.name}: ${urlToFile.size} file(s), ${keptBlocks.length} rule(s) -> public/fonts/${slug}.css`);
  }

  const registryContent = [
    '// Generated by scripts/fetch-self-hosted-fonts.mjs. Do not edit by hand.',
    'export const SELF_HOSTED_FONT_STYLESHEETS: Readonly<Record<string, string>> = {',
    ...registryEntries,
    '};',
    '',
  ].join('\n');

  await fs.mkdir(path.dirname(registryPath), { recursive: true });
  await fs.writeFile(registryPath, registryContent, 'utf8');
  await fs.writeFile(licensesPath, `${licenseLines.join('\n')}\n`, 'utf8');
  console.log(`Generated ${path.relative(frontendRoot, registryPath)} and ${path.relative(frontendRoot, licensesPath)}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
