const axios = require("axios");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getSharedPrismaClient } = require("../services/sharedDatabase");

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";
const ALLOWED_MODELS = [
  "google/gemini-3.1-flash-image",
  "google/gemini-3.1-flash-lite-image",
  "google/gemini-3-pro-image",
  "openai/gpt-image-2",
  "openai/gpt-image-1-mini",
  "openai/gpt-5.4-image-2",
  "x-ai/grok-imagine-image-quality",
];
const CONFIG_SYSTEM_NAME = "ai_image_generator_config";

async function getImageGeneratorConfig(prisma) {
  const setting = await prisma.systemSettings.findUnique({
    where: { systemName: CONFIG_SYSTEM_NAME },
  });
  if (!setting?.config) return null;
  return typeof setting.config === "string" ? JSON.parse(setting.config) : setting.config;
}

function resolveTierConfig(config, companyId) {
  const companyOverride = config.companies?.[companyId];
  if (companyOverride && companyOverride.enabled === false) return { enabled: false };
  const enabled = companyOverride?.enabled !== false;
  const tierKey = companyOverride?.tier || config.defaultTier || "balanced";
  const tier = config.tiers?.[tierKey];
  const maxDaily = companyOverride?.maxRequestsPerDay || config.defaultMaxRequestsPerDay || 50;
  return { enabled, tierKey, tier, maxDaily };
}

async function getDailyUsage(prisma, companyId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int as count FROM public.ai_provider_logs
     WHERE "companyId" = $1 AND scope = 'image_generation' AND action = 'generation_success' AND "createdAt" >= $2`,
    companyId, today
  );
  return rows?.[0]?.count || 0;
}

function getPrisma() {
  return getSharedPrismaClient();
}

async function getOpenRouterKeys() {
  const prisma = getPrisma();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, "apiKey", name, provider FROM public.ai_keys WHERE provider = 'OPENROUTER' AND "isActive" = true ORDER BY priority ASC`
  );
  return (rows || []).map((r) => ({ apiKey: r.apiKey, keyId: r.id, keyName: r.name, provider: "OPENROUTER" }));
}

async function getDirectGeminiKeys() {
  const prisma = getPrisma();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, "apiKey", name, provider FROM public.ai_keys WHERE provider IN ('GOOGLE', 'GEMINI', 'GOOGLE_AI') AND "isActive" = true ORDER BY priority ASC`
  );
  return (rows || []).map((r) => ({ apiKey: r.apiKey, keyId: r.id, keyName: r.name, provider: r.provider || "GOOGLE" }));
}

function isFailoverableImageError(error) {
  const status = error?.response?.status || 0;
  if ([401, 402, 403, 429, 500, 502, 503, 504].includes(status)) return true;
  const msg = String(error?.response?.data?.error?.message || error?.message || "").toLowerCase();
  return /(balance|credit|quota|rate.?limit|insufficient|billing|payment|unauthorized|forbidden)/i.test(msg);
}

const DIRECT_GEMINI_IMAGE_MODELS = {
  "google/gemini-3.1-flash-image": "gemini-2.5-flash-image",
  "google/gemini-3.1-flash-lite-image": "gemini-2.5-flash-image",
  "google/gemini-3-pro-image": "gemini-2.5-flash-image",
};

async function generateViaDirectGemini({ apiKey, model, systemPrompt, prompt, productImage, referenceImage }) {
  const geminiModel = DIRECT_GEMINI_IMAGE_MODELS[model] || "gemini-2.5-flash-image";
  const parts = [{ text: `${systemPrompt}\n\n${prompt}` }];
  for (const img of [productImage, referenceImage]) {
    if (typeof img === "string" && img.startsWith("data:")) {
      const m = img.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      }
    }
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await axios.post(
    url,
    {
      contents: [{ role: "user", parts }],
      generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
    },
    { headers: { "Content-Type": "application/json" }, timeout: 120000 }
  );
  const candidates = resp.data?.candidates || [];
  const rawImages = [];
  for (const cand of candidates) {
    for (const p of cand?.content?.parts || []) {
      const inline = p.inlineData || p.inline_data;
      if (inline?.data) {
        rawImages.push(`data:${inline.mimeType || inline.mime_type || "image/png"};base64,${inline.data}`);
      }
    }
  }
  return { rawImages, usedModel: `google/${geminiModel}`, usage: resp.data?.usageMetadata || null };
}

async function writeProviderLog({ companyId, keyId, keyName, provider = "OPENROUTER", action, status, latencyMs, model, message, cost }) {
  try {
    const prisma = getPrisma();
    const id = crypto.randomUUID();
    await prisma.$executeRawUnsafe(
      `INSERT INTO public.ai_provider_logs (id, provider, "keyId", "keyName", "companyId", scope, action, status, "latencyMs", model, message, metadata, "createdAt")
       VALUES ($1, $2, $3, $4, $5, 'image_generation', $6, $7, $8, $9, $10, $11, NOW())`,
      id, provider || 'OPENROUTER', keyId || null, keyName || null, companyId || null,
      action, status,
      latencyMs != null ? Math.round(latencyMs) : null,
      model || null,
      message || null,
      Number.isFinite(cost) ? JSON.stringify({ cost }) : null
    );
  } catch (e) {
    console.error("❌ [AI-IMAGE] Failed to write log:", e.message);
  }
}

function normalizeImageUrl(imgUrl) {
  if (!imgUrl || typeof imgUrl !== "string") return null;
  const trimmed = imgUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  // If it's a relative path starting with / or uploads/
  const cleanPath = trimmed.startsWith("/") ? trimmed.slice(1) : trimmed;
  const localCandidates = [
    path.resolve(process.cwd(), cleanPath),
    path.join(__dirname, "..", cleanPath),
    path.join(__dirname, "..", "uploads", cleanPath.replace(/^uploads\//, "")),
    path.join("/var/www/backend2", cleanPath),
  ];

  for (const candidate of localCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const ext = path.extname(candidate).toLowerCase().replace(".", "") || "png";
        const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
        const base64 = fs.readFileSync(candidate).toString("base64");
        return `data:${mime};base64,${base64}`;
      } catch (e) {
        console.warn("⚠️ [AI-IMAGE] Failed to read local image file:", e.message);
      }
    }
  }

  // Fallback to absolute HTTPS domain
  const publicBase = process.env.PUBLIC_APP_URL || process.env.BASE_URL || "https://maxp.online";
  return `${publicBase.replace(/\/+$/, "")}/${cleanPath}`;
}

exports.generateImage = async (req, res) => {
  const companyId = req.user?.companyId;
  let startTime = 0;
  let key = {};
  try {
    let { prompt, model, aspectRatio = "1:1", style, negativePrompt, size, quality, productImage, referenceImage, productImageUrl, referenceImageUrl, sourceImage, sourceImageUrl, editMode, n } = req.body;

    productImage = normalizeImageUrl(productImage || productImageUrl || sourceImage || sourceImageUrl);
    referenceImage = normalizeImageUrl(referenceImage || referenceImageUrl);
    const isEditMode = Boolean(editMode) && Boolean(productImage || referenceImage);

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ success: false, message: "الصورة مطلوب" });
    }

    const prisma = getPrisma();
    if (companyId) {
      const config = await getImageGeneratorConfig(prisma);
      if (config) {
        const tierCfg = resolveTierConfig(config, companyId);
        if (!tierCfg.enabled) {
          return res.status(403).json({ success: false, message: "مولد الصور غير مفعل لشركتك. تواصل مع الدعم الفني." });
        }
        if (tierCfg.maxDaily > 0) {
          const usage = await getDailyUsage(prisma, companyId);
          if (usage >= tierCfg.maxDaily) {
            return res.status(429).json({ success: false, message: `لقد تجاوزت الحد اليومي المسموح (${tierCfg.maxDaily} صورة). حاول مرة أخرى غداً.` });
          }
        }
        model = model || (tierCfg.tier?.model);
      }
    }
    model = model || "google/gemini-3.1-flash-image";

    if (!ALLOWED_MODELS.includes(model)) {
      return res.status(400).json({ success: false, message: "موديل غير مدعوم" });
    }

    const openRouterKeys = await getOpenRouterKeys();
    const geminiKeys = model.startsWith("google/") ? await getDirectGeminiKeys() : [];
    if (!openRouterKeys.length && !geminiKeys.length) {
      throw new Error("No active OPENROUTER or GOOGLE image generation key found in ai_keys table");
    }
    startTime = Date.now();

    const systemPrompt = isEditMode
      ? [
          "You are a professional commercial product photo and ad creative editor. Your ONLY output MUST be a valid edited image. NEVER return text descriptions.",
          "Edit the provided source image strictly according to the user's instructions (such as removing third-party brand logos, watermarks, unwanted text, or adjusting the background) while preserving the product's exact shape, material, colors, proportions, and photographic quality.",
          style ? `Style: ${style}.` : "",
          negativePrompt ? `Avoid: ${negativePrompt}.` : "",
          `Keep the output in ${aspectRatio} aspect ratio. Return ONLY the edited image — no introductory text, no explanation.`,
        ].filter(Boolean).join(" ")
      : [
          "You are a professional social media image designer. Your ONLY output MUST be a valid image. NEVER return text descriptions.",
          "Generate a high-quality commercial advertising scene based on the user's brief below.",
          productImage ? "The user has provided a reference product image. It is critical that you maintain the visual identity, colors, shape, and key details of the product from this reference image. Integrate it naturally into the scene with physically realistic lighting and contact shadows." : "",
          referenceImage ? "The user has provided a style reference image. Follow its stylistic approach — colors, composition, lighting, mood, typography choices, and overall aesthetic — while incorporating the brand's product, copy, and colors specified below." : "",
          style ? `Style: ${style}.` : "",
          negativePrompt ? `Avoid: ${negativePrompt}.` : "",
          `The image must be in ${aspectRatio} aspect ratio suitable for social media ads. Use the brand colors and typography specified. Ensure text is readable and well-positioned over the background.`,
          "Return ONLY the generated image — no introductory text, no explanation, no markdown formatting around the image.",
        ].filter(Boolean).join(" ");

    const supportedAspectRatios = {
      "1:1": { width: 1024, height: 1024 },
      "16:9": { width: 1344, height: 768 },
      "9:16": { width: 768, height: 1344 },
      "4:3": { width: 1152, height: 896 },
      "3:4": { width: 896, height: 1152 },
      "3:2": { width: 1216, height: 832 },
    };

    const dims = size || supportedAspectRatios[aspectRatio] || supportedAspectRatios["1:1"];

    const contentParts = [{ type: "text", text: prompt }];
    if (productImage) contentParts.push({ type: "image_url", image_url: { url: productImage } });
    if (referenceImage) contentParts.push({ type: "image_url", image_url: { url: referenceImage } });
    const userContent = contentParts.length > 1 ? contentParts : prompt;

    const isOpenAIModel = model.startsWith("openai/");
    let result = null;
    let imageUrl = "";
    let rawImages = [];
    let usedModel = model;
    let lastError = null;

    const callOpenRouterOnce = async (apiKey) => {
      const headers = {
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://maxp.online",
        "X-Title": "MaxP Social Image Generator",
      };
      const localImages = [];
      let localResult = null;
      if (isOpenAIModel) {
        const q = quality >= 91 ? "high" : quality >= 76 ? "medium" : "low";
        const outputFormat = req.body.structured?.output?.format || "png";
        const inpRefs = [];
        if (productImage) inpRefs.push({ type: "image_url", image_url: { url: productImage } });
        if (referenceImage) inpRefs.push({ type: "image_url", image_url: { url: referenceImage } });
        const nCount = Math.min(4, Math.max(1, parseInt(n) || 1));

        const resp = await axios.post(
          `${OPENROUTER_BASE}/images`,
          {
            model,
            prompt,
            n: nCount,
            quality: q,
            aspect_ratio: aspectRatio,
            output_format: outputFormat === "jpg" ? "jpeg" : outputFormat,
            ...(inpRefs.length ? { input_references: inpRefs } : {}),
          },
          { headers, timeout: 180000 }
        );
        localResult = resp.data;
        if (Array.isArray(localResult?.data)) {
          for (const d of localResult.data) {
            const u = d.b64_json ? `data:${d.media_type || "image/png"};base64,${d.b64_json}` : d.url;
            if (u) localImages.push(u);
          }
        }
      } else {
        const resp = await axios.post(
          `${OPENROUTER_BASE}/chat/completions`,
          {
            model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userContent },
            ],
            extra_body: { response_format: { type: "image" } },
            ...(dims ? { width: dims.width, height: dims.height } : {}),
          },
          { headers, timeout: 120000 }
        );
        localResult = resp.data;
        const msg = localResult?.choices?.[0]?.message;
        if (msg?.images) {
          const imgArr = Array.isArray(msg.images) ? msg.images : Object.values(msg.images);
          for (const img of imgArr) {
            if (typeof img === "string") localImages.push(img);
            else if (img?.image_url?.url) localImages.push(img.image_url.url);
            else if (img?.url) localImages.push(img.url);
          }
        }
        if (!localImages.length && msg?.content) {
          if (typeof msg.content === "string") {
            const c = msg.content.trim();
            if (c.startsWith("data:image/") || c.startsWith("http")) localImages.push(c);
            else {
              const m = c.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/);
              if (m) localImages.push(m[1]);
            }
          } else if (Array.isArray(msg.content)) {
            for (const part of msg.content) {
              if (part.type === "image_url" && part.image_url?.url) localImages.push(part.image_url.url);
            }
          }
        }
        if (!localImages.length && msg?.image_url?.url) localImages.push(msg.image_url.url);
        if (!localImages.length && localResult?.data?.[0]?.url) localImages.push(localResult.data[0].url);
      }
      return { localResult, localImages };
    };

    for (const candidate of openRouterKeys) {
      key = candidate;
      try {
        const out = await callOpenRouterOnce(candidate.apiKey);
        result = out.localResult;
        rawImages = out.localImages;
        usedModel = result?.model || model;
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        const detail = err?.response?.data?.error?.message || err.message;
        writeProviderLog({
          companyId,
          keyId: candidate.keyId,
          keyName: candidate.keyName,
          provider: "OPENROUTER",
          action: "generation_failed",
          status: "failed",
          latencyMs: Date.now() - startTime,
          model,
          message: detail,
        });
        if (!isFailoverableImageError(err)) throw err;
      }
    }

    // Fallback to direct Google Gemini image generation when OpenRouter keys fail (e.g. <$1 credit)
    if ((lastError || !openRouterKeys.length) && geminiKeys.length > 0 && model.startsWith("google/")) {
      for (const gKey of geminiKeys) {
        key = gKey;
        try {
          const gOut = await generateViaDirectGemini({
            apiKey: gKey.apiKey,
            model,
            systemPrompt,
            prompt,
            productImage,
            referenceImage,
          });
          if (gOut.rawImages.length > 0) {
            rawImages = gOut.rawImages;
            usedModel = gOut.usedModel;
            result = { model: usedModel, usage: gOut.usage };
            lastError = null;
            break;
          }
        } catch (gErr) {
          lastError = gErr;
          const detail = gErr?.response?.data?.error?.message || gErr.message;
          writeProviderLog({
            companyId,
            keyId: gKey.keyId,
            keyName: gKey.keyName,
            provider: gKey.provider || "GOOGLE",
            action: "generation_failed",
            status: "failed",
            latencyMs: Date.now() - startTime,
            model,
            message: detail,
          });
          if (!isFailoverableImageError(gErr)) break;
        }
      }
    }

    if (lastError) {
      throw lastError;
    }

    imageUrl = rawImages[0] || "";
    const latencyMs = Date.now() - startTime;

    writeProviderLog({
      companyId,
      keyId: key.keyId,
      keyName: key.keyName,
      provider: key.provider || "OPENROUTER",
      action: "generation_success",
      status: "success",
      latencyMs,
      model: usedModel,
      cost: result?.usage?.cost,
    });

    if (!imageUrl && !rawImages.length) {
      return res.status(200).json({ success: true, data: { imageUrl: "", images: [], model: usedModel, usage: result?.usage || null } });
    }

    if (!rawImages.length && imageUrl) {
      rawImages = [imageUrl];
    }

    const savedImages = [];
    const relativeDir = `uploads/ai-images/${companyId || "unknown"}`;
    const absoluteDir = path.join(__dirname, "..", relativeDir);
    if (!fs.existsSync(absoluteDir)) fs.mkdirSync(absoluteDir, { recursive: true });

    for (let i = 0; i < rawImages.length; i++) {
      const img = rawImages[i];
      if (img.startsWith("data:")) {
        const ext = img.startsWith("data:image/png") ? "png" : "jpg";
        const buffer = Buffer.from(img.split(",")[1], "base64");
        const filename = `${Date.now()}-${i}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
        fs.writeFileSync(path.join(absoluteDir, filename), buffer);
        try {
          const meta = {
            prompt: prompt?.slice(0, 2000) || "",
            platform: req.body.structured?.platform || "",
            aspectRatio: req.body.structured?.aspectRatio || aspectRatio,
            purpose: req.body.structured?.campaign?.purpose || "",
            model: usedModel,
          };
          fs.writeFileSync(path.join(absoluteDir, `${filename}.meta.json`), JSON.stringify(meta));
        } catch {}
        savedImages.push(`/${relativeDir}/${filename}`);
      } else {
        savedImages.push(img);
      }
    }

    if (savedImages.length > 0) {
      imageUrl = savedImages[0];
    }

    return res.status(200).json({
      success: true,
      data: {
        imageUrl,
        images: savedImages,
        model: usedModel,
        usage: result.usage || null,
      },
    });
  } catch (error) {
    const elapsed = startTime ? Date.now() - startTime : 0;
    const status = error.response?.status || 500;
    const detail = error.response?.data?.error?.message || error.message;
    writeProviderLog({
      companyId, keyId: key.keyId, keyName: key.keyName,
      action: 'generation_failed',
      status: 'failed',
      latencyMs: elapsed,
      model: req.body?.model || ALLOWED_MODELS[0],
      message: detail,
    });
    return res.status(status).json({ success: false, message: detail });
  }
};
