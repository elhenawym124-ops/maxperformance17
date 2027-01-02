// Background isolation for product photos: one photo at a time on the whole server, in its own process.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { listingError } = require('./marketplaceListingShared');

// IS-Net general use (Apache-2.0), the file the rembg project publishes.
const MODEL = {
  url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx',
  sha256: '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a',
};
const MODEL_DIR = process.env.IMAGE_MODEL_DIR || path.join(os.homedir(), '.cache', 'maxp-models');
const LOCK_FILE = path.join(os.tmpdir(), 'maxp-image-isolation.lock');
const WORKER = path.join(__dirname, 'productImageIsolationWorker.js');
const RUN_TIMEOUT_MS = 50000;
const LOCK_STALE_MS = 2 * 60 * 1000;
const MIN_FREE_BYTES = 2.5 * 1024 ** 3;
const MIN_SOLID = 0.02;
// Measured on 46 product photos in two sizes: cuts that lost part of the product fail one of these two.
const MAX_FADED = 0.08;
const MIN_AGREEMENT = 0.9;
const SOME_FADED = 0.03;

let modelDownload = null;

function preparing() {
  return listingError('IMAGE_TOOL_PREPARING', 503, 'أداة عزل الصور غير جاهزة حاليًا. حاول بعد دقيقة');
}

function notSuitable(message) {
  return listingError('IMAGE_NOT_SUITABLE', 422, message);
}

async function downloadModel(target) {
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  const partial = `${target}.${process.pid}.part`;
  try {
    const res = await fetch(MODEL.url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const hash = crypto.createHash('sha256');
    await pipeline(
      Readable.fromWeb(res.body),
      async function* check(source) {
        for await (const chunk of source) {
          hash.update(chunk);
          yield chunk;
        }
      },
      fs.createWriteStream(partial),
    );
    if (hash.digest('hex') !== MODEL.sha256) throw new Error('checksum mismatch');
    fs.renameSync(partial, target);
  } finally {
    fs.rmSync(partial, { force: true });
  }
}

/** The model is fetched once per server; whoever asks meanwhile is told to come back. */
function readyModel() {
  const target = path.join(MODEL_DIR, `isnet-${MODEL.sha256.slice(0, 12)}.onnx`);
  if (fs.existsSync(target)) return target;
  if (!modelDownload) {
    modelDownload = downloadModel(target)
      .catch((error) => console.error('[image-isolation] model download failed', error?.message))
      .finally(() => { modelDownload = null; });
  }
  throw preparing();
}

function takeLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(LOCK_FILE, String(process.pid), { flag: 'wx' });
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const age = Date.now() - (fs.statSync(LOCK_FILE, { throwIfNoEntry: false })?.mtimeMs || 0);
      if (age < LOCK_STALE_MS) break;
      fs.rmSync(LOCK_FILE, { force: true });
    }
  }
  throw listingError('IMAGE_BUSY', 503, 'يتم عزل صورة أخرى حاليًا. حاول بعد دقيقة');
}

function runWorker(args) {
  return new Promise((resolve, reject) => {
    // A clean environment: under pm2 the parent's would make the child join the cluster.
    const { PATH, Path, HOME, TEMP, TMP, TMPDIR, SystemRoot } = process.env;
    const child = spawn(process.execPath, [WORKER, ...args], {
      env: { PATH: PATH || Path, HOME, TEMP, TMP, TMPDIR, SystemRoot },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: RUN_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (!out.includes('\n')) return;
      // The answer is complete. The model library sometimes hangs while closing, so it is not waited for.
      child.kill('SIGKILL');
      try { resolve(JSON.parse(out)); } catch (error) { reject(error); }
    });
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code, signal) => reject(new Error(err.trim() || `worker ended with ${signal || code}`)));
    try { os.setPriority(child.pid, 10); } catch { /* it just runs at normal priority */ }
  });
}

/** @returns {Promise<{buffer: Buffer, notes: string[]}>} a square JPEG of the product on white */
async function isolateProductImage(buffer) {
  const model = readyModel();
  if (os.freemem() < MIN_FREE_BYTES) throw preparing();
  takeLock();
  let dir;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp-isolate-'));
    const input = path.join(dir, 'in');
    const output = path.join(dir, 'out.jpg');
    fs.writeFileSync(input, buffer);
    let quality;
    try {
      quality = await runWorker([input, output, model]);
    } catch (error) {
      console.error('[image-isolation] worker failed', error?.message);
      throw listingError('IMAGE_TOOL_PREPARING', 503, 'تعذر عزل الصورة حاليًا. حاول لاحقًا');
    }
    if (quality.solid < MIN_SOLID) {
      throw notSuitable('لم نتمكن من تمييز المنتج في الصورة. استخدم صورة للمنتج وحده وأقرب للكاميرا');
    }
    if (quality.faded > MAX_FADED || quality.agreement < MIN_AGREEMENT) {
      throw notSuitable('لم نتمكن من فصل المنتج كاملًا عن الخلفية. استخدم صورة للمنتج وحده على خلفية لونها مختلف عنه');
    }
    const notes = [];
    if (quality.cropped) notes.push('المنتج مقصوص عند حافة الصورة الأصلية، فقد لا يظهر كاملًا');
    if (quality.faded > SOME_FADED) notes.push('بعض الأجزاء باهتة أو شفافة، فراجع الحواف بدقة');
    if (quality.enlarged > 1.5) notes.push('المنتج صغير في الصورة الأصلية، فقد تبدو الصورة المعزولة أقل وضوحًا');
    return { buffer: fs.readFileSync(output), notes };
  } finally {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(LOCK_FILE, { force: true });
  }
}

module.exports = { isolateProductImage };
