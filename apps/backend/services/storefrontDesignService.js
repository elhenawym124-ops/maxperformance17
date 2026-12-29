'use strict';

/**
 * Backend service for the storefront design agent.
 * Every change lands in a company DRAFT and goes live only through publishDraft.
 */

const fs = require('fs/promises');
const path = require('path');
const { getSharedPrismaClientAsync, executeWithRetry } = require('./sharedDatabase');
const {
  storefrontThemeCatalogService,
  resolveThemePresetsDirectory,
  normalizeThemeDesignTokens,
  DEFAULT_STOREFRONT_THEME_ID,
} = require('./storefrontThemeCatalogService');
const revisionService = require('./storefrontSettingsRevisionService');
const {
  EDITABLE_PAGES,
  isRecord,
  deepClone,
  colorToHex,
  checkContrast,
  buildEffectiveColorsHex,
  getEffectiveTypography,
  getEffectiveShape,
  applyColors,
  applyTypography,
  applyShape,
  applySectionOps,
  listDesignPage,
  buildSyntheticTheme,
  validatePayloadAgainstBase,
  getSectionEntry,
  sectionCatalog,
} = require('./storefrontDesignRules');

const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');

/** `agent`: made by the agent alone. `agent-on-merchant`: the merchant's own draft, continued by the agent. */
const AGENT_DRAFT_SOURCES = ['agent', 'agent-on-merchant'];

const fail = (status, code, message, extra = {}) => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
};

const parseJsonRecord = (value) => {
  if (isRecord(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const resolveEffectiveThemeId = (tokens) =>
  normalizeText(tokens?.themeId) || DEFAULT_STOREFRONT_THEME_ID;

const readCompanyDesignState = async (companyId) => {
  const prisma = await getSharedPrismaClientAsync();
  const [company, settings] = await Promise.all([
    executeWithRetry(() =>
      prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, name: true, currency: true, settings: true },
      })
    ),
    executeWithRetry(() =>
      prisma.storefrontSettings.findUnique({
        where: { companyId },
        select: { designTokens: true },
      })
    ),
  ]);
  if (!company) {
    throw fail(404, 'COMPANY_NOT_FOUND', 'الشركة الحالية غير موجودة.');
  }
  const parsedSettings = parseJsonRecord(company.settings);
  const rawDraft =
    isRecord(parsedSettings.themeDraft) && normalizeText(parsedSettings.themeDraft.themeId)
      ? parsedSettings.themeDraft
      : null;
  const liveTokens = parseJsonRecord(settings?.designTokens);
  return { company, rawDraft, liveTokens };
};

/** `releaseId` is the version the store is pinned to; without it the newest published one is read. */
const resolveThemeDefinition = async (themeId, releaseId = '') => {
  const manifests = await storefrontThemeCatalogService.loadCatalogManifests();
  const manifest = (Array.isArray(manifests) ? manifests : []).find(
    (item) => item && item.id === themeId
  );
  if (!manifest) return null;
  if (manifest.releaseId) {
    try {
      const prisma = await getSharedPrismaClientAsync();
      for (const id of new Set([normalizeText(releaseId), manifest.releaseId].filter(Boolean))) {
        const release = await executeWithRetry(() =>
          prisma.themeRelease.findFirst({ where: { id, slug: themeId, status: 'PUBLISHED' } })
        );
        if (release && isRecord(release.themeJson)) {
          return { theme: release.themeJson, manifest, releaseId: id };
        }
      }
      return null;
    } catch {
      return null;
    }
  }
  try {
    const { directory } = await resolveThemePresetsDirectory();
    const sourceFile = manifest.sourceFile || `${themeId}.json`;
    const raw = await fs.readFile(path.join(directory, sourceFile), 'utf8');
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    return { theme: parsed, manifest, releaseId: '' };
  } catch {
    return null;
  }
};

const normalizeArabic = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

const getCatalogItem = async (companyId, currentThemeId, themeId) => {
  const catalog = await storefrontThemeCatalogService.getCompanyCatalog({
    companyId,
    currentThemeId,
    includeUnavailable: true,
  });
  return (
    (Array.isArray(catalog) ? catalog : []).find((item) => item && item.themeId === themeId) ||
    null
  );
};

const getDesignState = async ({ companyId, view = '', page = '' }) => {
  const requestedPage = normalizeText(page);
  if (requestedPage && !EDITABLE_PAGES.includes(requestedPage)) {
    throw fail(422, 'DESIGN_INVALID', 'الصفحة المطلوبة غير صالحة.', {
      errors: [`الصفحة "${requestedPage}" غير مدعومة. الصفحات المتاحة: ${EDITABLE_PAGES.join('، ')}.`],
    });
  }
  const { rawDraft, liveTokens } = await readCompanyDesignState(companyId);
  const useDraft = normalizeText(view) === 'draft' && Boolean(rawDraft);
  const tokens = useDraft
    ? isRecord(rawDraft.customTokens)
      ? rawDraft.customTokens
      : {}
    : liveTokens;
  const themeId = useDraft ? normalizeText(rawDraft.themeId) : resolveEffectiveThemeId(tokens);
  const definition = (await resolveThemeDefinition(themeId, tokens.themeReleaseId)) || {
    theme: { tokens: {}, pages: {} },
    manifest: null,
    releaseId: '',
  };
  const theme = definition.theme;
  const pages = {};
  for (const key of requestedPage ? [requestedPage] : EDITABLE_PAGES) {
    pages[key] = listDesignPage(tokens, theme, key, { detailed: Boolean(requestedPage) });
  }
  let revisions = [];
  try {
    revisions = await revisionService.getRevisions({ companyId, limit: 5 });
  } catch {
    revisions = [];
  }
  const effectiveShape = getEffectiveShape(tokens, theme);
  const draft = rawDraft
    ? {
        themeId: normalizeText(rawDraft.themeId),
        updatedAt: rawDraft.updatedAt || null,
        source: AGENT_DRAFT_SOURCES.includes(rawDraft.source) ? rawDraft.source : 'merchant',
      }
    : null;
  return {
    themeId,
    themeName: definition.manifest?.name || theme?.name || themeId,
    colors: buildEffectiveColorsHex(tokens, theme),
    typography: getEffectiveTypography(tokens, theme),
    shape: {
      borderRadius: effectiveShape.borderRadius || '',
      buttonRadius: effectiveShape.buttonRadius || '',
    },
    pages,
    draft,
    previewPath: `/?previewTheme=${encodeURIComponent(themeId)}&previewSource=settings${useDraft ? '&draft=1' : ''}`,
    editorPath: `/settings/storefront/editor?theme=${encodeURIComponent(themeId)}${useDraft ? '&draft=1' : ''}`,
    revisions: Array.isArray(revisions) ? revisions.slice(0, 5) : [],
  };
};

const searchThemes = async ({ companyId, query = '', free = false, limit = 8, currentThemeId = '' }) => {
  let resolvedCurrentThemeId = normalizeText(currentThemeId);
  if (!resolvedCurrentThemeId && companyId) {
    try {
      const prisma = await getSharedPrismaClientAsync();
      const settings = await executeWithRetry(() =>
        prisma.storefrontSettings.findUnique({
          where: { companyId },
          select: { designTokens: true },
        })
      );
      resolvedCurrentThemeId = resolveEffectiveThemeId(parseJsonRecord(settings?.designTokens));
    } catch {
      resolvedCurrentThemeId = DEFAULT_STOREFRONT_THEME_ID;
    }
  }
  const catalog = await storefrontThemeCatalogService.getCompanyCatalog({
    companyId,
    currentThemeId: resolvedCurrentThemeId,
    includeUnavailable: false,
  });
  const parsedLimit = parseInt(limit, 10);
  const maxItems = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 15) : 8;
  const words = normalizeArabic(query).split(' ').filter(Boolean);
  const wantsFree = free === true || free === 'true' || free === '1';
  const compact = (Array.isArray(catalog) ? catalog : [])
    .filter((item) => item && item.isActive !== false && (item.isPublic !== false || item.isCurrentTheme))
    .map((item, index) => {
      const price = Number(item.monthlyPrice || 0);
      const colors = (Array.isArray(item.preview?.colors) ? item.preview.colors : [])
        .map((color) => colorToHex(color))
        .filter(Boolean);
      const searchText = normalizeArabic(
        [item.name, item.description, item.themeId, ...(Array.isArray(item.highlights) ? item.highlights : [])].join(' ')
      );
      return {
        index,
        matched: words.filter((word) => searchText.includes(word)).length,
        isFree: price <= 0,
        item: {
          themeId: item.themeId,
          name: item.name,
          description: item.description,
          colors,
          price,
          currency: item.currency || 'EGP',
          isCurrent: Boolean(item.isCurrentTheme || item.themeId === resolvedCurrentThemeId),
          isOwned: Boolean(item.isOwned),
          requiresPurchase: Boolean(item.requiresPurchase),
          previewPath: `/?previewTheme=${encodeURIComponent(item.themeId)}&previewSource=marketplace`,
          thumbnailUrl: sanitizeThemeAssetUrl(item.preview?.thumbnailUrl || item.preview?.image || item.thumbnailUrl || '') || null,
        },
      };
    })
    .filter((entry) => (!wantsFree || entry.isFree) && (words.length === 0 || entry.matched > 0))
    .sort((a, b) => b.matched - a.matched || a.index - b.index)
    .slice(0, maxItems)
    .map((entry) => entry.item);
  return compact;
};

const listSections = ({ page = '', type = '' } = {}) => {
  const requestedType = normalizeText(type);
  if (requestedType) {
    const entry = getSectionEntry(requestedType);
    if (!entry) {
      throw fail(404, 'SECTION_NOT_FOUND', `القسم "${requestedType}" غير موجود في قائمة الأقسام المتاحة.`);
    }
    return { type: requestedType, ...entry };
  }
  const requestedPage = normalizeText(page);
  if (requestedPage && !EDITABLE_PAGES.includes(requestedPage)) {
    throw fail(422, 'DESIGN_INVALID', 'الصفحة المطلوبة غير صالحة.', {
      errors: [`الصفحة "${requestedPage}" غير مدعومة. الصفحات المتاحة: ${EDITABLE_PAGES.join('، ')}.`],
    });
  }
  return Object.entries(sectionCatalog)
    .filter(([, entry]) => {
      if (!requestedPage) return true;
      return !Array.isArray(entry.pages) || entry.pages.length === 0 || entry.pages.includes(requestedPage);
    })
    .map(([sectionType, entry]) => ({
      type: sectionType,
      label: entry.label,
      note: entry.note || '',
      variantCount: Array.isArray(entry.variants) ? entry.variants.length : 0,
    }));
};

const buildChanges = (baseTokens, nextTokens, theme, { liveThemeId, targetThemeId, touchedColors }) => {
  const changes = [];
  if (targetThemeId !== liveThemeId) {
    changes.push({ label: 'themeId', before: liveThemeId, after: targetThemeId });
  }
  const beforeColors = buildEffectiveColorsHex(baseTokens, theme);
  const afterColors = buildEffectiveColorsHex(nextTokens, theme);
  for (const key of touchedColors) {
    if (beforeColors[key] !== afterColors[key]) {
      changes.push({ label: `colors.${key}`, before: beforeColors[key] || null, after: afterColors[key] || null });
    }
  }
  const beforeTypo = getEffectiveTypography(baseTokens, theme);
  const afterTypo = getEffectiveTypography(nextTokens, theme);
  for (const key of ['headingFont', 'bodyFont', 'baseFontSize']) {
    if (beforeTypo[key] !== afterTypo[key]) {
      changes.push({ label: `typography.${key}`, before: beforeTypo[key], after: afterTypo[key] });
    }
  }
  const beforeShape = getEffectiveShape(baseTokens, theme);
  const afterShape = getEffectiveShape(nextTokens, theme);
  for (const key of ['borderRadius', 'buttonRadius']) {
    if ((beforeShape[key] || '') !== (afterShape[key] || '')) {
      changes.push({ label: `shape.${key}`, before: beforeShape[key] || null, after: afterShape[key] || null });
    }
  }
  return changes;
};

const updateDraft = async ({ companyId, body = {} }) => {
  const { company, rawDraft, liveTokens } = await readCompanyDesignState(companyId);
  const liveThemeId = resolveEffectiveThemeId(liveTokens);
  const onExistingDraft =
    body.onExistingDraft === undefined || body.onExistingDraft === null
      ? null
      : String(body.onExistingDraft).trim();
  if (onExistingDraft && !['continue', 'replace'].includes(onExistingDraft)) {
    throw fail(422, 'DESIGN_INVALID', 'قيمة onExistingDraft غير صالحة.', {
      errors: ['قيمة onExistingDraft يجب أن تكون continue أو replace.'],
    });
  }
  const requestedThemeId = normalizeText(body.themeId);
  const isAgentDraft = Boolean(rawDraft) && AGENT_DRAFT_SOURCES.includes(rawDraft.source);
  const holdsMerchantWork = Boolean(rawDraft) && rawDraft.source !== 'agent';
  const keepDraft =
    Boolean(rawDraft) && onExistingDraft !== 'replace' && (isAgentDraft || onExistingDraft === 'continue');
  const leavesDraftTheme =
    Boolean(requestedThemeId) && requestedThemeId !== normalizeText(rawDraft?.themeId);
  if (holdsMerchantWork && onExistingDraft !== 'replace' && (!keepDraft || leavesDraftTheme)) {
    throw fail(
      409,
      'DRAFT_EXISTS',
      keepDraft
        ? 'مسودة التاجر على قالب آخر، وتغيير القالب يمسح شغله. اطلب موافقته على الاستبدال أولًا.'
        : 'توجد مسودة تخص التاجر في المحرر. اختر المتابعة عليها أو استبدالها.',
      { themeId: normalizeText(rawDraft.themeId), updatedAt: rawDraft.updatedAt || null }
    );
  }
  let targetThemeId = requestedThemeId;
  if (!targetThemeId) {
    if (keepDraft) {
      targetThemeId = normalizeText(rawDraft.themeId);
    } else {
      targetThemeId = liveThemeId;
    }
  }
  if (!targetThemeId) targetThemeId = DEFAULT_STOREFRONT_THEME_ID;

  const definition = await resolveThemeDefinition(
    targetThemeId,
    targetThemeId === liveThemeId ? liveTokens.themeReleaseId : ''
  );
  if (!definition) {
    throw fail(422, 'DESIGN_INVALID', 'بعض إعدادات التصميم غير صالحة. لم يتم حفظ أي تغيير.', {
      errors: ['القالب المطلوب غير موجود.'],
    });
  }
  const catalogItem = await getCatalogItem(companyId, liveThemeId, targetThemeId);
  if (catalogItem && (catalogItem.isActive === false || catalogItem.isPublic === false)) {
    throw fail(422, 'DESIGN_INVALID', 'بعض إعدادات التصميم غير صالحة. لم يتم حفظ أي تغيير.', {
      errors: ['هذا القالب غير متاح حاليًا.'],
    });
  }
  const requiresPurchase = Boolean(catalogItem?.requiresPurchase);
  const price = Number(catalogItem?.monthlyPrice || 0);

  const sameThemeAsLive = targetThemeId === liveThemeId;
  const canContinueDraft = keepDraft && normalizeText(rawDraft.themeId) === targetThemeId;
  let baseTokens;
  if (canContinueDraft) {
    baseTokens = deepClone(isRecord(rawDraft.customTokens) ? rawDraft.customTokens : liveTokens);
  } else if (sameThemeAsLive) {
    baseTokens = deepClone(liveTokens);
  } else {
    baseTokens = deepClone(
      normalizeThemeDesignTokens(liveTokens, {
        themeId: targetThemeId,
        company,
        manifest: definition.theme,
        resetPages: true,
      })
    );
  }
  baseTokens.themeId = targetThemeId;
  // The live store finds a database theme by its release; without it the default theme shows.
  if (definition.releaseId) baseTokens.themeReleaseId = definition.releaseId;

  let workingTokens = deepClone(baseTokens);
  const errors = [];
  const warnings = [];
  const sectionChanges = [];
  let touchedColors = [];

  if (body.colors !== undefined) {
    const result = applyColors(workingTokens, body.colors);
    workingTokens = result.tokens;
    errors.push(...result.errors);
    touchedColors = result.touchedKeys;
  }
  if (body.typography !== undefined) {
    const result = applyTypography(workingTokens, body.typography);
    workingTokens = result.tokens;
    errors.push(...result.errors);
  }
  if (body.shape !== undefined) {
    const result = applyShape(workingTokens, body.shape);
    workingTokens = result.tokens;
    errors.push(...result.errors);
  }
  if (body.sectionOps !== undefined) {
    const result = applySectionOps(workingTokens, definition.theme, body.sectionOps);
    workingTokens = result.tokens;
    errors.push(...result.errors);
    sectionChanges.push(...result.changes);
  }

  const nextEffectiveColors = buildEffectiveColorsHex(workingTokens, definition.theme);
  const contrast = checkContrast(nextEffectiveColors, touchedColors);
  errors.push(...contrast.errors);
  warnings.push(...contrast.warnings);

  const baseSynthetic = buildSyntheticTheme({
    themeId: targetThemeId,
    theme: definition.theme,
    tokens: baseTokens,
  });
  const nextSynthetic = buildSyntheticTheme({
    themeId: targetThemeId,
    theme: definition.theme,
    tokens: workingTokens,
  });
  errors.push(...validatePayloadAgainstBase(baseSynthetic, nextSynthetic));

  const uniqueErrors = Array.from(new Set(errors.filter(Boolean)));
  if (uniqueErrors.length > 0) {
    throw fail(422, 'DESIGN_INVALID', 'بعض إعدادات التصميم غير صالحة. لم يتم حفظ أي تغيير.', {
      errors: uniqueErrors,
    });
  }

  const changes = [
    ...buildChanges(baseTokens, workingTokens, definition.theme, {
      liveThemeId,
      targetThemeId,
      touchedColors,
    }),
    ...sectionChanges,
  ];
  const editorPath = `/settings/storefront/editor?draft=1&theme=${encodeURIComponent(targetThemeId)}`;
  const previewPath = `/?previewTheme=${encodeURIComponent(targetThemeId)}&previewSource=settings&draft=1`;
  const dryRun = body.dryRun === true || body.dryRun === 'true';
  if (dryRun) {
    return {
      draft: {
        themeId: targetThemeId,
        updatedAt:
          rawDraft && normalizeText(rawDraft.themeId) === targetThemeId
            ? rawDraft.updatedAt || null
            : null,
      },
      changes,
      warnings,
      editorPath,
      previewPath,
      requiresPurchase,
      price,
    };
  }

  const saved = await storefrontThemeCatalogService.saveThemeDraftForCompany(targetThemeId, {
    companyId,
    releaseId: definition.releaseId || '',
    customTokens: workingTokens,
    source: canContinueDraft && holdsMerchantWork ? 'agent-on-merchant' : 'agent',
    // A continued draft still starts from the store it was first built on, so the
    // merchant's later live edits keep blocking its publish.
    baseHash:
      (canContinueDraft && normalizeText(rawDraft.baseHash)) || revisionService.hashSnapshot(liveTokens),
  });
  return {
    draft: {
      themeId: targetThemeId,
      updatedAt: saved?.draft?.updatedAt || null,
    },
    changes,
    warnings,
    editorPath,
    previewPath,
    requiresPurchase,
    price,
  };
};

const deleteDraft = async ({ companyId }) => {
  const { rawDraft } = await readCompanyDesignState(companyId);
  if (!rawDraft) return { cleared: true };
  if (rawDraft.source !== 'agent') {
    throw fail(409, 'DRAFT_NOT_AGENT', 'المسودة فيها شغل التاجر ولا يمكن للوكيل حذفها. التاجر يقدر يتجاهلها من المحرر.');
  }
  await storefrontThemeCatalogService.discardThemeDraftForCompany(companyId);
  return { cleared: true };
};

const invalidateCaches = async (companyId) => {
  try {
    const redisCacheService = require('./redisCacheService');
    await Promise.allSettled([
      redisCacheService.del(`storefront_settings:${companyId}`),
      redisCacheService.del(`public_storefront_settings_v1:${companyId}`),
    ]);
    const { invalidateCompanyStorefrontHtmlCache } = require('../controller/storefrontHtmlController');
    if (typeof invalidateCompanyStorefrontHtmlCache === 'function') {
      invalidateCompanyStorefrontHtmlCache(companyId);
    }
  } catch (error) {
    console.error('⚠️ [STORE-DESIGN] cache invalidation failed:', error.message);
  }
};

const publishDraft = async ({ companyId, userId = null, draftUpdatedAt = '' }) => {
  const { rawDraft, liveTokens } = await readCompanyDesignState(companyId);
  if (!rawDraft) {
    throw fail(404, 'NO_DRAFT', 'لا توجد مسودة جاهزة للنشر.');
  }
  if (!AGENT_DRAFT_SOURCES.includes(rawDraft.source)) {
    throw fail(409, 'DRAFT_NOT_AGENT', 'هذه المسودة تخص التاجر وتنشر من محرر المتجر.');
  }
  if (!draftUpdatedAt || String(draftUpdatedAt) !== String(rawDraft.updatedAt || '')) {
    throw fail(409, 'DRAFT_CHANGED', 'تغيرت المسودة منذ آخر قراءة. أعد تحميل المسودة ثم حاول مرة أخرى.');
  }
  const liveThemeId = resolveEffectiveThemeId(liveTokens);
  const liveHash = revisionService.hashSnapshot(liveTokens);
  if (!rawDraft.baseHash || rawDraft.baseHash !== liveHash) {
    throw fail(409, 'LIVE_CHANGED', 'تغير تصميم المتجر المباشر بعد إنشاء المسودة. لن نستبدل تغييرات التاجر.');
  }
  const targetThemeId = normalizeText(rawDraft.themeId);
  if (!targetThemeId) {
    throw fail(422, 'DESIGN_INVALID', 'المسودة لا تحدد القالب المطلوب.', {
      errors: ['المسودة لا تحدد القالب المطلوب.'],
    });
  }
  const catalogItem = await getCatalogItem(companyId, liveThemeId, targetThemeId);
  if (catalogItem?.requiresPurchase) {
    const price = Number(catalogItem.monthlyPrice || 0);
    throw fail(
      402,
      'THEME_PURCHASE_REQUIRED',
      'هذا القالب مدفوع وغير مملوك لهذا المتجر. يجب شراء القالب أولًا قبل النشر.',
      { price, currency: catalogItem.currency || 'EGP' }
    );
  }
  const publishTokens = {
    ...(isRecord(rawDraft.customTokens) ? deepClone(rawDraft.customTokens) : {}),
    themeId: targetThemeId,
  };

  const beforeRevision = await revisionService.recordRevision({
    companyId,
    snapshot: { themeId: liveThemeId, designTokens: liveTokens },
    userId: userId || null,
    note: 'store designer: previous state',
  });
  const previousRevisionId = beforeRevision?.revision?.id || null;

  let switched = false;
  if (targetThemeId !== liveThemeId) {
    try {
      await storefrontThemeCatalogService.applyThemeForCompany(targetThemeId, {
        companyId,
        resetPages: false,
        releaseId: rawDraft.releaseId || '',
        presetId: rawDraft.presetId || '',
      });
      switched = true;
    } catch (error) {
      if (error?.code === 'THEME_PURCHASE_REQUIRED') {
        throw fail(
          402,
          'THEME_PURCHASE_REQUIRED',
          'هذا القالب مدفوع وغير مملوك لهذا المتجر. يجب شراء القالب أولًا قبل النشر.',
          {
            price: Number(catalogItem?.monthlyPrice || error.price || 0),
            currency: catalogItem?.currency || 'EGP',
          }
        );
      }
      if (error?.code === 'THEME_NOT_FOUND') {
        throw fail(404, 'THEME_NOT_FOUND', 'القالب المطلوب غير موجود.');
      }
      if (error?.code === 'THEME_UNAVAILABLE') {
        throw fail(409, 'THEME_UNAVAILABLE', 'هذا القالب غير متاح حاليًا.');
      }
      throw error;
    }
  }

  const prisma = await getSharedPrismaClientAsync();
  try {
    await executeWithRetry(() =>
      prisma.storefrontSettings.upsert({
        where: { companyId },
        update: { designTokens: publishTokens },
        create: { companyId, designTokens: publishTokens },
      })
    );
  } catch (writeError) {
    if (switched) {
      try {
        await executeWithRetry(() =>
          prisma.storefrontSettings.upsert({
            where: { companyId },
            update: { designTokens: liveTokens },
            create: { companyId, designTokens: liveTokens },
          })
        );
      } catch (restoreError) {
        console.error('❌ [STORE-DESIGN] failed to restore previous tokens:', restoreError.message);
      }
    }
    throw fail(500, 'PUBLISH_FAILED', 'تعذر حفظ تصميم المتجر. لم يتغير متجرك.');
  }

  try {
    await revisionService.recordRevision({
      companyId,
      snapshot: { themeId: targetThemeId, designTokens: publishTokens },
      userId: userId || null,
      note: 'store designer agent',
    });
  } catch (revisionError) {
    console.error('⚠️ [STORE-DESIGN] failed to record publish revision:', revisionError.message);
  }
  await invalidateCaches(companyId);
  try {
    await storefrontThemeCatalogService.discardThemeDraftForCompany(companyId);
  } catch (discardError) {
    console.error('⚠️ [STORE-DESIGN] failed to clear draft after publish:', discardError.message);
  }
  return { published: true, themeId: targetThemeId, previousRevisionId };
};

module.exports = {
  getDesignState,
  searchThemes,
  listSections,
  updateDraft,
  deleteDraft,
  publishDraft,
  // exported for tests / controller reuse
  resolveThemeDefinition,
  normalizeArabic,
};
