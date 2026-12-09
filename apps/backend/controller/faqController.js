const { getSharedPrismaClient } = require('../services/sharedDatabase');
const episodicMemoryService = { generateEmbeddingAsync: async () => null };
const aiServiceAdminClient = require('../services/aiServiceAdminClient');
const { PLATFORM_FAQ_CONTENT } = require('../prisma/seeds/platformFaqContent');
const getPrisma = () => getSharedPrismaClient();

const PLATFORM_COMPANY_CACHE_TTL_MS = 60000;
let cachedPlatformCompany = {
  companyId: null,
  expiresAt: 0,
};

const _resetPlatformCompanyCache = () => {
  cachedPlatformCompany = {
    companyId: null,
    expiresAt: 0,
  };
};

const hasExplicitCompanyIdQuery = (req) => {
  const query = req?.query;
  if (!query || !Object.prototype.hasOwnProperty.call(query, 'companyId')) {
    return false;
  }
  const raw = query.companyId;
  if (raw === undefined || raw === null) return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
};

const resolvePlatformCompanyId = async (prisma) => {
  const now = Date.now();
  if (cachedPlatformCompany.expiresAt > now && cachedPlatformCompany.companyId) {
    return cachedPlatformCompany.companyId;
  }

  const canQueryCompany = typeof prisma?.company?.findFirst === 'function';
  const canQueryUser = typeof prisma?.user?.findFirst === 'function';

  // 1. Check environment variables
  const envCompanyId = (
    process.env.PLATFORM_COMPANY_ID ||
    process.env.OPERATOR_COMPANY_ID ||
    process.env.WHATSAPP_PLATFORM_SENDER_COMPANY_ID ||
    ''
  ).trim();

  const envCompanySlug = (
    process.env.PLATFORM_COMPANY_SLUG ||
    process.env.OPERATOR_COMPANY_SLUG ||
    process.env.WHATSAPP_PLATFORM_SENDER_COMPANY_SLUG ||
    ''
  ).trim();

  if (envCompanyId && canQueryCompany) {
    try {
      const company = await prisma.company.findFirst({
        where: {
          OR: [{ id: envCompanyId }, { slug: envCompanyId }],
          isActive: true,
        },
        select: { id: true },
      });
      if (company?.id) {
        cachedPlatformCompany = { companyId: company.id, expiresAt: now + PLATFORM_COMPANY_CACHE_TTL_MS };
        return company.id;
      }
    } catch (err) {
      console.warn('[FAQ] Error checking env company ID:', err.message);
    }
  }

  if (envCompanySlug && canQueryCompany) {
    try {
      const company = await prisma.company.findFirst({
        where: {
          slug: envCompanySlug,
          isActive: true,
        },
        select: { id: true },
      });
      if (company?.id) {
        cachedPlatformCompany = { companyId: company.id, expiresAt: now + PLATFORM_COMPANY_CACHE_TTL_MS };
        return company.id;
      }
    } catch (err) {
      console.warn('[FAQ] Error checking env company slug:', err.message);
    }
  }

  // 2. Check database for operator / platform company marker
  // A. Company with isPlatform or isOperator in settings JSON
  if (canQueryCompany) {
    try {
      const platformBySettings = await prisma.company.findFirst({
        where: {
          isActive: true,
          OR: [
            { settings: { contains: '"isPlatform":true' } },
            { settings: { contains: '"isPlatform": true' } },
            { settings: { contains: '"isOperator":true' } },
            { settings: { contains: '"isOperator": true' } },
            { settings: { contains: '"platform":true' } },
            { settings: { contains: '"platform": true' } },
            { settings: { contains: '"operator":true' } },
            { settings: { contains: '"operator": true' } },
          ],
        },
        select: { id: true },
      });
      if (platformBySettings?.id) {
        cachedPlatformCompany = { companyId: platformBySettings.id, expiresAt: now + PLATFORM_COMPANY_CACHE_TTL_MS };
        return platformBySettings.id;
      }
    } catch (err) {
      console.warn('[FAQ] Error checking settings marker:', err.message);
    }
  }

  // B. Company with customDomain matching the main platform domain
  if (canQueryCompany) {
    try {
      const mainDomain = (process.env.MAIN_DOMAIN || 'maxp.online').toLowerCase().trim();
      if (mainDomain) {
        const platformByDomain = await prisma.company.findFirst({
          where: {
            isActive: true,
            OR: [
              { customDomain: mainDomain },
              { customDomain: `www.${mainDomain}` },
            ],
          },
          select: { id: true },
        });
        if (platformByDomain?.id) {
          cachedPlatformCompany = { companyId: platformByDomain.id, expiresAt: now + PLATFORM_COMPANY_CACHE_TTL_MS };
          return platformByDomain.id;
        }
      }
    } catch (err) {
      console.warn('[FAQ] Error checking domain marker:', err.message);
    }
  }

  // C. Active company explicitly assigned to a SUPER_ADMIN user
  if (canQueryUser) {
    try {
      const superAdminUser = await prisma.user.findFirst({
        where: {
          role: 'SUPER_ADMIN',
          isActive: true,
          companyId: { not: null },
        },
        select: {
          companyId: true,
          company: { select: { id: true, isActive: true } },
        },
      });
      if (superAdminUser?.company?.isActive && superAdminUser?.company?.id) {
        cachedPlatformCompany = { companyId: superAdminUser.company.id, expiresAt: now + PLATFORM_COMPANY_CACHE_TTL_MS };
        return superAdminUser.company.id;
      }
    } catch (err) {
      console.warn('[FAQ] Error checking super admin company:', err.message);
    }
  }

  return null;
};

const parseFaqTags = (tags) => {
  if (!tags) return [];
  if (Array.isArray(tags)) return [...tags];
  if (typeof tags === 'string') {
    if (tags.startsWith('[') || tags.startsWith('{')) {
      try {
        return JSON.parse(tags);
      } catch {
        return [tags];
      }
    }
    return [tags];
  }
  return [];
};

const normalizeFaq = (faq) => ({
  id: faq.id,
  question: faq.question,
  answer: faq.answer,
  category: faq.category,
  tags: parseFaqTags(faq.tags),
  order: faq.order,
  helpful: faq.helpful,
  notHelpful: faq.notHelpful,
  isActive: faq.isActive,
  version: faq.version || 1,
  createdAt: faq.createdAt,
  updatedAt: faq.updatedAt,
});

const groupFaqsByCategory = (normalizedFaqs) =>
  normalizedFaqs.reduce((acc, faq) => {
    const categoryKey = faq.category || 'general';
    if (!acc[categoryKey]) {
      acc[categoryKey] = [];
    }
    acc[categoryKey].push(faq);
    return acc;
  }, {});

const filterFallbackFaqs = (items, { category, search } = {}) => {
  const normalizedCategory = typeof category === 'string' ? category.trim() : '';
  const normalizedSearch = typeof search === 'string' ? search.trim().toLowerCase() : '';

  return items.filter((item) => {
    if (normalizedCategory && normalizedCategory !== 'all' && item.category !== normalizedCategory) {
      return false;
    }
    if (normalizedSearch) {
      const q = String(item.question || '').toLowerCase();
      const a = String(item.answer || '').toLowerCase();
      if (!q.includes(normalizedSearch) && !a.includes(normalizedSearch)) {
        return false;
      }
    }
    return true;
  });
};

const buildCategoriesPayload = (faqs) => {
  const categoryCount = faqs.reduce((acc, faq) => {
    acc[faq.category] = (acc[faq.category] || 0) + 1;
    return acc;
  }, {});

  return Object.entries(categoryCount)
    .map(([category, count]) => ({
      category,
      count,
    }))
    .sort((a, b) => a.category.localeCompare(b.category));
};

async function refreshFaqKnowledgeForCompany(companyId) {
  try {
    // Best-effort company knowledge cache sync
    return true;
  } catch (err) {
    console.warn(`[FAQ] Knowledge refresh failed for company ${companyId}:`, err.message);
    return false;
  }
}

function _buildFaqEmbeddingText(faq) {
  const categoryLabel = String(faq.category || 'general');
  const tags = Array.isArray(faq.tags) ? faq.tags.join(', ') : '';
  return [
    `[Knowledge Type: FAQ]`,
    `FAQ question: ${String(faq.question || '')}`,
    `FAQ answer: ${String(faq.answer || '')}`,
    `Category: ${categoryLabel}`,
    tags ? `Tags: ${tags}` : '',
  ].filter(Boolean).join('\n');
}

const refreshFaqVectorKnowledge = async (faq) => {
  try {
    const text = _buildFaqEmbeddingText(faq);
    const embedding = await episodicMemoryService.generateEmbeddingAsync(text);
    await getPrisma().faq.update({
      where: { id: faq.id },
      data: {
        embedding: JSON.stringify(embedding),
        embeddingGeneratedAt: new Date(),
      },
    });
  } catch (err) {
    console.warn(`[FAQ] Auto-embedding failed for ${faq.id}:`, err.message);
  }
};

// Get all FAQs (authenticated: strictly scoped to req.user.companyId; anonymous: platform scope or fallback)
const getFAQs = async (req, res) => {
  try {
    const { category, search, includeInactive } = req.query || {};
    const companyId = typeof req.user?.companyId === 'string' ? req.user.companyId.trim() : '';

    if (companyId) {
      const where = { companyId };
      // Only filter active if includeInactive is not explicitly requested by authenticated user
      if (includeInactive !== 'true') {
        where.isActive = true;
      }
      if (category && category !== 'all') where.category = category;
      if (search) {
        where.OR = [
          { question: { contains: search } },
          { answer: { contains: search } }
        ];
      }

      const faqs = await getPrisma().faq.findMany({
        where,
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }]
      });

      const normalizedFaqs = faqs.map(normalizeFaq);
      const groupedFaqs = groupFaqsByCategory(normalizedFaqs);

      return res.json({
        success: true,
        data: normalizedFaqs,
        items: normalizedFaqs,
        faqs: groupedFaqs,
        total: normalizedFaqs.length
      });
    }

    // Anonymous visitor: block explicit ?companyId= tenant probing completely
    if (hasExplicitCompanyIdQuery(req)) {
      return res.json({
        success: true,
        data: [],
        items: [],
        faqs: {},
        total: 0
      });
    }

    const prisma = getPrisma();
    const platformCompanyId = await resolvePlatformCompanyId(prisma);
    let sourceFaqs = [];

    if (platformCompanyId) {
      const where = { companyId: platformCompanyId, isActive: true };
      if (category && category !== 'all') where.category = category;
      if (search) {
        where.OR = [
          { question: { contains: search } },
          { answer: { contains: search } }
        ];
      }

      sourceFaqs = await prisma.faq.findMany({
        where,
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }]
      });
    }

    if (!sourceFaqs.length) {
      sourceFaqs = filterFallbackFaqs(PLATFORM_FAQ_CONTENT, { category, search });
    }

    const normalizedFaqs = sourceFaqs.map(normalizeFaq);
    const groupedFaqs = groupFaqsByCategory(normalizedFaqs);

    return res.json({
      success: true,
      data: normalizedFaqs,
      items: normalizedFaqs,
      faqs: groupedFaqs,
      total: normalizedFaqs.length
    });
  } catch (error) {
    console.error('Error fetching FAQs:', error);
    res.status(500).json({
      success: false,
      error: 'خطأ في جلب الأسئلة الشائعة',
      message: error.message
    });
  }
};

// Get FAQ categories (authenticated: strictly scoped to req.user.companyId; anonymous: platform scope or fallback)
const getFAQCategories = async (req, res) => {
  try {
    const companyId = typeof req.user?.companyId === 'string' ? req.user.companyId.trim() : '';

    if (companyId) {
      const where = { isActive: true, companyId };

      const faqs = await getPrisma().faq.findMany({
        where,
        select: { category: true }
      });

      const categories = buildCategoriesPayload(faqs);

      return res.json({
        success: true,
        categories
      });
    }

    // Anonymous visitor: block explicit ?companyId= tenant probing completely
    if (hasExplicitCompanyIdQuery(req)) {
      return res.json({
        success: true,
        categories: []
      });
    }

    const prisma = getPrisma();
    const platformCompanyId = await resolvePlatformCompanyId(prisma);
    let sourceFaqs = [];

    if (platformCompanyId) {
      sourceFaqs = await prisma.faq.findMany({
        where: { isActive: true, companyId: platformCompanyId },
        select: { category: true }
      });
    }

    if (!sourceFaqs.length) {
      sourceFaqs = PLATFORM_FAQ_CONTENT;
    }

    const categories = buildCategoriesPayload(sourceFaqs);

    return res.json({
      success: true,
      categories
    });
  } catch (error) {
    console.error('Error fetching FAQ categories:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في جلب تصنيفات الأسئلة',
      error: error.message
    });
  }
};

// Rate FAQ helpfulness
const rateFAQ = async (req, res) => {
  try {
    const { faqId } = req.params;
    const { helpful } = req.body; // true or false

    const faq = await getPrisma().faq.findUnique({ where: { id: faqId } });
    if (!faq) {
      return res.status(404).json({
        success: false,
        message: 'السؤال غير موجود'
      });
    }

    const updatedFaq = await getPrisma().faq.update({
      where: { id: faqId },
      data: helpful
        ? { helpful: { increment: 1 } }
        : { notHelpful: { increment: 1 } }
    });

    res.json({
      success: true,
      message: 'تم تسجيل تقييمك بنجاح',
      faq: {
        helpful: updatedFaq.helpful,
        notHelpful: updatedFaq.notHelpful
      }
    });
  } catch (error) {
    console.error('Error rating FAQ:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في تقييم السؤال',
      error: error.message
    });
  }
};

// Create FAQ (Admin only)
const createFAQ = async (req, res) => {
  try {
    const { question, answer, category, tags, isActive, order } = req.body;
    const companyId = req.user?.companyId;

    if (!companyId) {
      return res.status(400).json({
        error: 'معرف الشركة مطلوب',
        message: 'يجب أن يكون المستخدم مرتبطاً بشركة لإضافة سؤال'
      });
    }

    if (!question || !String(question).trim() || !answer || !String(answer).trim()) {
      return res.status(400).json({
        error: 'بيانات غير مكتملة',
        message: 'السؤال والإجابة مطلوبان'
      });
    }

    const formattedTags = Array.isArray(tags)
      ? JSON.stringify(tags)
      : (typeof tags === 'string' && tags ? (tags.startsWith('[') || tags.startsWith('{') ? tags : JSON.stringify([tags])) : '[]');

    const faq = await getPrisma().faq.create({
      data: {
        question: String(question).trim(),
        answer: String(answer).trim(),
        category: category ? String(category).trim() : 'general',
        tags: formattedTags,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        companyId,
        order: Number(order) || 0,
        helpful: 0,
        notHelpful: 0,
        version: 1
      }
    });

    await refreshFaqVectorKnowledge(faq);
    await refreshFaqKnowledgeForCompany(companyId);
    aiServiceAdminClient.embedKnowledgeItem({
      sourceId: faq.id, sourceType: 'faq', companyId,
      title: faq.question, content: faq.answer,
      category: faq.category || '', tags: faq.tags || '',
    }).catch(() => {});

    let parsedTags = [];
    try {
      parsedTags = faq.tags ? JSON.parse(faq.tags) : [];
    } catch {
      parsedTags = faq.tags ? [faq.tags] : [];
    }

    res.status(201).json({
      id: faq.id,
      question: faq.question,
      answer: faq.answer,
      category: faq.category,
      tags: parsedTags,
      order: faq.order,
      helpful: faq.helpful,
      notHelpful: faq.notHelpful,
      isActive: faq.isActive,
      version: faq.version,
      createdAt: faq.createdAt,
      updatedAt: faq.updatedAt
    });
  } catch (error) {
    console.error('Error creating FAQ:', error);
    res.status(500).json({
      error: 'خطأ في إنشاء السؤال',
      message: error.message
    });
  }
};

// Batch create FAQs (for Starter Packs or CSV Import)
const batchCreateFAQs = async (req, res) => {
  try {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'معرف الشركة مطلوب' });
    }

    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'قائمة الأسئلة مطلوبة' });
    }

    const createdList = [];
    for (const item of items) {
      if (!item.question || !String(item.question).trim() || !item.answer || !String(item.answer).trim()) {
        continue;
      }
      const formattedTags = Array.isArray(item.tags)
        ? JSON.stringify(item.tags)
        : (typeof item.tags === 'string' && item.tags ? (item.tags.startsWith('[') || item.tags.startsWith('{') ? item.tags : JSON.stringify([item.tags])) : '[]');

      const faq = await getPrisma().faq.create({
        data: {
          question: String(item.question).trim(),
          answer: String(item.answer).trim(),
          category: item.category ? String(item.category).trim() : 'general',
          tags: formattedTags,
          isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
          companyId,
          order: Number(item.order) || 0,
          helpful: 0,
          notHelpful: 0,
          version: 1
        }
      });
      createdList.push({
        id: faq.id,
        question: faq.question,
        answer: faq.answer,
        category: faq.category,
        isActive: faq.isActive
      });
      refreshFaqVectorKnowledge(faq).catch(() => {});
      aiServiceAdminClient.embedKnowledgeItem({
        sourceId: faq.id, sourceType: 'faq', companyId,
        title: faq.question, content: faq.answer,
        category: faq.category || '', tags: faq.tags || '',
      }).catch(() => {});
    }

    await refreshFaqKnowledgeForCompany(companyId);

    res.status(201).json({
      success: true,
      message: `تم إنشاء ${createdList.length} سؤال بنجاح`,
      count: createdList.length,
      data: createdList
    });
  } catch (error) {
    console.error('Error batch creating FAQs:', error);
    res.status(500).json({
      error: 'خطأ في إنشاء الأسئلة المجمعة',
      message: error.message
    });
  }
};

// Update FAQ (Admin only)
const updateFAQ = async (req, res) => {
  try {
    const { faqId } = req.params;
    const { question, answer, category, order, tags, isActive } = req.body;
    const companyId = req.user?.companyId;
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'superadmin';

    const existing = await getPrisma().faq.findUnique({ where: { id: faqId } });
    if (!existing) {
      return res.status(404).json({ error: 'السؤال غير موجود' });
    }

    if (!isSuperAdmin && companyId && existing.companyId !== companyId) {
      return res.status(403).json({ error: 'غير مصرح لك بتعديل هذا السؤال' });
    }

    const updateData = {};
    if (question !== undefined) updateData.question = String(question).trim();
    if (answer !== undefined) updateData.answer = String(answer).trim();
    if (category !== undefined) updateData.category = String(category).trim();
    if (order !== undefined) updateData.order = Number(order);
    if (tags !== undefined) {
      updateData.tags = Array.isArray(tags)
        ? JSON.stringify(tags)
        : (typeof tags === 'string' && tags ? (tags.startsWith('[') || tags.startsWith('{') ? tags : JSON.stringify([tags])) : '[]');
    }
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    const faq = await getPrisma().faq.update({
      where: { id: faqId },
      data: updateData
    });

    await refreshFaqVectorKnowledge(faq);
    await refreshFaqKnowledgeForCompany(faq.companyId);
    aiServiceAdminClient.embedKnowledgeItem({
      sourceId: faq.id, sourceType: 'faq', companyId: faq.companyId,
      title: faq.question, content: faq.answer,
      category: faq.category || '', tags: faq.tags || '',
    }).catch(() => {});

    let parsedTags = [];
    try {
      parsedTags = faq.tags ? JSON.parse(faq.tags) : [];
    } catch {
      parsedTags = faq.tags ? [faq.tags] : [];
    }

    res.json({
      id: faq.id,
      question: faq.question,
      answer: faq.answer,
      category: faq.category,
      tags: parsedTags,
      order: faq.order,
      helpful: faq.helpful,
      notHelpful: faq.notHelpful,
      isActive: faq.isActive,
      version: faq.version,
      createdAt: faq.createdAt,
      updatedAt: faq.updatedAt
    });
  } catch (error) {
    console.error('Error updating FAQ:', error);
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'السؤال غير موجود' });
    }
    res.status(500).json({
      error: 'خطأ في تحديث السؤال',
      message: error.message
    });
  }
};

// Delete FAQ (Admin only)
const deleteFAQ = async (req, res) => {
  try {
    const { faqId } = req.params;
    const companyId = req.user?.companyId;
    const isSuperAdmin = req.user?.role === 'SUPER_ADMIN' || req.user?.role === 'superadmin';

    const existing = await getPrisma().faq.findUnique({ where: { id: faqId } });
    if (!existing) {
      return res.status(404).json({ error: 'السؤال غير موجود' });
    }

    if (!isSuperAdmin && companyId && existing.companyId !== companyId) {
      return res.status(403).json({ error: 'غير مصرح لك بحذف هذا السؤال' });
    }

    const deletedFaq = await getPrisma().faq.delete({ where: { id: faqId } });

    await refreshFaqKnowledgeForCompany(deletedFaq.companyId);
    aiServiceAdminClient.deleteKnowledgeEmbeddingItem(faqId, 'faq').catch(() => {});

    res.json({ message: 'تم حذف السؤال بنجاح' });
  } catch (error) {
    console.error('Error deleting FAQ:', error);
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'السؤال غير موجود' });
    }
    res.status(500).json({
      error: 'خطأ في حذف السؤال',
      message: error.message
    });
  }
};

// Get all FAQs for admin
const getAllFAQsForAdmin = async (req, res) => {
  try {
    const isAdmin = req.user.role === 'SUPER_ADMIN' || req.user.role === 'superadmin';
    if (!isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'غير مسموح لك بعرض جميع الأسئلة'
      });
    }

    const { category, isActive, page = 1, limit = 20 } = req.query;

    const where = {};
    if (category) where.category = category;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const [faqs, total] = await Promise.all([
      getPrisma().faq.findMany({
        where,
        orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
        take: parseInt(limit),
        skip: (parseInt(page) - 1) * parseInt(limit)
      }),
      getPrisma().faq.count({ where })
    ]);

    res.json({
      success: true,
      faqs: faqs.map(faq => ({ _id: faq.id, ...faq })),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Error fetching all FAQs for admin:', error);
    res.status(500).json({
      success: false,
      message: 'خطأ في جلب الأسئلة',
      error: error.message
    });
  }
};

module.exports = {
  getFAQs,
  getFAQCategories,
  rateFAQ,
  createFAQ,
  batchCreateFAQs,
  updateFAQ,
  deleteFAQ,
  getAllFAQsForAdmin,
  resolvePlatformCompanyId,
  _resetPlatformCompanyCache,
};
