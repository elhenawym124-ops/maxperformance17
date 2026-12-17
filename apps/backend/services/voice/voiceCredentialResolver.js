/**
 * Voice Credential Resolver
 * Resolves AI audio credentials (STT and TTS) strictly from PostgreSQL (public.ai_keys).
 * Strictly complies with platform law: never read, store, or hardcode AI keys in .env.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');

function buildProviderNames(providerUpper) {
  if (providerUpper === 'GOOGLE') {
    return ['GOOGLE', 'GEMINI'];
  }
  return [providerUpper];
}

function isCompatibleVoiceKey(providerUpper, row) {
  const apiKey = typeof row?.apiKey === 'string' ? row.apiKey.trim() : '';
  if (!apiKey) return false;

  const rowProvider = String(row?.provider || '').trim().toUpperCase();
  const allowedProviders = buildProviderNames(providerUpper);
  if (rowProvider && rowProvider !== 'CUSTOM' && rowProvider !== 'OTHER' && !allowedProviders.includes(rowProvider)) {
    return false;
  }

  // Prevent OpenRouter (sk-or-...) or OpenCode (oc_sk_...) tokens named e.g. "openai/..." from hitting OpenAI/Groq/Google endpoints.
  if (providerUpper === 'OPENAI' || providerUpper === 'GROQ' || providerUpper === 'GOOGLE') {
    if (/^(sk-or-|oc_sk_)/i.test(apiKey)) {
      return false;
    }
  }

  if (providerUpper === 'OPENAI' && row?.baseUrl) {
    const base = String(row.baseUrl).trim().toLowerCase();
    if (base && !base.includes('api.openai.com')) {
      return false;
    }
  }

  return true;
}

function buildProviderWhereClause(providerUpper, startParamIndex) {
  const names = buildProviderNames(providerUpper);
  const parts = [];
  const params = [];
  let idx = startParamIndex;

  for (const name of names) {
    parts.push(`UPPER(provider::text) = $${idx}`);
    params.push(name);
    idx++;
  }

  // Only inspect key name for untyped/custom providers so e.g. OPENROUTER "openai/gpt-image-2" never leaks into OPENAI STT.
  for (const name of names) {
    parts.push(`(UPPER(COALESCE(provider::text, '')) IN ('', 'CUSTOM', 'OTHER') AND name ILIKE $${idx})`);
    params.push(`%${name}%`);
    idx++;
  }

  return {
    clause: parts.join(' OR '),
    params,
  };
}

function appendUniqueKey(results, seenApiKeys, candidate) {
  const apiKey = typeof candidate?.apiKey === 'string' ? candidate.apiKey.trim() : '';
  if (!apiKey || seenApiKeys.has(apiKey)) return;
  seenApiKeys.add(apiKey);
  results.push({
    apiKey,
    keyId: candidate.keyId,
    provider: candidate.provider,
    source: candidate.source,
    ...(candidate.baseUrl ? { baseUrl: String(candidate.baseUrl).trim() } : {}),
  });
}

/**
 * Resolves all active API keys for a voice provider in priority order.
 * Priority:
 * 1. Company-specific keys in public.ai_keys
 * 2. Central platform keys in public.ai_keys (keyType = 'CENTRAL')
 * 3. Company settings fallback (voiceSettings / voiceIntegration in company.settings)
 *
 * @param {string} companyId - Tenant company ID
 * @param {string} provider - Provider name: 'GROQ', 'OPENAI', 'GOOGLE', 'OPENROUTER', 'ELEVENLABS'
 * @returns {Promise<Array<{ apiKey: string, keyId: string, provider: string, source: string, baseUrl?: string }>>}
 */
async function resolveVoiceKeys(companyId, provider) {
  const prisma = getSharedPrismaClient();
  if (!prisma) return [];

  const providerUpper = String(provider || '').trim().toUpperCase();
  if (!providerUpper) return [];

  const results = [];
  const seenApiKeys = new Set();

  try {
    // 1. Check company-specific active keys in public.ai_keys
    if (companyId && companyId !== 'default') {
      const companyFilter = buildProviderWhereClause(providerUpper, 2);
      const companyRows = await prisma.$queryRawUnsafe(
        `SELECT id, "apiKey", name, provider, "keyType", "baseUrl"
         FROM public.ai_keys
         WHERE "companyId" = $1
           AND "isActive" = true
           AND (${companyFilter.clause})
         ORDER BY priority ASC`,
        companyId,
        ...companyFilter.params
      );

      for (const row of companyRows || []) {
        if (!isCompatibleVoiceKey(providerUpper, row)) continue;
        appendUniqueKey(results, seenApiKeys, {
          apiKey: row.apiKey,
          keyId: row.id,
          provider: row.provider || providerUpper,
          source: 'COMPANY_AI_KEY',
          baseUrl: row.baseUrl,
        });
      }
    }

    // 2. Check central platform active keys in public.ai_keys
    const centralFilter = buildProviderWhereClause(providerUpper, 1);
    const centralRows = await prisma.$queryRawUnsafe(
      `SELECT id, "apiKey", name, provider, "keyType", "baseUrl"
       FROM public.ai_keys
       WHERE ("keyType" = 'CENTRAL' OR "companyId" IS NULL)
         AND "isActive" = true
         AND (${centralFilter.clause})
       ORDER BY priority ASC`,
      ...centralFilter.params
    );

    for (const row of centralRows || []) {
      if (!isCompatibleVoiceKey(providerUpper, row)) continue;
      appendUniqueKey(results, seenApiKeys, {
        apiKey: row.apiKey,
        keyId: row.id,
        provider: row.provider || providerUpper,
        source: 'CENTRAL_AI_KEY',
        baseUrl: row.baseUrl,
      });
    }
  } catch (dbError) {
    console.warn(`⚠️ [VOICE-KEYS] Failed to query public.ai_keys for ${providerUpper}:`, dbError.message);
  }

  // 3. Fallback to company settings if configured
  if (companyId && prisma.company?.findUnique) {
    try {
      const company = await prisma.company.findUnique({
        where: { id: companyId },
        select: { settings: true },
      });
      if (company?.settings) {
        const parsed = typeof company.settings === 'string' ? JSON.parse(company.settings) : company.settings;
        const voiceConfig = parsed.voiceSettings || parsed.voiceIntegration || {};
        const settingsKeyMap = {
          ELEVENLABS: voiceConfig.elevenlabsApiKey,
          OPENAI: voiceConfig.openaiApiKey,
          GROQ: voiceConfig.groqApiKey,
          GOOGLE: voiceConfig.googleApiKey || voiceConfig.geminiApiKey,
          OPENROUTER: voiceConfig.openrouterApiKey,
        };
        const settingsApiKey = settingsKeyMap[providerUpper];
        if (settingsApiKey) {
          appendUniqueKey(results, seenApiKeys, {
            apiKey: settingsApiKey,
            keyId: 'company_settings',
            provider: providerUpper,
            source: 'COMPANY_SETTINGS',
          });
        }
      }
    } catch (settErr) {
      console.warn(`⚠️ [VOICE-KEYS] Error reading company settings for ${providerUpper}:`, settErr.message);
    }
  }

  return results;
}

/**
 * Resolves the highest-priority active API key for a voice provider.
 *
 * @param {string} companyId - Tenant company ID
 * @param {string} provider - Provider name: 'GROQ', 'OPENAI', 'GOOGLE', 'OPENROUTER', 'ELEVENLABS'
 * @returns {Promise<{ apiKey: string, keyId: string, provider: string, source: string, baseUrl?: string } | null>}
 */
async function resolveVoiceKey(companyId, provider) {
  const keys = await resolveVoiceKeys(companyId, provider);
  return keys[0] || null;
}

module.exports = {
  resolveVoiceKey,
  resolveVoiceKeys,
};
