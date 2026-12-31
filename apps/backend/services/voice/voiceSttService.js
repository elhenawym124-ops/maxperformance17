/**
 * Voice STT Service (Speech-To-Text) - Egyptian Arabic
 * Transcribes incoming customer voice messages into Egyptian Arabic text.
 *
 * Provider Cascade:
 * 1. Groq Whisper (whisper-large-v3 / whisper-large-v3-turbo) - Ultra fast (~200ms latency), high accuracy.
 * 2. OpenAI Whisper (whisper-1) - High accuracy on noisy speech and diverse accents.
 * 3. Google Gemini Multimodal Audio (gemini-2.5-flash → gemini-2.5-flash-lite → gemini-2.0-flash) - Robust fallback.
 * 4. OpenRouter Multimodal Audio (google/gemini-2.5-flash) - Final fallback when central keys use OpenRouter.
 *
 * Keys are resolved exclusively from public.ai_keys (zero .env storage).
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { resolveVoiceKey, resolveVoiceKeys } = require('./voiceCredentialResolver');
const { getSharedPrismaClient } = require('../sharedDatabase');

const EGYPTIAN_STT_PROMPT =
  'تفريغ صوتي لمحادثة خدمة عملاء بالعامية المصرية: السلام عليكم، لو سمحت، عايز اطلب، بكام ده، المقاس، الشحن، العنوان، التوصيل، تمام، شكرا، أيوة، ماشي، رقم التليفون، الطلب، المنتج، اللون، في منه، تأكيد، كاش، فودافون كاش، إنستاباي.';

const GEMINI_STT_MODELS = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
const GROQ_STT_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo'];

function cleanMimeType(mime) {
  return String(mime || '').split(';')[0].trim().toLowerCase();
}

function getExtensionFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const pathname = rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
      ? new URL(rawUrl).pathname
      : rawUrl.split('?')[0].split('#')[0];
    const ext = path.extname(pathname).replace('.', '').toLowerCase();
    return /^[a-z0-9]{2,5}$/.test(ext) ? ext : '';
  } catch (_) {
    return '';
  }
}

function resolveFfmpegBinary() {
  try {
    const staticPath = require('ffmpeg-static');
    if (staticPath) return staticPath;
  } catch (_) {}
  return 'ffmpeg';
}

function resolveLocalUploadPath(rawPath) {
  const clean = String(rawPath || '').split('?')[0].split('#')[0].trim();
  if (!clean) return null;

  const rel = clean.replace(/^\/+/, '');
  const candidates = [];
  if (path.isAbsolute(clean) && !clean.startsWith('/uploads/')) {
    candidates.push(clean);
  }
  if (rel) {
    candidates.push(path.resolve(__dirname, '..', '..', rel));
    candidates.push(path.join(process.cwd(), rel));
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {}
  }
  return null;
}

async function getProviderKeys(companyId, provider) {
  if (typeof resolveVoiceKeys === 'function') {
    const list = await resolveVoiceKeys(companyId, provider);
    if (Array.isArray(list)) return list;
  }
  if (typeof resolveVoiceKey === 'function') {
    const single = await resolveVoiceKey(companyId, provider);
    return single ? [single] : [];
  }
  return [];
}

/** Decodes a base64 data URL; null for anything else. */
function decodeDataUrl(source) {
  const match = String(source || '').trim().match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
  return match
    ? { buffer: Buffer.from(match[2], 'base64'), mimeType: cleanMimeType(match[1]) || 'audio/webm' }
    : null;
}

/**
 * Downloads or loads audio buffer from various sources (Buffer, data URL, URL, local path, meta-media).
 * Fetches and opens whatever it is given: trusted callers only. Request bodies go through resolveTranscriptFromAudioInput.
 */
async function fetchAudioBuffer(audioSource, options = {}) {
  if (Buffer.isBuffer(audioSource)) {
    const mimeType = cleanMimeType(options.mimeType) || 'audio/ogg';
    const ext = getExtensionFromMime(mimeType);
    return { buffer: audioSource, mimeType, fileName: `voice_note.${ext}` };
  }

  if (typeof audioSource !== 'string') {
    throw new Error('Invalid audioSource: must be Buffer or string path/URL');
  }

  const trimmedSource = audioSource.trim();

  // 0. Base64 data URL (e.g. data:audio/webm;base64,...)
  const recording = decodeDataUrl(trimmedSource);
  if (recording) {
    return { ...recording, fileName: `voice_note.${getExtensionFromMime(recording.mimeType)}` };
  }
  // A malformed one must not reach the file lookup below: "data:audio/x,/../../secret" resolves to a real path.
  if (/^data:/i.test(trimmedSource)) {
    throw new Error('Invalid audio data URL');
  }

  // 1. Meta Media Reference (meta-media:ID)
  if (trimmedSource.startsWith('meta-media:')) {
    const mediaId = trimmedSource.replace('meta-media:', '').trim();
    return await downloadMetaMediaBuffer(mediaId, options.sessionId, options.messageId);
  }

  // 2. Local /uploads/... path inside HTTP URL (avoids external hairpin call when stored on this backend)
  if (trimmedSource.startsWith('http://') || trimmedSource.startsWith('https://')) {
    try {
      const parsedUrl = new URL(trimmedSource);
      if (parsedUrl.pathname.startsWith('/uploads/')) {
        const localUploadFile = resolveLocalUploadPath(parsedUrl.pathname);
        if (localUploadFile) {
          const buffer = fs.readFileSync(localUploadFile);
          const ext = path.extname(localUploadFile).replace('.', '').toLowerCase() || 'ogg';
          const mimeType = cleanMimeType(options.mimeType) || getMimeFromExtension(ext);
          return {
            buffer,
            mimeType,
            fileName: path.basename(localUploadFile),
          };
        }
      }
    } catch (_) {}

    const res = await axios.get(trimmedSource, {
      responseType: 'arraybuffer',
      timeout: 25000,
      maxContentLength: 25 * 1024 * 1024,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MaxP-Voice-Pipeline/1.0)',
      },
    });

    const headerMime = cleanMimeType(res.headers?.['content-type']);
    const urlExt = getExtensionFromUrl(trimmedSource);
    const isGenericMime = !headerMime || headerMime === 'application/octet-stream' || headerMime === 'binary/octet-stream' || headerMime === 'text/plain';
    const contentType = isGenericMime
      ? (cleanMimeType(options.mimeType) || (urlExt ? getMimeFromExtension(urlExt) : 'audio/ogg'))
      : headerMime;
    const ext = getExtensionFromMime(contentType, trimmedSource);

    return {
      buffer: Buffer.from(res.data),
      mimeType: contentType,
      fileName: `voice_note.${ext}`,
    };
  }

  // 3. Local filesystem path (supports relative /uploads/... paths and absolute paths)
  const localPath = resolveLocalUploadPath(trimmedSource);
  if (localPath) {
    const buffer = fs.readFileSync(localPath);
    const ext = path.extname(localPath).replace('.', '').toLowerCase() || 'ogg';
    const mimeType = cleanMimeType(options.mimeType) || getMimeFromExtension(ext);
    return {
      buffer,
      mimeType,
      fileName: path.basename(localPath),
    };
  }

  throw new Error(`Audio source not found or accessible: ${audioSource}`);
}

function safeDecryptMetaToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return '';
  const trimmed = rawToken.trim();
  if (!trimmed) return '';
  try {
    const { decryptField } = require('../../utils/fieldEncryption');
    const decrypted = decryptField(trimmed);
    return typeof decrypted === 'string' && decrypted.trim() && !decrypted.startsWith('enc:v1:')
      ? decrypted.trim()
      : (decrypted && !String(decrypted).startsWith('enc:v1:') ? String(decrypted).trim() : '');
  } catch (_) {
    return trimmed.startsWith('enc:v1:') ? '' : trimmed;
  }
}

/**
 * Downloads audio media directly from Meta Cloud Graph API using session credentials.
 */
async function downloadMetaMediaBuffer(mediaId, sessionId, messageId) {
  const prisma = getSharedPrismaClient();
  let resolvedSessionId = sessionId || null;

  // Fast path: if metaMediaPrefetch already persisted this message's local audio file, read it directly.
  if (prisma?.whatsAppMessage) {
    try {
      const cachedMsg = messageId && typeof prisma.whatsAppMessage.findUnique === 'function'
        ? await prisma.whatsAppMessage.findUnique({
            where: { messageId },
            select: { sessionId: true, mediaUrl: true, mediaMimeType: true },
          })
        : (!resolvedSessionId && typeof prisma.whatsAppMessage.findFirst === 'function'
            ? await prisma.whatsAppMessage.findFirst({
                where: { mediaUrl: `meta-media:${mediaId}` },
                orderBy: { createdAt: 'desc' },
                select: { sessionId: true, mediaUrl: true, mediaMimeType: true },
              })
            : null);

      if (cachedMsg) {
        resolvedSessionId = resolvedSessionId || cachedMsg.sessionId || null;
        if (cachedMsg.mediaUrl && !String(cachedMsg.mediaUrl).startsWith('meta-media:')) {
          const localCachedFile = resolveLocalUploadPath(cachedMsg.mediaUrl);
          if (localCachedFile) {
            const buffer = fs.readFileSync(localCachedFile);
            if (buffer && buffer.length > 0) {
              const ext = path.extname(localCachedFile).replace('.', '').toLowerCase() || 'ogg';
              const mimeType = cleanMimeType(cachedMsg.mediaMimeType) || getMimeFromExtension(ext);
              return {
                buffer,
                mimeType,
                fileName: path.basename(localCachedFile),
              };
            }
          }
        }
      }
    } catch (_) {}
  }

  const tokenCandidates = [];
  const seenTokens = new Set();
  const pushTokenCandidate = (rawToken) => {
    const token = safeDecryptMetaToken(rawToken);
    if (token && !seenTokens.has(token)) {
      seenTokens.add(token);
      tokenCandidates.push(token);
    }
  };

  let apiVersion = 'v21.0';
  try {
    const { getMetaGraphApiVersion } = require('../../config/metaApi');
    if (typeof getMetaGraphApiVersion === 'function') {
      apiVersion = getMetaGraphApiVersion() || apiVersion;
    }
  } catch (_) {}

  if (resolvedSessionId && prisma?.whatsAppSession?.findUnique) {
    const session = await prisma.whatsAppSession.findUnique({
      where: { id: resolvedSessionId },
      select: { metaAccessToken: true, metaApiVersion: true, metadata: true },
    });
    if (session?.metaApiVersion) {
      apiVersion = session.metaApiVersion;
    }
    pushTokenCandidate(session?.metaAccessToken);
    if (session?.metadata) {
      try {
        const meta = typeof session.metadata === 'string' ? JSON.parse(session.metadata) : session.metadata;
        pushTokenCandidate(meta?.metaAccessToken);
        pushTokenCandidate(meta?.accessToken);
        pushTokenCandidate(meta?.pageAccessToken);
      } catch (_) {}
    }
  }

  if (tokenCandidates.length === 0) {
    try {
      const facebookAppConfig = require('../../config/facebookAppConfig');
      const oauthConfig = facebookAppConfig.getFacebookOAuthConfig();
      pushTokenCandidate(oauthConfig?.systemUserToken);
    } catch (_) {}
  }

  if (tokenCandidates.length === 0) {
    throw new Error('No access token available to download Meta media');
  }

  const metaApiUrl = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(mediaId)}`;
  let lastErr = null;

  for (const accessToken of tokenCandidates) {
    try {
      // 1. Get media URL
      const metaMetaRes = await axios.get(metaApiUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 15000,
      });

      const downloadUrl = metaMetaRes.data?.url;
      const mimeType = metaMetaRes.data?.mime_type || 'audio/ogg';
      if (!downloadUrl) {
        throw new Error(`Meta media URL not returned for ID: ${mediaId}`);
      }

      // 2. Download binary media (Meta requires Authorization header and User-Agent)
      const binaryRes = await axios.get(downloadUrl, {
        responseType: 'arraybuffer',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'curl/7.64.1',
        },
        timeout: 30000,
      });

      const ext = getExtensionFromMime(mimeType);
      return {
        buffer: Buffer.from(binaryRes.data),
        mimeType,
        fileName: `meta_voice_${mediaId}.${ext}`,
      };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error(`Failed to download Meta media ${mediaId}`);
}

function getExtensionFromMime(mime, fallbackUrl = '') {
  const clean = cleanMimeType(mime);
  const map = {
    'audio/ogg': 'ogg',
    'audio/opus': 'ogg',
    'application/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/m4a': 'm4a',
    'audio/x-m4a': 'm4a',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'audio/wav': 'wav',
    'audio/wave': 'wav',
    'audio/x-wav': 'wav',
    'audio/webm': 'webm',
    'video/webm': 'webm',
    'audio/aac': 'aac',
    'audio/x-aac': 'aac',
    'audio/amr': 'amr',
    'audio/flac': 'flac',
  };
  if (map[clean]) return map[clean];
  const urlExt = getExtensionFromUrl(fallbackUrl);
  return urlExt || 'ogg';
}

function getMimeFromExtension(ext) {
  const clean = String(ext || '').replace(/^\./, '').toLowerCase();
  const map = {
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    wav: 'audio/wav',
    webm: 'audio/webm',
    aac: 'audio/aac',
    amr: 'audio/amr',
    flac: 'audio/flac',
  };
  return map[clean] || 'audio/ogg';
}

const TRANSCODE_TARGET_MIMES = new Set([
  'audio/ogg',
  'audio/opus',
  'application/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/amr',
  'application/octet-stream',
  'binary/octet-stream',
]);

async function runFfmpegTranscode(ffmpegBin, inputPath, outputPath, useSpeechFilter = true) {
  const args = ['-y', '-i', inputPath, '-vn'];
  if (useSpeechFilter) {
    // Trim low-frequency mic rumble (<80Hz) while preserving short 1-2s voice bursts cleanly.
    args.push('-af', 'highpass=f=80');
  }
  args.push('-ar', '16000', '-ac', '1', '-b:a', '64k', '-f', 'mp3', outputPath);

  await new Promise((resolve, reject) => {
    execFile(ffmpegBin, args, { timeout: 25000 }, (err) => (err ? reject(err) : resolve()));
  });
}

async function normalizeAudioForStt(audioData) {
  const cleanMime = cleanMimeType(audioData?.mimeType);
  const lowerName = String(audioData?.fileName || '').toLowerCase();
  const needsTranscode =
    cleanMime.startsWith('video/') ||
    TRANSCODE_TARGET_MIMES.has(cleanMime) ||
    lowerName.endsWith('.mp4') ||
    lowerName.endsWith('.mov') ||
    lowerName.endsWith('.ogg') ||
    lowerName.endsWith('.oga') ||
    lowerName.endsWith('.opus') ||
    lowerName.endsWith('.webm');

  if (!needsTranscode || !audioData?.buffer || audioData.buffer.length < 256) {
    return audioData;
  }

  const ffmpegBin = resolveFfmpegBinary();
  const inExt = getExtensionFromMime(cleanMime, lowerName) || 'mp4';
  const tempToken = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const inputPath = path.join(os.tmpdir(), `stt_in_${tempToken}.${inExt}`);
  const outputPath = path.join(os.tmpdir(), `stt_out_${tempToken}.mp3`);

  try {
    await fs.promises.writeFile(inputPath, audioData.buffer);
    try {
      await runFfmpegTranscode(ffmpegBin, inputPath, outputPath, true);
    } catch (_) {
      await runFfmpegTranscode(ffmpegBin, inputPath, outputPath, false);
    }

    const mp3Buffer = await fs.promises.readFile(outputPath);
    if (mp3Buffer && mp3Buffer.length >= 128) {
      return {
        buffer: mp3Buffer,
        mimeType: 'audio/mpeg',
        fileName: 'voice_note.mp3',
        transcoded: true,
      };
    }
  } catch (err) {
    console.warn(`⚠️ [STT] Audio transcode skipped (${cleanMime}): ${err.message}`);
  } finally {
    await fs.promises.unlink(inputPath).catch(() => {});
    await fs.promises.unlink(outputPath).catch(() => {});
  }

  return audioData;
}

function getWhisperUploadMeta(audioData) {
  const cleanMime = cleanMimeType(audioData?.mimeType) || 'audio/ogg';
  const normalizedMime = cleanMime === 'video/mp4' ? 'audio/mp4' : cleanMime;
  const ext = getExtensionFromMime(normalizedMime, audioData?.fileName);
  return {
    contentType: normalizedMime,
    filename: audioData?.fileName && !audioData.fileName.endsWith('.ogg')
      ? audioData.fileName
      : `voice_note.${ext}`,
  };
}

function getGeminiCompatibleMime(mime) {
  const clean = cleanMimeType(mime);
  if (clean === 'audio/mp4' || clean === 'audio/x-m4a') return 'audio/m4a';
  if (clean === 'audio/mpeg') return 'audio/mp3';
  if (clean === 'audio/opus') return 'audio/ogg';
  return clean || 'audio/ogg';
}

function formatAxiosError(err) {
  const status = err?.response?.status;
  const apiMessage =
    err?.response?.data?.error?.message ||
    (typeof err?.response?.data?.error === 'string' ? err.response.data.error : '') ||
    err?.message ||
    'Unknown error';
  return status ? `HTTP ${status}: ${apiMessage}` : apiMessage;
}

function composeSttPrompt(basePrompt, vocabularyPrompt) {
  const clean = String(vocabularyPrompt || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  if (!clean) return basePrompt;
  return `${basePrompt} مصطلحات وأسماء المتجر: ${clean}`;
}

async function transcribeWithWhisperEndpoint({ endpointUrl, apiKey, model, providerLabel, audioData, vocabularyPrompt, timeoutMs = 25000 }) {
  const { filename, contentType } = getWhisperUploadMeta(audioData);
  const form = new FormData();
  form.append('file', audioData.buffer, { filename, contentType });
  form.append('model', model);
  form.append('language', 'ar');
  form.append('prompt', composeSttPrompt(EGYPTIAN_STT_PROMPT, vocabularyPrompt));
  form.append('response_format', 'json');
  form.append('temperature', '0.0');

  const response = await axios.post(endpointUrl, form, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...form.getHeaders(),
    },
    timeout: timeoutMs,
  });

  const text = cleanTranscriptText(response.data?.text || '');
  return {
    text,
    provider: providerLabel,
    model,
    raw: response.data,
  };
}

/**
 * Transcribe audio using Groq Whisper (whisper-large-v3 / whisper-large-v3-turbo).
 */
async function transcribeWithGroq(audioData, apiKey, model = 'whisper-large-v3', vocabularyPrompt = '') {
  return transcribeWithWhisperEndpoint({
    endpointUrl: 'https://api.groq.com/openai/v1/audio/transcriptions',
    apiKey,
    model,
    providerLabel: 'GROQ_WHISPER',
    audioData,
    vocabularyPrompt,
    timeoutMs: 25000,
  });
}

/**
 * Transcribe audio using OpenAI Whisper (whisper-1).
 */
async function transcribeWithOpenAI(audioData, apiKey, vocabularyPrompt = '') {
  return transcribeWithWhisperEndpoint({
    endpointUrl: 'https://api.openai.com/v1/audio/transcriptions',
    apiKey,
    model: 'whisper-1',
    providerLabel: 'OPENAI_WHISPER',
    audioData,
    vocabularyPrompt,
    timeoutMs: 30000,
  });
}

const TRANSCRIPTION_PROMPT =
  'أنت مفرغ صوتي محترف للعامية المصرية واللغة العربية والإنجليزية في محادثات خدمة العملاء. فرّغ الكلمات المنطوقة فعلياً في هذا المقطع الصوتي بدقة تامة وبنفس لهجة المتحدث دون تلخيص ودون تحويل لفصحى ودون اختلاق أو تخمين أي كلمات غير مسموعة. اكتب فقط النص المنطوق نفسه مباشرة دون أي مقدمات أو تعليقات. إذا كان المقطع صمتاً أو ضوضاء فقط بلا كلام بشري واضح فاكتب: NO_SPEECH';

const NON_SPEECH_META_RE =
  /^[\s.،؛:!؟\-_"'\[\]()]*((?:ال)?صوت\s*(?:غير\s*واضح|مش\s*واضح|غير\s*مسموع|منخفض|ضعيف)|(?:لا\s*يوجد|مفيش)\s*(?:كلام|صوت)(?:\s*واضح|\s*مسموع)?|غير\s*مفهوم|inaudible|unintelligible|no[_\s]*speech|silence|empty\s*audio)[\s.،؛:!؟\-_"'\[\]()]*$/i;

const INLINE_META_BRACKET_RE =
  /[\[(]\s*(?:صوت\s*(?:غير\s*واضح|مش\s*واضح)|غير\s*واضح|غير\s*مسموع|موسيقى|ضوضاء|inaudible|unintelligible|music|silence)\s*[\])]/gi;

function cleanTranscriptText(rawText) {
  const cleaned = String(rawText || '')
    .replace(INLINE_META_BRACKET_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || NON_SPEECH_META_RE.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function extractGeminiCandidateText(responseData) {
  const parts = responseData?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

/**
 * Transcribe audio using Google Gemini multimodal audio.
 */
async function transcribeWithGemini(audioData, apiKey, model = GEMINI_STT_MODELS[0], vocabularyPrompt = '') {
  const base64Audio = audioData.buffer.toString('base64');
  const cleanMime = getGeminiCompatibleMime(audioData.mimeType);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: composeSttPrompt(TRANSCRIPTION_PROMPT, vocabularyPrompt) },
          {
            inlineData: {
              mimeType: cleanMime,
              data: base64Audio,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.0,
      maxOutputTokens: 1000,
    },
  };

  const response = await axios.post(url, payload, {
    headers: { 'Content-Type': 'application/json' },
    timeout: 30000,
  });

  const text = cleanTranscriptText(extractGeminiCandidateText(response.data));
  return {
    text,
    provider: 'GOOGLE_GEMINI',
    model,
    raw: response.data,
  };
}

/**
 * Transcribe audio using OpenRouter multimodal audio (requires mp3 or wav).
 */
async function transcribeWithOpenRouter(audioData, apiKey, baseUrl) {
  const cleanMime = cleanMimeType(audioData.mimeType);
  const format = cleanMime === 'audio/wav' || cleanMime === 'audio/x-wav' ? 'wav' : 'mp3';
  const endpointBase = (baseUrl || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const url = `${endpointBase}/chat/completions`;
  const base64Audio = audioData.buffer.toString('base64');

  const response = await axios.post(
    url,
    {
      model: 'google/gemini-2.5-flash',
      temperature: 0.0,
      max_tokens: 1000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: TRANSCRIPTION_PROMPT },
            {
              type: 'input_audio',
              input_audio: {
                data: base64Audio,
                format,
              },
            },
          ],
        },
      ],
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    }
  );

  const text = cleanTranscriptText(response.data?.choices?.[0]?.message?.content || '');
  return {
    text,
    provider: 'OPENROUTER_GEMINI',
    model: 'google/gemini-2.5-flash',
    raw: response.data,
  };
}

/**
 * Main STT function: Transcribes incoming audio into Egyptian Arabic text.
 * Automatically tries providers in order: Groq → OpenAI → Google Gemini → OpenRouter.
 *
 * @param {Object} params
 * @param {string|Buffer} params.audioSource - Audio URL, local path, meta-media:ID, or Buffer
 * @param {string} [params.companyId] - Tenant ID to resolve company-specific keys
 * @param {string} [params.sessionId] - WhatsApp session ID for Meta media download
 * @param {string} [params.mimeType] - Audio MIME type if known
 * @returns {Promise<{ text: string, provider: string, language: string, model?: string, raw?: any }>}
 */
async function transcribeAudio(params = {}) {
  const { audioSource, companyId, sessionId, mimeType, messageId, vocabularyPrompt = '' } = params;

  if (!audioSource) {
    throw new Error('audioSource is required for STT transcription');
  }

  const rawAudioData = await fetchAudioBuffer(audioSource, { sessionId, companyId, mimeType, messageId });
  if (!rawAudioData.buffer || rawAudioData.buffer.length === 0) {
    throw new Error('Audio buffer is empty');
  }

  const audioData = await normalizeAudioForStt(rawAudioData);
  const errors = [];

  // 1. Try Groq Whisper (fastest ~200ms) across all active GROQ keys
  const groqKeys = await getProviderKeys(companyId, 'GROQ');
  for (const groqKey of groqKeys) {
    for (const model of GROQ_STT_MODELS) {
      try {
        console.log(`🎙️ [STT] Transcribing with Groq Whisper (${model}, ${groqKey.source})...`);
        const result = await transcribeWithGroq(audioData, groqKey.apiKey, model, vocabularyPrompt);
        if (result.text) {
          console.log(`✅ [STT] Groq transcription: "${result.text}"`);
          return { text: result.text, provider: result.provider, model: result.model, language: 'ar', raw: result.raw };
        }
        errors.push(`Groq(${model}): empty transcript`);
        break;
      } catch (groqErr) {
        const msg = formatAxiosError(groqErr);
        console.warn(`⚠️ [STT] Groq Whisper (${model}) failed:`, msg);
        errors.push(`Groq(${model}): ${msg}`);
        const status = groqErr?.response?.status;
        if (status === 401 || status === 403) break;
      }
    }
  }

  // 2. Try OpenAI Whisper across all active OPENAI keys
  const openaiKeys = await getProviderKeys(companyId, 'OPENAI');
  for (const openaiKey of openaiKeys) {
    try {
      console.log(`🎙️ [STT] Transcribing with OpenAI Whisper (${openaiKey.source})...`);
      const result = await transcribeWithOpenAI(audioData, openaiKey.apiKey, vocabularyPrompt);
      if (result.text) {
        console.log(`✅ [STT] OpenAI transcription: "${result.text}"`);
        return { text: result.text, provider: result.provider, model: result.model, language: 'ar', raw: result.raw };
      }
      errors.push('OpenAI: empty transcript');
    } catch (openaiErr) {
      const msg = formatAxiosError(openaiErr);
      console.warn('⚠️ [STT] OpenAI Whisper failed:', msg);
      errors.push(`OpenAI: ${msg}`);
    }
  }

  // 3. Try Google Gemini Flash Multimodal Audio across all active GOOGLE keys
  const googleKeys = await getProviderKeys(companyId, 'GOOGLE');
  for (const googleKey of googleKeys) {
    for (const model of GEMINI_STT_MODELS) {
      try {
        console.log(`🎙️ [STT] Transcribing with Google Gemini (${model}, ${googleKey.source})...`);
        const result = await transcribeWithGemini(audioData, googleKey.apiKey, model, vocabularyPrompt);
        if (result.text) {
          console.log(`✅ [STT] Gemini transcription: "${result.text}"`);
          return { text: result.text, provider: result.provider, model: result.model, language: 'ar', raw: result.raw };
        }
        errors.push(`Gemini(${model}): empty transcript`);
      } catch (geminiErr) {
        const msg = formatAxiosError(geminiErr);
        console.warn(`⚠️ [STT] Google Gemini (${model}) failed:`, msg);
        errors.push(`Gemini(${model}): ${msg}`);
        const status = geminiErr?.response?.status;
        if (status === 401 || status === 403) break;
      }
    }
  }

  // 4. Final fallback: OpenRouter multimodal audio (only for mp3/wav)
  const cleanNormalizedMime = cleanMimeType(audioData.mimeType);
  if (cleanNormalizedMime === 'audio/mpeg' || cleanNormalizedMime === 'audio/mp3' || cleanNormalizedMime === 'audio/wav' || cleanNormalizedMime === 'audio/x-wav') {
    const openRouterKeys = await getProviderKeys(companyId, 'OPENROUTER');
    for (const orKey of openRouterKeys) {
      try {
        console.log(`🎙️ [STT] Transcribing with OpenRouter Gemini (${orKey.source})...`);
        const result = await transcribeWithOpenRouter(audioData, orKey.apiKey, orKey.baseUrl);
        if (result.text) {
          console.log(`✅ [STT] OpenRouter transcription: "${result.text}"`);
          return { text: result.text, provider: result.provider, model: result.model, language: 'ar', raw: result.raw };
        }
        errors.push('OpenRouter: empty transcript');
      } catch (orErr) {
        const msg = formatAxiosError(orErr);
        console.warn('⚠️ [STT] OpenRouter STT failed:', msg);
        errors.push(`OpenRouter: ${msg}`);
      }
    }
  }

  throw new Error(`All STT transcription providers failed: ${errors.join(' | ') || 'No active AI key for GROQ, OPENAI, GOOGLE, or OPENROUTER'}`);
}

const AUDIO_URL_EXT_RE = /\.(ogg|oga|opus|mp3|wav|m4a|webm|aac|amr|flac)(\?.*)?$/i;

function isAudioAttachmentItem(item) {
  if (!item) return false;
  if (typeof item === 'string') {
    const trimmed = item.trim();
    if (/^data:audio\//i.test(trimmed)) return true;
    return AUDIO_URL_EXT_RE.test(trimmed);
  }
  if (typeof item !== 'object') return false;
  const kind = String(item.type || item.kind || '').trim().toLowerCase();
  if (kind === 'audio' || kind === 'voice') return true;
  if (kind === 'image' || kind === 'photo' || kind === 'video') return false;
  const mime = cleanMimeType(item.mimeType || item.mime_type || item.contentType || item.content_type);
  if (mime.startsWith('audio/')) return true;
  const src = String(item.data_url || item.dataUrl || item.url || item.file_url || item.fileUrl || '').trim();
  if (/^data:audio\//i.test(src)) return true;
  return AUDIO_URL_EXT_RE.test(src);
}

/**
 * Extracts and transcribes any audio attachments or direct audio payload from a chat request.
 * Preserves non-audio attachments (e.g. images) untouched.
 * Input is an untrusted request body: only the recording itself (base64) is accepted, never a URL, path or meta-media id.
 */
async function resolveTranscriptFromAudioInput({ audio, audioMimeType, attachments, images, companyId } = {}) {
  const rawList = Array.isArray(attachments)
    ? attachments
    : Array.isArray(images)
      ? images
      : images
        ? [images]
        : [];

  const audioInputs = [];
  const nonAudioAttachments = [];

  if (audio) {
    if (typeof audio === 'string' && audio.trim()) {
      audioInputs.push(audio);
    } else if (typeof audio === 'object') {
      const src = audio.data_url || audio.dataUrl || audio.url || audio.file_url || audio.fileUrl;
      if (src) audioInputs.push(src);
    }
  }

  for (const item of rawList) {
    if (isAudioAttachmentItem(item)) {
      if (typeof item === 'string') {
        audioInputs.push(item);
      } else {
        const mime = item.mimeType || item.mime_type || item.contentType || item.content_type || audioMimeType;
        let src = item.data_url || item.dataUrl || item.url || item.file_url || item.fileUrl;
        if (!src) {
          const b64 = String(item.base64_data || item.base64Data || '').trim();
          if (b64) {
            src = `data:${cleanMimeType(mime) || 'audio/ogg'};base64,${b64}`;
          }
        }
        if (src) audioInputs.push(src);
      }
    } else {
      nonAudioAttachments.push(item);
    }
  }

  if (audioInputs.length === 0) {
    return { hasAudio: false, transcript: '', provider: null, model: null, nonAudioAttachments };
  }

  const transcripts = [];
  let lastProvider = null;
  let lastModel = null;

  for (const source of audioInputs) {
    const recording = decodeDataUrl(source);
    if (!recording) {
      throw new Error('Audio must be sent as a base64 recording');
    }
    const sttRes = await transcribeAudio({
      audioSource: recording.buffer,
      mimeType: recording.mimeType,
      companyId,
    });
    const text = String(sttRes?.text || '').trim();
    if (text) transcripts.push(text);
    if (sttRes?.provider) lastProvider = sttRes.provider;
    if (sttRes?.model) lastModel = sttRes.model;
  }

  return {
    hasAudio: true,
    transcript: transcripts.join('\n').trim(),
    provider: lastProvider,
    model: lastModel,
    nonAudioAttachments,
  };
}

module.exports = {
  transcribeAudio,
  fetchAudioBuffer,
  normalizeAudioForStt,
  resolveTranscriptFromAudioInput,
  cleanTranscriptText,
  extractGeminiCandidateText,
  getExtensionFromMime,
  getMimeFromExtension,
  EGYPTIAN_STT_PROMPT,
  composeSttPrompt,
};
