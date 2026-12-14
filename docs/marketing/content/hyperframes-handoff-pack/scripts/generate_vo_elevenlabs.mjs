#!/usr/bin/env node
/**
 * MaxP HyperFrames — Automated Egyptian Arabic Voiceover Generator (ElevenLabs API)
 * Zero external npm dependencies (requires Node.js 18+).
 *
 * Usage:
 *   Windows PowerShell:
 *     $env:ELEVENLABS_API_KEY="sk_..."
 *     $env:ELEVENLABS_VOICE_ID="your_egyptian_voice_id"
 *     node scripts/generate_vo_elevenlabs.mjs --batch 1
 *
 *   Options:
 *     --batch <1|2|3|all>   Generate Season 1 (0-19), Season 2, Season 3, or all (default: 1)
 *     --only <id>           Generate a single item by id (e.g., --only vo_ast01_tour_12s)
 *     --model <id>          ElevenLabs model (default: eleven_multilingual_v2; or eleven_v3)
 *     --force               Overwrite existing .mp3 files
 *     --dry-run             Preview items without calling API
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACK_ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(__dirname, 'vo_manifest.json');
const OUT_DIR = path.join(PACK_ROOT, 'assets', 'audio', 'vo');
const DURATIONS_PATH = path.join(OUT_DIR, 'durations.json');

const args = process.argv.slice(2);
const getArg = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
};

const batchFilter = getArg('--batch', '1');
const onlyId = getArg('--only', null);
const modelId = getArg('--model', process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2');
const force = args.includes('--force');
const dryRun = args.includes('--dry-run');

const API_KEY = process.env.ELEVENLABS_API_KEY;
const VOICE_ID = process.env.ELEVENLABS_VOICE_ID;

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error(`ERROR: Missing ${MANIFEST_PATH}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
fs.mkdirSync(OUT_DIR, { recursive: true });

const selected = manifest.items.filter((item) => {
  if (onlyId) return item.id === onlyId;
  if (batchFilter === 'all') return true;
  return String(item.season) === String(batchFilter) || item.season === 0;
});

if (selected.length === 0) {
  console.log('No matching VO items found.');
  process.exit(0);
}

if (!dryRun && (!API_KEY || !VOICE_ID)) {
  console.error('ERROR: Set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID environment variables first.');
  console.error('Example (PowerShell):');
  console.error('  $env:ELEVENLABS_API_KEY="sk_..."');
  console.error('  $env:ELEVENLABS_VOICE_ID="your_voice_id"');
  console.error('  node scripts/generate_vo_elevenlabs.mjs --batch 1');
  process.exit(1);
}

function getDurationSeconds(filePath) {
  try {
    const out = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath}"`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    const num = Number.parseFloat(out);
    return Number.isFinite(num) ? Number(num.toFixed(3)) : null;
  } catch {
    return null;
  }
}

async function synthesizeOne(item) {
  const outFile = path.join(OUT_DIR, item.filename);
  if (!force && fs.existsSync(outFile)) {
    console.log(`[SKIP] ${item.filename} already exists (use --force to regenerate)`);
    return { id: item.id, filename: item.filename, duration: getDurationSeconds(outFile), skipped: true };
  }

  if (dryRun) {
    console.log(`[DRY-RUN] ${item.id} -> ${item.filename} (${item.text.length} chars)`);
    return { id: item.id, filename: item.filename, duration: null, dryRun: true };
  }

  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(VOICE_ID)}?output_format=mp3_44100_192`;
  const payload = {
    text: item.text,
    model_id: modelId,
    voice_settings: {
      stability: item.stability ?? 0.45,
      similarity_boost: item.similarity_boost ?? 0.78,
      style: item.style ?? 0.25,
      use_speaker_boost: true,
    },
  };

  console.log(`[GEN] ${item.id} -> ${item.filename} ...`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': API_KEY,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ElevenLabs HTTP ${res.status} for ${item.id}: ${errText}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(outFile, buf);

  const dur = getDurationSeconds(outFile);
  console.log(`[OK]  ${item.filename} (${(buf.length / 1024).toFixed(1)} KB${dur ? `, ${dur}s` : ''})`);
  return { id: item.id, filename: item.filename, duration: dur };
}

(async () => {
  const existingDurations = fs.existsSync(DURATIONS_PATH)
    ? JSON.parse(fs.readFileSync(DURATIONS_PATH, 'utf8'))
    : {};

  for (const item of selected) {
    const result = await synthesizeOne(item);
    if (result.duration !== null) {
      existingDurations[result.id] = {
        filename: result.filename,
        durationSeconds: result.duration,
        targetSeconds: item.targetSeconds ?? null,
      };
    }
  }

  if (!dryRun) {
    fs.writeFileSync(DURATIONS_PATH, JSON.stringify(existingDurations, null, 2), 'utf8');
    console.log(`\nSaved voiceover durations map -> ${DURATIONS_PATH}`);
  }
  console.log(`\nDone (${selected.length} items processed).`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
