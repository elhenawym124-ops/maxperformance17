const { resolveAiKey, callChatCompletion, parseDraftResponse } = require('./radiologyAiDraftService');

const BASE_URL_MAP = {
  OPENROUTER: 'https://openrouter.ai/api/v1',
  OPENAI: 'https://api.openai.com/v1',
  GROQ: 'https://api.groq.com/openai/v1',
  DEEPSEEK: 'https://api.deepseek.com/v1',
  ANTHROPIC: 'https://api.anthropic.com/v1',
  GOOGLE: 'https://generativelanguage.googleapis.com/v1beta',
  MISTRAL: 'https://api.mistral.ai/v1',
  NVIDIA: 'https://integrate.api.nvidia.com/v1',
  HUGGINGFACE: 'https://router.huggingface.co/v1',
  OLLAMA: 'http://localhost:11434/v1',
};

const FALLBACK_MODELS_BY_PROVIDER = {
  GOOGLE: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-1.5-flash'],
  OPENROUTER: ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001'],
  OPENAI: ['gpt-4o-mini'],
  GROQ: ['llama-3.3-70b-versatile', 'qwen/qwen3.8-27b'],
  DEEPSEEK: ['deepseek-chat'],
  ANTHROPIC: ['claude-3-5-haiku-latest'],
  MISTRAL: ['mistral-small-latest'],
  NVIDIA: ['nvidia/llama-3.1-nemotron-70b-instruct'],
  HUGGINGFACE: ['meta-llama/Meta-Llama-3.1-8B-Instruct'],
  OLLAMA: ['llama3.1'],
};

let sharedDbModule = null;
function safeGetPrisma() {
  if (!sharedDbModule) {
    try {
      sharedDbModule = require('./sharedDatabase');
    } catch {
      return null;
    }
  }
  try {
    return sharedDbModule.getSharedPrismaClient ? sharedDbModule.getSharedPrismaClient() : null;
  } catch {
    return null;
  }
}

const TOOL_CREDIT_COSTS = {
  emma: 1,
  leo: 2,
  alphaSingle: 3,
  alphaPack5: 15,
  alphaRemoveBgStandard: 0,
  prefill: 3,
  studioStart: 17,
  bekam: 3,
  healthFix: 2,
};

// Local-only fallback store used strictly when Prisma models aren't generated yet
const memoryWallets = new Map();
const memoryTransactions = new Map();
const memoryDrafts = new Map();

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function insufficientCreditsError(balance, cost) {
  return createHttpError(402, `رصيد الكريدت غير كافٍ (المتاح: ${balance}، المطلوب: ${cost})`);
}

function utcMonthStart(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function isBeforeCurrentMonth(createdAt, monthStart) {
  if (!createdAt) return false;
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt);
  return !Number.isNaN(created.getTime()) && created.getTime() < monthStart.getTime();
}

async function applyMonthlyRefill(wallet, prisma) {
  if (!wallet || !prisma) return wallet;
  const monthStart = utcMonthStart();
  if (!isBeforeCurrentMonth(wallet.createdAt, monthStart)) return wallet;

  const oldBalance = Number.isFinite(Number(wallet.balance)) ? Number(wallet.balance) : 0;
  const allowance = Number.isFinite(Number(wallet.monthlyAllowance)) ? Number(wallet.monthlyAllowance) : oldBalance;
  const targetBalance = Math.max(oldBalance, allowance);
  const delta = targetBalance - oldBalance;
  const walletId = wallet.id;
  const key = String(wallet.companyId || '');

  const run = async (tx) => {
    if (tx.marketplaceCreditTransaction?.findFirst) {
      const existing = await tx.marketplaceCreditTransaction.findFirst({
        where: { walletId, tool: 'monthly_refill', createdAt: { gte: monthStart } },
      });
      if (existing) return null;
    }
    if (!tx.marketplaceCreditWallet?.updateMany) return null;

    const updated = await tx.marketplaceCreditWallet.updateMany({
      where: { id: walletId, balance: oldBalance },
      data: { balance: targetBalance },
    });
    if (!updated || Number(updated.count) === 0) return null;

    if (tx.marketplaceCreditTransaction?.create) {
      await tx.marketplaceCreditTransaction.create({
        data: {
          walletId,
          companyId: key,
          tool: 'monthly_refill',
          creditsDelta: delta,
          balanceAfter: targetBalance,
          description: delta > 0 ? 'تجديد الكريدت الشهري' : 'تجديد الكريدت الشهري (لا تغيير)',
        },
      });
    }
    return { ...wallet, balance: targetBalance };
  };

  let result = null;
  try {
    if (prisma.$transaction) {
      result = await prisma.$transaction(run);
    } else {
      result = await run(prisma);
    }
  } catch {
    result = null;
  }

  if (!result && prisma.marketplaceCreditWallet?.findUnique) {
    try {
      const fresh = await prisma.marketplaceCreditWallet.findUnique({ where: { id: walletId } });
      if (fresh) return fresh;
    } catch {
      // keep the wallet we already have
    }
  }
  return result || wallet;
}

async function getOrCreateWallet(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  if (prisma?.marketplaceCreditWallet?.upsert) {
    return prisma.marketplaceCreditWallet.upsert({
      where: { companyId: key },
      update: {},
      create: {
        companyId: key,
        balance: 30,
        monthlyAllowance: 30,
        planTier: 'FREE_TRIAL',
      },
    });
  }

  if (!memoryWallets.has(key)) {
    memoryWallets.set(key, {
      id: `mem-wallet-${key}`,
      companyId: key,
      balance: 30,
      monthlyAllowance: 30,
      planTier: 'FREE_TRIAL',
      updatedAt: new Date().toISOString(),
    });
  }
  return memoryWallets.get(key);
}

async function getWalletSummary(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const initialWallet = await getOrCreateWallet(key, prisma);
  const wallet = await applyMonthlyRefill(initialWallet, prisma);

  let transactions = [];
  if (prisma?.marketplaceCreditTransaction?.findMany) {
    transactions = await prisma.marketplaceCreditTransaction.findMany({
      where: { companyId: key },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  } else {
    transactions = (memoryTransactions.get(key) || []).slice(0, 20);
  }

  return {
    wallet,
    toolCosts: TOOL_CREDIT_COSTS,
    plans: [
      { id: 'STARTER', name: 'Starter', priceUsd: 25, credits: 850, unlimitedTools: ['calculator', 'qr-barcode', 'dashboard'] },
      { id: 'PRO', name: 'Pro', priceUsd: 50, credits: 1700, popular: true, unlimitedTools: ['calculator', 'qr-barcode', 'dashboard', 'opportunities', 'tax-assistant'] },
    ],
    transactions,
  };
}

function calculateCustomPlan(usage = {}) {
  const studio = Math.max(0, Number(usage.studio || 0));
  const alpha = Math.max(0, Number(usage.alpha || 0));
  const leo = Math.max(0, Number(usage.leo || 0));
  const emma = Math.max(0, Number(usage.emma || 0));
  const bekam = Math.max(0, Number(usage.bekam || 0));

  const totalCredits = studio * 18 + alpha * 3 + leo * 2 + emma * 1 + bekam * 4;
  const listPriceUsd = Math.round(totalCredits * 0.0296 * 100) / 100;
  const discountedPriceUsd = Math.round(listPriceUsd * 0.8 * 100) / 100;

  return {
    breakdown: { studio, alpha, leo, emma, bekam },
    totalCredits,
    discountPct: 20,
    listPriceUsd,
    discountedPriceUsd,
    billingDays: 30,
  };
}

async function assertCredits(companyId, toolOrAmount, amountOrPrisma, maybePrisma) {
  let tool = 'credits';
  let amount;
  let prisma;
  if (typeof toolOrAmount === 'number') {
    amount = toolOrAmount;
    if (arguments.length >= 3 && (amountOrPrisma === null || typeof amountOrPrisma === 'object')) {
      prisma = amountOrPrisma;
    } else if (maybePrisma !== undefined) {
      prisma = maybePrisma;
    } else {
      prisma = safeGetPrisma();
    }
  } else {
    tool = toolOrAmount || 'credits';
    amount = amountOrPrisma;
    prisma = maybePrisma !== undefined ? maybePrisma : safeGetPrisma();
  }

  const key = String(companyId || 'default');
  const cost = Math.max(0, Number(amount || 0) || 0);
  const initialWallet = await getOrCreateWallet(key, prisma);
  const wallet = await applyMonthlyRefill(initialWallet, prisma);
  if (cost > 0 && Number(wallet.balance || 0) < cost) {
    throw insufficientCreditsError(wallet.balance, cost);
  }
  return { wallet, cost, tool };
}

async function deductCredits(companyId, tool, amount, description, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const cost = Math.max(0, Number(amount || 0) || 0);
  const initialWallet = await getOrCreateWallet(key, prisma);
  const wallet = await applyMonthlyRefill(initialWallet, prisma);

  if (cost === 0) {
    return { wallet, deducted: 0 };
  }

  if (Number(wallet.balance || 0) < cost) {
    throw insufficientCreditsError(wallet.balance, cost);
  }

  if (prisma?.marketplaceCreditWallet?.updateMany) {
    const run = async (tx) => {
      const result = await tx.marketplaceCreditWallet.updateMany({
        where: { id: wallet.id, balance: { gte: cost } },
        data: { balance: { decrement: cost } },
      });
      if (!result || Number(result.count) === 0) {
        throw insufficientCreditsError(wallet.balance, cost);
      }
      let updated = null;
      if (tx.marketplaceCreditWallet?.findUnique) {
        updated = await tx.marketplaceCreditWallet.findUnique({ where: { id: wallet.id } });
      }
      if (!updated) {
        updated = { ...wallet, balance: Math.max(0, Number(wallet.balance || 0) - cost) };
      }
      if (!tx.marketplaceCreditTransaction?.create) {
        return { wallet: updated, deducted: cost };
      }
      await tx.marketplaceCreditTransaction.create({
        data: {
          walletId: wallet.id,
          companyId: key,
          tool,
          creditsDelta: -cost,
          balanceAfter: updated.balance,
          description: description || tool,
        },
      });
      return { wallet: updated, deducted: cost };
    };
    if (prisma.$transaction) {
      return prisma.$transaction(run);
    }
    return run(prisma);
  }

  wallet.balance -= cost;
  wallet.updatedAt = new Date().toISOString();
  const list = memoryTransactions.get(key) || [];
  list.unshift({
    id: `tx-${Date.now()}`,
    walletId: wallet.id,
    companyId: key,
    tool,
    creditsDelta: -cost,
    balanceAfter: wallet.balance,
    description: description || tool,
    createdAt: new Date().toISOString(),
  });
  memoryTransactions.set(key, list);
  return { wallet, deducted: cost };
}

function normalizeBaseUrl(rawUrl, provider) {
  const fallback = BASE_URL_MAP[provider] || 'https://api.openai.com/v1';
  const cleaned = String(rawUrl || fallback).trim().replace(/\/+$/, '');
  return cleaned || fallback;
}

function buildAiCandidateList(rows, primaryFallback) {
  const candidates = [];
  const seen = new Set();
  const push = (provider, apiKey, baseUrl, model) => {
    if (!apiKey || !model) return;
    const prov = String(provider || 'GOOGLE').toUpperCase();
    const normUrl = normalizeBaseUrl(baseUrl, prov);
    const key = `${prov}:${apiKey}:${normUrl}:${model}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ provider: prov, apiKey, baseUrl: normUrl, model });
  };

  const isRowUsable = (row) => {
    if (!row || !row.apiKey) return false;
    const max = Number(row.maxRequestsPerDay);
    const used = Number(row.currentUsage || 0);
    if (Number.isFinite(max) && max > 0 && used >= max) return false;
    return true;
  };
  const isCentral = (row) => String(row.keyType || '').toUpperCase() === 'CENTRAL';
  const orderedRows = (Array.isArray(rows) ? rows : [])
    .filter(isRowUsable)
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const ownDiff = (isCentral(a.row) ? 1 : 0) - (isCentral(b.row) ? 1 : 0);
      if (ownDiff !== 0) return ownDiff;
      const priorityDiff = Number(a.row.priority ?? 0) - Number(b.row.priority ?? 0);
      if (priorityDiff !== 0) return priorityDiff;
      return a.index - b.index;
    })
    .map((entry) => entry.row);

  for (const row of orderedRows) {
    const prov = String(row.provider || 'GOOGLE').toUpperCase();
    const enabledModels = Array.isArray(row.aiModelConfigs)
      ? row.aiModelConfigs.map((m) => m?.modelName).filter(Boolean)
      : [];
    const models = [...enabledModels, ...(FALLBACK_MODELS_BY_PROVIDER[prov] || ['gpt-4o-mini'])];
    for (const model of models) {
      push(prov, row.apiKey, row.baseUrl, model);
    }
  }

  if (primaryFallback?.apiKey && isRowUsable(primaryFallback)) {
    const prov = String(primaryFallback.provider || 'GOOGLE').toUpperCase();
    push(prov, primaryFallback.apiKey, primaryFallback.baseUrl, primaryFallback.model);
    for (const model of FALLBACK_MODELS_BY_PROVIDER[prov] || []) {
      push(prov, primaryFallback.apiKey, primaryFallback.baseUrl, model);
    }
  }
  return candidates;
}

async function callVisionOrChat({ baseUrl, apiKey, model, system, user, imageDataUrl, maxTokens = 1500, timeoutMs = 80000 }) {
  const effectiveTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 80000;
  const cleanDataUrl = typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') ? imageDataUrl : '';
  if (!cleanDataUrl) {
    return callChatCompletion({ baseUrl, apiKey, model, system, user, maxTokens, timeoutMs: effectiveTimeout });
  }

  const match = cleanDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return callChatCompletion({ baseUrl, apiKey, model, system, user, maxTokens, timeoutMs: effectiveTimeout });
  }
  const mimeType = match[1];
  const base64Data = match[2];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  try {
    if (baseUrl.includes('generativelanguage')) {
      const response = await fetch(`${baseUrl}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: `${system}\n\n${user}` },
              { inlineData: { mimeType, data: base64Data } },
            ],
          }],
          generationConfig: { temperature: 0.3, maxOutputTokens: Math.max(maxTokens, 2048) },
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`AI HTTP ${response.status}`);
      const json = await response.json();
      return parseDraftResponse(json.candidates?.[0]?.content?.parts?.map((p) => p.text).join(''));
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: [
              { type: 'text', text: user },
              { type: 'image_url', image_url: { url: cleanDataUrl } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`AI HTTP ${response.status}`);
    const json = await response.json();
    return parseDraftResponse(json.choices?.[0]?.message?.content);
  } finally {
    clearTimeout(timer);
  }
}

async function runMarketplaceAiCompletion({ companyId, system, user, imageDataUrl, maxTokens = 1500 }, prisma = safeGetPrisma()) {
  let rows = [];
  if (prisma?.aiKey?.findMany) {
    rows = await prisma.aiKey.findMany({
      where: {
        isActive: true,
        OR: [{ companyId }, { keyType: 'CENTRAL' }],
      },
      include: {
        aiModelConfigs: {
          where: { isEnabled: true },
          orderBy: { priority: 'asc' },
        },
      },
      orderBy: { priority: 'asc' },
    }).catch(async () => prisma.aiKey.findMany({
      where: { isActive: true, OR: [{ companyId }, { keyType: 'CENTRAL' }] },
      orderBy: { priority: 'asc' },
    }).catch(() => []));
  }

  const primary = await resolveAiKey(prisma, companyId).catch(() => null);
  const candidates = buildAiCandidateList(rows, primary);

  if (candidates.length === 0) {
    const err = new Error('لا يوجد مفتاح ذكاء اصطناعي نشط. تواصل مع الدعم الفني.');
    err.statusCode = 422;
    throw err;
  }

  let lastError = null;
  const deadlineMs = 80000;
  const startedAt = Date.now();
  for (const cfg of candidates) {
    const remainingMs = deadlineMs - (Date.now() - startedAt);
    if (remainingMs <= 0) break;
    try {
      const text = await callVisionOrChat({ ...cfg, system, user, imageDataUrl, maxTokens, timeoutMs: Math.min(remainingMs, 30000) });
      return { text, modelUsed: cfg.model };
    } catch (err) {
      lastError = err;
      const safeMessage = String(err?.message || err || '').split(String(cfg.apiKey || '')).join('***');
      console.error('[MarketplaceHubAI]', cfg.provider, cfg.model, safeMessage);
    }
  }

  const finalErr = new Error('تعذر الاتصال بمزود الذكاء الاصطناعي. حاول مرة أخرى.');
  finalErr.statusCode = 502;
  throw finalErr;
}

function parseAiJsonObject(raw) {
  const text = String(raw || '').trim();
  const attempts = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) attempts.push(fence[1].trim());
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    attempts.push(text.slice(firstBrace, lastBrace + 1));
  }
  attempts.push(text);

  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // try next candidate
    }
  }
  throw createHttpError(502, 'رد الذكاء الاصطناعي غير مكتمل. حاول مرة أخرى.');
}

function asText(value, fallback = '') {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}

function asTextArray(value) {
  if (Array.isArray(value)) {
    return value.map((item) => asText(item)).filter((item) => item !== '');
  }
  if (value === null || value === undefined) return [];
  const single = asText(value);
  return single ? [single] : [];
}

function asNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeEstimatedRange(raw, fallbackCurrency = 'EGP') {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const currency = asText(obj.currency, fallbackCurrency) || fallbackCurrency;
  return {
    min: asNumberOrNull(obj.min),
    max: asNumberOrNull(obj.max),
    currency,
  };
}

function normalizePlatformNotes(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return {
          platform: asText(item.platform),
          positioning: asText(item.positioning),
          tip: asText(item.tip),
        };
      }
      return { platform: '', positioning: asText(item), tip: '' };
    })
    .filter((note) => note.platform || note.positioning || note.tip);
}

function normalizeArtDirection(raw) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const lighting = obj.lightingSetup;
  return {
    enhancedPrompt: asText(obj.enhancedPrompt),
    lightingSetup: asText(lighting),
    angles: asTextArray(obj.angles),
    complianceChecklist: asTextArray(obj.complianceChecklist),
  };
}

function normalizeAttributes(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => ({
      key: asText(item?.key ?? item?.name),
      value: asText(item?.value),
      confidence: asText(item?.confidence),
    }));
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([key, value]) => ({
      key,
      value: asText(value),
      confidence: '',
    }));
  }
  return [];
}

function normalizePrefillPayloads(raw) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [platform, value] of Object.entries(obj)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      out[platform] = {
        suggestedCategory: '',
        brandPlaceholder: '',
        bulletPoints: [],
        attributes: [],
      };
      continue;
    }
    out[platform] = {
      ...value,
      suggestedCategory: asText(value.suggestedCategory),
      brandPlaceholder: asText(value.brandPlaceholder),
      bulletPoints: asTextArray(value.bulletPoints),
      attributes: normalizeAttributes(value.attributes),
    };
  }
  return out;
}

async function generateProductCopy({ companyId, mode = 'text', productInfo, contextLine, imageDataUrl, language = 'ar' }, prisma = safeGetPrisma()) {
  const textInput = String(productInfo || contextLine || '').trim();
  if (!textInput && !imageDataUrl) {
    const err = new Error('يرجى إدخال وصف أو معلومات المنتج');
    err.statusCode = 400;
    throw err;
  }

  const system = language === 'en'
    ? 'You are an expert Amazon/Noon/Jumia e-commerce SEO copywriter. Return clean JSON with keys: title, bulletPoints (array of 5), description, searchKeywords (array of 8).'
    : 'أنت كاتب محتوى تجارة إلكترونية محترف لمنصات أمازون ونون وجوميا. أرجع JSON فقط بالمفاتيح: title، bulletPoints (مصفوفة من 5 نقاط)، description، searchKeywords (مصفوفة من 8 كلمات مفتاحية) باللغة العربية الواضحة.';

  const user = `Mode: ${mode}\nProduct Info:\n${textInput || 'وصف المنتج من الصورة المرفقة'}`;
  await assertCredits(companyId, 'leo', TOOL_CREDIT_COSTS.leo, prisma);
  const { text: raw, modelUsed } = await runMarketplaceAiCompletion({ companyId, system, user, imageDataUrl, maxTokens: 1500 }, prisma);

  const parsed = parseAiJsonObject(raw);
  const copy = {
    title: asText(parsed.title),
    bulletPoints: asTextArray(parsed.bulletPoints),
    description: asText(parsed.description),
    searchKeywords: asTextArray(parsed.searchKeywords),
  };

  const { wallet } = await deductCredits(companyId, 'leo', TOOL_CREDIT_COSTS.leo, 'توليد وصف منتج بالـ AI', prisma);
  return { copy, wallet, modelUsed };
}

const IMAGE_NO_TEXT_CLAUSE = 'Keep the product exactly unchanged in shape, color, material, proportions, logos and details. Do not add any text, words, letters, labels, watermark, logo or extra objects.';

function buildImagePrompts(action, prompt, style, removalMode) {
  const cleanPrompt = String(prompt || '').trim();
  const notes = cleanPrompt && action !== 'text_to_image' ? ` Merchant request: ${cleanPrompt}.` : '';
  const styleClause = `${style ? ` Style: ${style}.` : ''}${notes}`;
  if (action === 'text_to_image') {
    return [`Professional e-commerce product photograph: ${cleanPrompt}.${styleClause} Clean studio background, soft diffused lighting, product centered and sharp. ${IMAGE_NO_TEXT_CLAUSE}`];
  }
  if (action === 'remove_text') {
    return [`Edit the provided product photo by removing all overlaid text, watermarks, labels and graphics while keeping the product exactly unchanged. Reconstruct the covered background naturally.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`];
  }
  if (action === 'enhance') {
    return [`Enhance the provided product photo to professional e-commerce quality with sharper details, balanced lighting, accurate colors and a clean background.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`];
  }
  if (action === 'remove_bg' && removalMode === 'ai_premium') {
    return [`Remove the background from the provided product photo and place the exact same unchanged product on a pure white background with a soft natural shadow.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`];
  }
  if (action === 'pack5') {
    return [
      `Front view of the exact same product from the provided image, centered on a clean studio background with soft diffused lighting.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`,
      `Side view of the exact same product from the provided image, centered on a clean studio background with soft diffused lighting.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`,
      `45-degree three-quarter view of the exact same product from the provided image, centered on a clean studio background with soft diffused lighting.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`,
      `Close-up detail shot of the exact same product from the provided image, highlighting material and build quality, clean studio background.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`,
      `In-use lifestyle scene with the exact same product from the provided image, natural realistic setting and lighting.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`,
    ];
  }
  return [`Professional e-commerce product photograph using the provided product image as the exact reference. Present the exact same product on a clean studio background with soft diffused lighting and a realistic contact shadow.${styleClause} ${IMAGE_NO_TEXT_CLAUSE}`];
}

async function callImageGenerator({ companyId, prompt, style, imageDataUrl }) {
  const controller = require('../controller/aiImageController');
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  const req = {
    user: { companyId },
    body: {
      prompt,
      style,
      aspectRatio: '1:1',
      productImage: imageDataUrl || undefined,
    },
  };
  await controller.generateImage(req, res);
  const body = res.body || {};
  const images = Array.isArray(body?.data?.images)
    ? body.data.images.filter((item) => typeof item === 'string' && item)
    : [];
  return {
    statusCode: Number(res.statusCode) || 200,
    images,
    model: body?.data?.model || null,
    message: body?.message || null,
  };
}

async function generateImageBriefAndAsset({ companyId, action = 'image_to_image', prompt = '', style = 'Product Photo', removalMode = 'standard', imageDataUrl }, prisma = safeGetPrisma()) {
  const normalizedAction = String(action || 'image_to_image');
  const isFreeBg = normalizedAction === 'remove_bg' && removalMode === 'standard';
  if (isFreeBg) {
    const wallet = await getOrCreateWallet(companyId, prisma);
    return { artDirection: null, images: [], creditsUsed: 0, wallet, modelUsed: null };
  }

  if (normalizedAction !== 'text_to_image' && !imageDataUrl) {
    throw createHttpError(400, 'ارفع صورة المنتج أولاً.');
  }
  if (normalizedAction === 'text_to_image' && !String(prompt || '').trim()) {
    throw createHttpError(400, 'أدخل وصف الصورة أولاً.');
  }

  const costPerImage = TOOL_CREDIT_COSTS.alphaSingle;
  const prompts = buildImagePrompts(normalizedAction, prompt, style, removalMode);
  const maxCost = prompts.length * costPerImage;
  await assertCredits(companyId, 'alpha', maxCost, prisma);

  const invoke = async (promptText) => {
    try {
      const out = await callImageGenerator({
        companyId,
        prompt: promptText,
        style,
        imageDataUrl: normalizedAction === 'text_to_image' ? undefined : imageDataUrl,
      });
      if (!out.images.length) {
        const status = out.statusCode === 429 || out.statusCode === 403 ? out.statusCode : 502;
        throw createHttpError(status, status === 502 ? 'تعذر توليد الصورة. حاول مرة أخرى.' : (out.message || 'تعذر توليد الصورة. حاول مرة أخرى.'));
      }
      return out;
    } catch (err) {
      const rawStatus = Number(err?.statusCode || err?.status || err?.response?.status) || 500;
      const status = rawStatus === 429 || rawStatus === 403 ? rawStatus : 502;
      const message = status === 502 ? 'تعذر توليد الصورة. حاول مرة أخرى.' : (err?.message || 'تعذر توليد الصورة. حاول مرة أخرى.');
      throw createHttpError(status, message);
    }
  };

  const outputs = new Array(prompts.length).fill(null);
  const failures = [];
  let nextIndex = 0;
  const worker = async () => {
    while (true) {
      const idx = nextIndex++;
      if (idx >= prompts.length) return;
      try {
        outputs[idx] = await invoke(prompts[idx]);
      } catch (err) {
        failures.push(err);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, prompts.length) }, () => worker()));

  const images = outputs.filter(Boolean).flatMap((out) => out.images);
  if (images.length === 0) {
    const firstError = failures[0];
    const status = firstError?.statusCode === 429 || firstError?.statusCode === 403 ? firstError.statusCode : 502;
    throw createHttpError(status, status === 502 ? 'تعذر توليد الصورة. حاول مرة أخرى.' : (firstError?.message || 'تعذر توليد الصورة. حاول مرة أخرى.'));
  }

  const modelUsed = outputs.find(Boolean)?.model || null;
  const creditsUsed = images.length * costPerImage;
  const { wallet } = await deductCredits(companyId, 'alpha', creditsUsed, `استوديو الصور (${normalizedAction})`, prisma);
  return { artDirection: null, images, creditsUsed, wallet, modelUsed };
}

async function generateMarketplacePrefill({ companyId, title, description, marketplaces = ['amazon'] }, prisma = safeGetPrisma()) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    const err = new Error('عنوان المنتج مطلوب');
    err.statusCode = 400;
    throw err;
  }

  const targets = Array.isArray(marketplaces) && marketplaces.length > 0 ? marketplaces : ['amazon'];
  const cost = targets.length * TOOL_CREDIT_COSTS.prefill;

  const system = 'أنت خبير إدراج منتجات على أمازون ونون وجوميا وترينديول وشوبيفاي وزد. أرجع JSON يحتوي على كائن لكل منصة مطلوبة بالحقول المقترحة: suggestedCategory، brandPlaceholder، bulletPoints، attributes (مصنف كمصفوفة كائنات { key, value, confidence } حيث confidence تكون High أو Medium أو Low).';
  const user = `Target Marketplaces: ${targets.join(', ')}\nTitle: ${cleanTitle}\nDescription: ${description || ''}`;
  await assertCredits(companyId, 'prefill', cost, prisma);
  const { text: raw } = await runMarketplaceAiCompletion({ companyId, system, user, maxTokens: 1600 }, prisma);

  const payloads = normalizePrefillPayloads(parseAiJsonObject(raw));

  const { wallet } = await deductCredits(companyId, 'prefill', cost, `تعبئة خصائص (${targets.join(', ')})`, prisma);
  return { payloads, creditsUsed: cost, wallet };
}

async function sellerCopilotChat({ companyId, message }, prisma = safeGetPrisma()) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    const err = new Error('الرسالة مطلوبة');
    err.statusCode = 400;
    throw err;
  }

  const system = 'أنت مساعد عمليات البائعين الذكي (Seller Copilot) داخل منصة MaxP للتجارة الإلكترونية في مصر والخليج (أمازون، نون، جوميا، ترينديول). أجب بإيجاز عملي دقيق بالعربية حول التسعير، العمولات، الشحن (FBA / Easy Ship / FBN)، وإعداد الكتالوج.';
  await assertCredits(companyId, 'emma', TOOL_CREDIT_COSTS.emma, prisma);
  const { text: reply } = await runMarketplaceAiCompletion({ companyId, system, user: cleanMsg, maxTokens: 1000 }, prisma);
  const { wallet } = await deductCredits(companyId, 'emma', TOOL_CREDIT_COSTS.emma, 'استشارة مساعد التاجر', prisma);
  return { reply, wallet };
}

async function listStudioDrafts(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  if (prisma?.marketplaceStudioDraft?.findMany) {
    return prisma.marketplaceStudioDraft.findMany({
      where: { companyId: key },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    });
  }
  return memoryDrafts.get(key) || [];
}

async function saveStudioDraft({ companyId, workflow = 'AI_COMPLETE', title, sourceImageUrl, generatedImages, seoContent, marketplacePayloads, status = 'DRAFT' }, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  const cleanTitle = String(title || 'مسودة منتج جديدة').trim();

  if (prisma?.marketplaceStudioDraft?.create) {
    return prisma.marketplaceStudioDraft.create({
      data: {
        companyId: key,
        workflow,
        title: cleanTitle,
        sourceImageUrl: sourceImageUrl || null,
        generatedImagesJson: generatedImages ? JSON.stringify(generatedImages) : null,
        seoContentJson: seoContent ? JSON.stringify(seoContent) : null,
        marketplacePayloadsJson: marketplacePayloads ? JSON.stringify(marketplacePayloads) : null,
        status,
      },
    });
  }

  const draft = {
    id: `draft-${Date.now()}`,
    companyId: key,
    workflow,
    title: cleanTitle,
    sourceImageUrl: sourceImageUrl || null,
    generatedImagesJson: generatedImages ? JSON.stringify(generatedImages) : null,
    seoContentJson: seoContent ? JSON.stringify(seoContent) : null,
    marketplacePayloadsJson: marketplacePayloads ? JSON.stringify(marketplacePayloads) : null,
    status,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const existing = memoryDrafts.get(key) || [];
  existing.unshift(draft);
  memoryDrafts.set(key, existing);
  return draft;
}

const memoryPriceComparisons = new Map();

function buildMarketplaceSearchUrls(country, query) {
  const q = encodeURIComponent(String(query || '').trim());
  const c = String(country || 'EGY').toUpperCase();
  const amazonHost = c === 'KSA' ? 'amazon.sa' : c === 'UAE' ? 'amazon.ae' : 'amazon.eg';
  const noonSlug = c === 'KSA' ? 'saudi-en' : c === 'UAE' ? 'uae-en' : 'egypt-en';
  return {
    amazon: `https://www.${amazonHost}/s?k=${q}`,
    noon: `https://www.noon.com/${noonSlug}/search/?q=${q}`,
    jumia: c === 'EGY' ? `https://www.jumia.com.eg/catalog/?q=${q}` : null,
  };
}

async function compareMarketplacePrices({ companyId, country = 'EGY', platforms = ['amazon', 'noon', 'jumia'], query }, prisma = safeGetPrisma()) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    const err = new Error('أدخل اسم المنتج أو رابط المنتج للمقارنة');
    err.statusCode = 400;
    throw err;
  }

  const selected = Array.isArray(platforms) && platforms.length > 0 ? platforms : ['amazon', 'noon', 'jumia'];
  const normalizedCountry = String(country || 'EGY').toUpperCase();
  const system = 'أنت محلل تسعير تجارة إلكترونية في مصر والخليج. أرجع JSON فقط بالمفاتيح: productTitle، estimatedRange ({ min, max, currency })، recommendedStrategy (string)، platformNotes (array of { platform, positioning, tip }).';
  const user = `Country: ${normalizedCountry}\nPlatforms: ${selected.join(', ')}\nProduct Query: ${cleanQuery}`;
  await assertCredits(companyId, 'bekam', TOOL_CREDIT_COSTS.bekam, prisma);
  const { text: raw, modelUsed } = await runMarketplaceAiCompletion({ companyId, system, user, maxTokens: 1200 }, prisma);

  const rawAnalysis = parseAiJsonObject(raw);
  const fallbackCurrency = normalizedCountry === 'KSA' ? 'SAR' : normalizedCountry === 'UAE' ? 'AED' : 'EGP';
  const analysis = {
    productTitle: asText(rawAnalysis.productTitle, cleanQuery) || cleanQuery,
    estimatedRange: normalizeEstimatedRange(rawAnalysis.estimatedRange, fallbackCurrency),
    recommendedStrategy: asText(rawAnalysis.recommendedStrategy),
    platformNotes: normalizePlatformNotes(rawAnalysis.platformNotes),
  };

  const { wallet } = await deductCredits(companyId, 'bekam', TOOL_CREDIT_COSTS.bekam, `مقارنة أسعار: ${cleanQuery.slice(0, 40)}`, prisma);
  const entry = {
    id: `cmp-${Date.now()}`,
    country: normalizedCountry,
    platforms: selected,
    query: cleanQuery,
    searchUrls: buildMarketplaceSearchUrls(normalizedCountry, cleanQuery),
    analysis,
    createdAt: new Date().toISOString(),
  };

  const key = String(companyId || 'default');
  if (prisma?.marketplaceHubConfig?.create) {
    await prisma.marketplaceHubConfig.create({
      data: {
        companyId: key,
        category: 'PRICE_COMPARE',
        itemKey: entry.id,
        payloadJson: JSON.stringify(entry),
      },
    });
    if (prisma.marketplaceHubConfig.findMany && prisma.marketplaceHubConfig.deleteMany) {
      try {
        const fetched = await prisma.marketplaceHubConfig.findMany({
          where: { companyId: key, category: 'PRICE_COMPARE' },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true },
        });
        const ordered = (Array.isArray(fetched) ? fetched : [])
          .filter((row) => row && row.id)
          .slice()
          .sort((a, b) => {
            if (a.id === entry.id) return -1;
            if (b.id === entry.id) return 1;
            return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
          });
        const keptIds = ordered.slice(0, 20).map((row) => row.id);
        if (keptIds.length > 0) {
          await prisma.marketplaceHubConfig.deleteMany({
            where: { companyId: key, category: 'PRICE_COMPARE', id: { notIn: keptIds } },
          });
        }
      } catch {
        // history pruning is best-effort
      }
    }
  } else {
    const hist = memoryPriceComparisons.get(key) || [];
    hist.unshift(entry);
    memoryPriceComparisons.set(key, hist.slice(0, 20));
  }

  return { entry, wallet, modelUsed };
}

async function getPriceCompareHistory(companyId, prisma = safeGetPrisma()) {
  const key = String(companyId || 'default');
  if (prisma?.marketplaceHubConfig?.findMany) {
    const fetched = await prisma.marketplaceHubConfig.findMany({
      where: { companyId: key, category: 'PRICE_COMPARE' },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const rows = (Array.isArray(fetched) ? fetched : [])
      .slice()
      .sort((a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime())
      .slice(0, 20);
    if (prisma.marketplaceHubConfig.deleteMany && rows.length > 0) {
      try {
        const keptIds = rows.map((row) => row?.id).filter(Boolean);
        if (keptIds.length > 0) {
          await prisma.marketplaceHubConfig.deleteMany({
            where: { companyId: key, category: 'PRICE_COMPARE', id: { notIn: keptIds } },
          });
        }
      } catch {
        // history pruning is best-effort
      }
    }
    return rows
      .map((row) => {
        try {
          const parsed = JSON.parse(row?.payloadJson);
          return parsed && typeof parsed === 'object' ? parsed : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }
  return memoryPriceComparisons.get(String(companyId || 'default')) || [];
}

function evaluateListingRules(input = {}) {
  const titleAr = String(input.titleAr || '').trim();
  const titleEn = String(input.titleEn || '').trim();
  const descAr = String(input.descriptionAr || '').trim();
  const descEn = String(input.descriptionEn || '').trim();
  const brand = String(input.brand || '').trim();
  const bullets = Array.isArray(input.bulletPoints) ? input.bulletPoints.filter((b) => String(b || '').trim()) : [];
  const imageCount = Math.max(0, Number(input.imageCount || 0));
  const altPct = Math.min(100, Math.max(0, Number(input.imageAltCoveragePct || 0)));

  let attrsValid = false;
  let attrCount = 0;
  if (input.attributesJson && typeof input.attributesJson === 'string' && input.attributesJson.trim()) {
    try {
      const parsed = JSON.parse(input.attributesJson);
      if (parsed && typeof parsed === 'object') {
        attrsValid = true;
        attrCount = Array.isArray(parsed) ? parsed.length : Object.keys(parsed).length;
      }
    } catch {
      attrsValid = false;
    }
  } else if (input.attributesJson && typeof input.attributesJson === 'object') {
    attrsValid = true;
    attrCount = Object.keys(input.attributesJson).length;
  }

  const checks = [
    {
      id: 'title_length',
      label: 'طول العنوان الرئيسي والكلمات المفتاحية (40-180 حرف)',
      passed: Math.max(titleAr.length, titleEn.length) >= 30 && Math.max(titleAr.length, titleEn.length) <= 200,
      points: 20,
      severity: 'high',
      hint: 'يفضل أن يتضمن العنوان الماركة + الموديل + أبرز ميزة بطول 40-180 حرفاً.',
    },
    {
      id: 'bilingual_coverage',
      label: 'تغطية المحتوى ثنائي اللغة (العربية والإنجليزية)',
      passed: titleAr.length >= 10 && titleEn.length >= 10,
      points: 15,
      severity: 'medium',
      hint: 'منصات أمازون ونون في الخليج ومصر ترفع ظهور المنتج عند اكتمال النص العربي والإنجليزي.',
    },
    {
      id: 'description_depth',
      label: 'عمق الوصف التفصيلي (120+ حرفاً)',
      passed: Math.max(descAr.length, descEn.length) >= 120,
      points: 20,
      severity: 'high',
      hint: 'الوصف التفصيلي يزيد التحويل ويغطي أسئلة المشتري حول المقاس والخامة والضمان.',
    },
    {
      id: 'bullet_points',
      label: 'نقاط المميزات البيعية (3 نقاط على الأقل)',
      passed: bullets.length >= 3,
      points: 15,
      severity: 'medium',
      hint: 'أضف 3 إلى 5 نقاط تبرز الفوائد المباشرة بدلاً من السرد الطويل.',
    },
    {
      id: 'visual_alt',
      label: 'الصور والنص البديل SEO (3+ صور وتغطية Alt >= 80%)',
      passed: imageCount >= 3 && altPct >= 80,
      points: 15,
      severity: 'high',
      hint: 'استخدم 3+ صور عالية الدقة مع وصف بديل واضح لمحركات البحث.',
    },
    {
      id: 'attributes_brand',
      label: 'بيانات العلامة التجارية وخصائص الفئة JSON (2+ خصائص)',
      passed: brand.length >= 2 && attrsValid && attrCount >= 2,
      points: 15,
      severity: 'medium',
      hint: 'تأكد من تعبئة الماركة وكائن الخصائص بصيغة JSON صالحة (مثل color وmaterial).',
    },
  ];

  const score = checks.reduce((acc, c) => acc + (c.passed ? c.points : 0), 0);
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
  return { score, grade, checks };
}

async function assessAndFixListingHealth(input = {}, prisma = safeGetPrisma()) {
  const audit = evaluateListingRules(input);
  if (!input.fixWithAi) {
    return { audit, fixedListing: null, creditsUsed: 0, wallet: null, modelUsed: null };
  }

  const companyId = String(input.companyId || 'default');
  const failing = audit.checks.filter((c) => !c.passed).map((c) => c.label);
  const system = 'أنت خبير تحسين صفحات المنتجات في OmniSeller لمنصات أمازون ونون وشوبيفاي. أرجع JSON فقط بالمفاتيح: titleAr, titleEn, descriptionAr, descriptionEn, bulletPoints (array of 5), attributes (object key-value), seoKeywords (array of 6).';
  const user = `Fix failing checks: ${failing.join('; ') || 'Polish overall SEO'}\nCurrent Input:\n${JSON.stringify({
    titleAr: input.titleAr || '',
    titleEn: input.titleEn || '',
    descriptionAr: input.descriptionAr || '',
    descriptionEn: input.descriptionEn || '',
    brand: input.brand || '',
    category: input.category || '',
  })}`;

  await assertCredits(companyId, 'healthFix', TOOL_CREDIT_COSTS.healthFix, prisma);
  const { text: raw, modelUsed } = await runMarketplaceAiCompletion({ companyId, system, user, maxTokens: 1500 }, prisma);
  const parsed = parseAiJsonObject(raw);
  const rawAttributes = parsed.attributes;
  let attributes = {};
  if (Array.isArray(rawAttributes)) {
    attributes = normalizeAttributes(rawAttributes);
  } else if (rawAttributes && typeof rawAttributes === 'object') {
    attributes = Object.fromEntries(Object.entries(rawAttributes).map(([key, value]) => [key, asText(value)]));
  }
  const fixedListing = {
    titleAr: asText(parsed.titleAr),
    titleEn: asText(parsed.titleEn),
    descriptionAr: asText(parsed.descriptionAr),
    descriptionEn: asText(parsed.descriptionEn),
    bulletPoints: asTextArray(parsed.bulletPoints),
    attributes,
    seoKeywords: asTextArray(parsed.seoKeywords),
  };

  const { wallet } = await deductCredits(companyId, 'healthFix', TOOL_CREDIT_COSTS.healthFix, 'إصلاح صحة الإدراج بالـ AI', prisma);
  return { audit, fixedListing, creditsUsed: TOOL_CREDIT_COSTS.healthFix, wallet, modelUsed };
}

module.exports = {
  TOOL_CREDIT_COSTS,
  getWalletSummary,
  calculateCustomPlan,
  assertCredits,
  deductCredits,
  generateProductCopy,
  generateImageBriefAndAsset,
  generateMarketplacePrefill,
  sellerCopilotChat,
  listStudioDrafts,
  saveStudioDraft,
  compareMarketplacePrices,
  getPriceCompareHistory,
  buildMarketplaceSearchUrls,
  buildAiCandidateList,
  runMarketplaceAiCompletion,
  evaluateListingRules,
  assessAndFixListingHealth,
};
