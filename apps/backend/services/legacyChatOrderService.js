'use strict';

/**
 * legacyChatOrderService.js
 *
 * Extracts structured legacy/unregistered order candidates from synced Facebook
 * conversations and lets merchants approve (1-click convert to real Order via
 * orderService.createOrderFromConversation) or dismiss them without ever
 * polluting revenue reports with unverified AI guesses.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const { toAsciiDigits } = require('../utils/phoneNormalization');
const {
  extractEgyptianPhoneFromMessages,
  attachExtractedPhoneToCustomer,
} = require('./facebookHistorySyncService');

const AI_CACHE_VERSION = 2;

const parseJsonSafely = (value, fallback = {}) => {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const ORDER_INTENT_REGEX =
  /(اوردر|أوردر|الاوردر|الأوردر|طلب|طلبي|طلبت|حجز|احجز|احجزلي|تأكيد|اكد|توصيل|الشحن|شحن|العنوان|المندوب|وصل|فين\s+حاجت|استبدال|تبديل|مرتجع|فاتور|بوليص|تم\s+تسجيل|تم\s+التأكيد)/i;

const PAGE_FORM_PROMPT_REGEX =
  /(?:لتاكيد\s+الاوردر\s+ممكن|لطلب\s+الاوردر\s*[:\s]|الاسم\s*:\s*رقم\s+الموبايل)/i;

const ORDER_CONFIRMED_REGEX =
  /(?:تم\s+حجز\s+الاوردر|تم\s+حجز\s+الأوردر|تم\s+تسجيل\s+(?:الاوردر|الأوردر|طلبك)|تم\s+تأكيد\s+(?:الاوردر|الأوردر|طلبك)|طلع\s+ل\s*شرك[هة]\s+الشحن)/i;

const ORDER_CANCELLED_REGEX =
  /(?:الغ[يیى]\s+(?:الاوردر|الأوردر|الطلب)|نلغ[يیى]\s+(?:الاوردر|الأوردر|الطلب)|الغيه|الغيها|تم\s+الالغاء|تم\s+الإلغاء|ملغ[يیى])/i;

// Note: Arabic 'ش' (abbreviation for شارع) MUST be preceded by start/whitespace so it never matches
// words ending in ش like مش / مفيش / مجاش / مقدرش.
const ADDRESS_HINT_REGEX =
  /(?:(?:^|\s)ش(?:\.|\s)\s*[\u0600-\u06FFa-zA-Z0-9]|شارع|عمارة|عماره|برج\s|الدور|شقة|شقه|ميدان|بجوار|أمام|امام|ناصية|ناصيه|كومباوند|كمبوند|حدائق|حدايق|محطة|محطه|طريق\s|الحي\s|منطقة|منطقه|قرية|قريه|(?:\s|^)حي\s)/i;

const EGYPT_GOVERNORATES = [
  { canonical: 'القاهرة', patterns: [/القاهره|القاهرة|cairo|مدينة نصر|المعادي|مصر الجديدة|حلوان|شبرا|الزمالك|التجمع|الشروق|الرحاب|العبور|عين شمس|المطرية/i] },
  { canonical: 'الجيزة', patterns: [/الجيزه|الجيزة|giza|المهندسين|الدقي|الهرم|فيصل|اكتوبر|أكتوبر|الشيخ زايد|زايد|حدائق|العمرانية|امبابة|إمبابة|الوراق|البدرشين/i] },
  { canonical: 'الإسكندرية', patterns: [/الاسكندرية|الإسكندرية|الاسكندريه|اسكندرية|اسكندريه|alexandria|سموحة|ميامي|المنتزه|سيدي بشر|سيدي جابر|العجمي|محرم بك|لوران/i] },
  { canonical: 'الدقهلية', patterns: [/الدقهلية|الدقهليه|المنصورة|المنصوره|ميت غمر|طلخا/i] },
  { canonical: 'الشرقية', patterns: [/الشرقية|الشرقيه|الزقازيق|العاشر من رمضان|بلبيس/i] },
  { canonical: 'الغربية', patterns: [/الغربية|الغربيه|طنطا|المحلة|المحله/i] },
  { canonical: 'القليوبية', patterns: [/القليوبية|القليوبيه|بنها|شبرا الخيمة|قليوب/i] },
  { canonical: 'المنوفية', patterns: [/المنوفية|المنوفيه|شبين الكوم|السادات|منوف/i] },
  { canonical: 'البحيرة', patterns: [/البحيرة|البحيره|دمنهور|كفر الدوار/i] },
  { canonical: 'كفر الشيخ', patterns: [/كفر الشيخ|دسوق/i] },
  { canonical: 'دمياط', patterns: [/دمياط|راس البر|رأس البر/i] },
  { canonical: 'بورسعيد', patterns: [/بورسعيد|بور سعيد/i] },
  { canonical: 'الإسماعيلية', patterns: [/الاسماعيلية|الإسماعيلية|الاسماعيليه/i] },
  { canonical: 'السويس', patterns: [/السويس/i] },
  { canonical: 'الفيوم', patterns: [/الفيوم/i] },
  { canonical: 'بني سويف', patterns: [/بني سويف|بنى سويف/i] },
  { canonical: 'المنيا', patterns: [/المنيا/i] },
  { canonical: 'أسيوط', patterns: [/اسيوط|أسيوط/i] },
  { canonical: 'سوهاج', patterns: [/سوهاج/i] },
  { canonical: 'قنا', patterns: [/قنا|نجع حمادي/i] },
  { canonical: 'الأقصر', patterns: [/الاقصر|الأقصر/i] },
  { canonical: 'أسوان', patterns: [/اسوان|أسوان/i] },
  { canonical: 'مطروح', patterns: [/مطروح|مرسى مطروح/i] },
  { canonical: 'البحر الأحمر', patterns: [/البحر الاحمر|البحر الأحمر|الغردقة|الغردقه/i] },
  { canonical: 'الوادي الجديد', patterns: [/الوادي الجديد/i] },
  { canonical: 'شمال سيناء', patterns: [/شمال سيناء|العريش/i] },
  { canonical: 'جنوب سيناء', patterns: [/جنوب سيناء|شرم الشيخ|دهب/i] },
];

const ARABIC_COLORS = [
  'أوف وايت',
  'اوف وايت',
  'أبيض',
  'ابيض',
  'أسود',
  'اسود',
  'بيج',
  'جملي',
  'هافان',
  'كحلي',
  'نبيتي',
  'كشمير',
  'زيتي',
  'بني',
  'رمادي',
  'جراي',
  'أحمر',
  'احمر',
  'أزرق',
  'ازرق',
  'أخضر',
  'اخضر',
  'بينك',
  'وردي',
  'موف',
  'رصاصي',
  'فضي',
  'ذهبي',
  'سماوي',
  'جنزاري',
  'مستردة',
  'تركواز',
];

const isGenericCustomerName = (name) => {
  const clean = String(name || '').trim();
  if (!clean || clean.length < 2) return true;
  return /^(عميل فيسبوك|عميل جديد|facebook|user|مستخدم)/i.test(clean);
};

const extractPriceFromText = (text) => {
  const normalized = toAsciiDigits(text || '').replace(/,/g, '');
  // Priority 1: Explicit total/price label
  const labeled = normalized.match(
    /(?:الإجمالي|الاجمالي|اجمالي|توتال|total|السعر|سعره|بـ|ب)\s*[:=]?\s*(\d{2,5}(?:\.\d{1,2})?)\s*(?:ج\.?م|جنيه|جنيهات|ج\b|egp)?/i,
  );
  if (labeled?.[1]) {
    const val = Number(labeled[1]);
    if (val >= 30 && val <= 50000) return val;
  }

  // Priority 2: Amount followed by Egyptian currency unit
  const currency = normalized.match(/(\d{2,5}(?:\.\d{1,2})?)\s*(?:ج\.?م|جنيه|جنيهات|egp|ج(?=\s|$|[،.,]))/i);
  if (currency?.[1]) {
    const val = Number(currency[1]);
    if (val >= 30 && val <= 50000) return val;
  }

  return null;
};

const extractSizeFromText = (text) => {
  const normalized = toAsciiDigits(text || '');
  const numeric = normalized.match(/(?:مقاس|المقاس|سايز|size)\s*[:=]?\s*(3[5-9]|4[0-8]|5[0-4])\b/i);
  if (numeric?.[1]) return numeric[1];

  const letter = normalized.match(
    /(?:مقاس|المقاس|سايز|size)\s*[:=]?\s*(3xl|2xl|xxl|xl|xs|s|m|l|سمول|ميديم|لارج|اكس لارج|إكس لارج|دبل اكس)\b/i,
  );
  if (letter?.[1]) return letter[1].toUpperCase();

  return null;
};

const extractColorFromText = (text) => {
  const str = String(text || '');
  for (const color of ARABIC_COLORS) {
    if (str.includes(color)) return color;
  }
  return null;
};

const extractQuantityFromText = (text) => {
  const normalized = toAsciiDigits(text || '');
  if (/(?:قطعتين|جوزين|اتنين|اثنين|2\s*(?:قطع|قطعه|قطعة|جوز))/i.test(normalized)) return 2;
  const match = normalized.match(/(\d)\s*(?:قطع|قطعه|قطعة|جوز)/i);
  if (match?.[1]) {
    const q = Number(match[1]);
    if (q >= 1 && q <= 10) return q;
  }
  return 1;
};

const extractGovernorateFromText = (text) => {
  const str = String(text || '');
  for (const gov of EGYPT_GOVERNORATES) {
    if (gov.patterns.some((re) => re.test(str))) {
      return gov.canonical;
    }
  }
  return null;
};

/**
 * Pure deterministic extractor for legacy/unregistered chat orders.
 * Returns null if the conversation lacks enough order signals.
 */
const extractLegacyOrderCandidate = (
  messages = [],
  { customer = null, products = [], conversationMeta = {} } = {},
) => {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const sortedAsc = [...messages]
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());

  if (sortedAsc.length === 0) return null;

  const combinedAllText = sortedAsc.map((m) => m.content).join('\n');
  const customerOnlyText = sortedAsc
    .filter((m) => m.isFromCustomer)
    .map((m) => m.content)
    .join('\n');
  const pageNonFormText = sortedAsc
    .filter((m) => !m.isFromCustomer && !PAGE_FORM_PROMPT_REGEX.test(m.content || ''))
    .map((m) => m.content)
    .join('\n');

  const hasCustomerOrderIntent = ORDER_INTENT_REGEX.test(customerOnlyText);
  const hasPageConfirmedOrder = ORDER_CONFIRMED_REGEX.test(pageNonFormText);
  const hasOrderIntent = hasCustomerOrderIntent || hasPageConfirmedOrder;

  // Detect explicit cancellation near the end of the thread (last 5 messages)
  const tailText = sortedAsc.slice(-5).map((m) => m.content).join('\n');
  const isLikelyCancelled = ORDER_CANCELLED_REGEX.test(tailText);

  // Extract phone (customer messages first, then conversation meta / customer record)
  const phoneFromMsgs = extractEgyptianPhoneFromMessages(sortedAsc);
  const customerPhone =
    phoneFromMsgs ||
    (conversationMeta?.extractedPhone ? String(conversationMeta.extractedPhone).trim() : null) ||
    (customer?.phone && String(customer.phone).trim().length >= 8 ? String(customer.phone).trim() : null);

  // Extract governorate & detailed address (prefer newest customer message with address hints)
  let city = null;
  let customerAddress = null;
  let productColor = null;
  let productSize = null;
  let productPrice = null;
  let quantity = 1;
  const evidenceSnippets = [];

  // Walk newest-first to capture latest choices (in case customer changed size/address)
  const sortedDesc = [...sortedAsc].reverse();

  for (const msg of sortedDesc) {
    const text = String(msg.content || '').trim();
    const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
    if (!withoutUrls) continue;

    let msgContributed = false;

    if (!city) {
      const foundGov = extractGovernorateFromText(withoutUrls);
      if (foundGov) {
        city = foundGov;
        msgContributed = true;
      }
    }

    if (!customerAddress && msg.isFromCustomer && ADDRESS_HINT_REGEX.test(withoutUrls) && withoutUrls.length >= 10) {
      customerAddress = withoutUrls.slice(0, 220);
      msgContributed = true;
    }

    if (!productSize) {
      const foundSize = extractSizeFromText(withoutUrls);
      if (foundSize) {
        productSize = foundSize;
        msgContributed = true;
      }
    }

    if (!productColor) {
      const foundColor = extractColorFromText(withoutUrls);
      if (foundColor) {
        productColor = foundColor;
        msgContributed = true;
      }
    }

    if (productPrice === null) {
      const foundPrice = extractPriceFromText(withoutUrls);
      if (foundPrice !== null) {
        productPrice = foundPrice;
        msgContributed = true;
      }
    }

    if (quantity === 1 && msg.isFromCustomer) {
      const foundQty = extractQuantityFromText(withoutUrls);
      if (foundQty > 1) {
        quantity = foundQty;
        msgContributed = true;
      }
    }

    if (
      (msgContributed || (msg.isFromCustomer && ORDER_INTENT_REGEX.test(withoutUrls))) &&
      evidenceSnippets.length < 3
    ) {
      evidenceSnippets.push({
        sender: msg.isFromCustomer ? 'customer' : 'page',
        text: withoutUrls.slice(0, 140),
        createdAt: msg.createdAt || null,
      });
    }
  }

  // Match product name against company's active catalog (exact full name first, then strong token match)
  let matchedProduct = null;
  if (Array.isArray(products) && products.length > 0) {
    const normalizedAll = combinedAllText.toLowerCase();
    const candidates = products
      .filter((p) => p?.name && String(p.name).trim().length >= 3)
      .sort((a, b) => String(b.name).length - String(a.name).length);

    for (const prod of candidates) {
      if (normalizedAll.includes(String(prod.name).trim().toLowerCase())) {
        matchedProduct = prod;
        break;
      }
    }

    // Fallback: match distinctive product keywords (e.g., "سوت", "بنطلون", "جاكت") when uniquely or best matched
    if (!matchedProduct) {
      const stopWords = new Set(['طقم', 'شتوي', 'صيفي', 'قطعتين', 'قطع', 'قطعة', 'لون', 'مقاس', 'جديد', 'كلاسيك', 'حريمي', 'رجالي', 'مع', 'من', 'على']);
      let bestMatch = null;
      let bestHits = 0;
      for (const prod of candidates) {
        const tokens = String(prod.name)
          .toLowerCase()
          .split(/[\s+\-\/،,]+/)
          .filter((t) => t.length >= 3 && !stopWords.has(t));
        const hits = tokens.filter((t) => normalizedAll.includes(t)).length;
        if (hits > bestHits) {
          bestHits = hits;
          bestMatch = prod;
        }
      }
      if (bestMatch && bestHits >= 1) {
        matchedProduct = bestMatch;
      }
    }
  }

  const productName = matchedProduct?.name || null;
  if (productPrice === null && matchedProduct?.price != null) {
    const catalogPrice = Number(matchedProduct.price);
    if (Number.isFinite(catalogPrice) && catalogPrice > 0) {
      productPrice = catalogPrice;
    }
  }

  // Do not suggest creating an order if the customer explicitly cancelled it at the end of the chat
  if (isLikelyCancelled && !hasPageConfirmedOrder) {
    return null;
  }

  // Compute confidence score (0..1)
  let score = 0;
  if (hasOrderIntent) score += 0.3;
  if (hasPageConfirmedOrder) score += 0.2;
  if (customerPhone) score += 0.3;
  if (customerAddress || city) score += 0.2;
  if (productName || productPrice !== null || productSize || productColor) score += 0.2;

  // Require real contact/booking evidence so casual size/color questions + page form templates
  // never trigger false-positive order suggestions:
  // Either customer provided a phone number, OR the page confirmed booking with address/city.
  const hasActionableOrderData = Boolean(
    customerPhone || (hasPageConfirmedOrder && (customerAddress || city)),
  );
  if (score < 0.5 || !hasActionableOrderData) {
    return null;
  }

  const rawCustomerName = [customer?.firstName, customer?.lastName].filter(Boolean).join(' ').trim();
  const customerName = isGenericCustomerName(rawCustomerName) ? '' : rawCustomerName;

  return {
    customerName,
    customerPhone: customerPhone || '',
    productName: productName || 'طلب من المحادثة القديمة',
    productId: matchedProduct?.id || null,
    productColor: productColor || '',
    productSize: productSize || '',
    productPrice: productPrice !== null ? productPrice : 0,
    quantity,
    city: city || '',
    customerAddress: customerAddress || '',
    confidence: Number(Math.min(1, score).toFixed(2)),
    hasPreConnectionHistory: Boolean(conversationMeta?.hasPreConnectionHistory),
    evidenceSnippets: evidenceSnippets.reverse(),
  };
};

/**
 * Inspect a Facebook conversation and return an unverified legacy order suggestion
 * using AI-first extraction (cached in conversation.metadata per latestMessageId + messageCount)
 * with graceful fallback if AI service is unavailable.
 */
const getLegacyOrderSuggestion = async (companyId, conversationId, options = {}) => {
  const prisma = getSharedPrismaClient();
  const forceRefresh = Boolean(options?.forceRefresh);

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    include: {
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          facebookId: true,
        },
      },
    },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  const syncState = {
    hasPreConnectionHistory: Boolean(convMeta.hasPreConnectionHistory),
    historySyncedAt: convMeta.historySyncedAt || null,
    historyComplete: Boolean(convMeta.historyComplete),
    historySyncInProgress: Boolean(convMeta.historySyncInProgress),
    extractedPhone: convMeta.extractedPhone || null,
  };

  if (convMeta.legacyOrderDismissedAt) {
    return { hasSuggestion: false, reason: 'dismissed', suggestion: null, syncState };
  }

  if (convMeta.legacyOrderConvertedOrderId) {
    return {
      hasSuggestion: false,
      reason: 'already_converted',
      convertedOrderId: convMeta.legacyOrderConvertedOrderId,
      convertedOrderNumber: convMeta.legacyOrderConvertedOrderNumber || null,
      suggestion: null,
      syncState,
    };
  }

  // Skip if an order is already linked directly to this conversation
  const existingOrder = await prisma.order.findFirst({
    where: { companyId, conversationId },
    select: { id: true, orderNumber: true },
  });
  if (existingOrder) {
    return {
      hasSuggestion: false,
      reason: 'already_has_order',
      existingOrderId: existingOrder.id,
      existingOrderNumber: existingOrder.orderNumber,
      suggestion: null,
      syncState,
    };
  }

  const [messages, products] = await Promise.all([
    prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { id: true, content: true, isFromCustomer: true, type: true, createdAt: true },
    }),
    prisma.product.findMany({
      where: { companyId, isActive: true },
      take: 200,
      select: { id: true, name: true, price: true },
    }),
  ]);

  if (!messages || messages.length === 0) {
    return { hasSuggestion: false, reason: 'no_messages', suggestion: null, syncState };
  }

  // Messages were fetched DESC; reverse to chronological ASC for LLM reasoning
  const sortedAsc = [...messages].reverse();
  const latestMessageId = sortedAsc[sortedAsc.length - 1]?.id || null;
  const messageCount = sortedAsc.length;

  // Serve cached AI verdict when the conversation hasn't changed (0ms, 0 token cost)
  const cachedAi = convMeta.legacyOrderAiCache;
  if (
    !forceRefresh &&
    cachedAi &&
    cachedAi.cacheVersion === AI_CACHE_VERSION &&
    cachedAi.latestMessageId === latestMessageId &&
    cachedAi.messageCount === messageCount
  ) {
    return {
      hasSuggestion: Boolean(cachedAi.hasSuggestion && cachedAi.suggestion),
      reason: cachedAi.reason || (cachedAi.hasSuggestion ? 'detected_ai_cached' : 'no_order_signals'),
      extractionSource: 'ai',
      cached: true,
      model: cachedAi.model || null,
      orderStatus: cachedAi.orderStatus || null,
      statusNote: cachedAi.statusNote || '',
      suggestion: cachedAi.suggestion || null,
      syncState,
    };
  }

  // Skip calling LLM for trivial 1-message greetings without phone numbers
  const hasQuickPhone = Boolean(extractEgyptianPhoneFromMessages(sortedAsc));
  const combinedLen = sortedAsc.reduce((sum, m) => sum + String(m.content || '').trim().length, 0);
  if (messageCount < 2 && !hasQuickPhone && combinedLen < 25) {
    return {
      hasSuggestion: false,
      reason: 'too_short',
      extractionSource: 'skipped',
      suggestion: null,
      syncState,
    };
  }

  // Primary path: AI-powered structured extraction via ai-service
  const rawCustomerName = [conversation.customer?.firstName, conversation.customer?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const resolvedCustomerPhone =
    convMeta.extractedPhone ||
    (conversation.customer?.phone && String(conversation.customer.phone).trim()) ||
    null;

  try {
    const aiSdkClient = require('./aiSdkClient');
    if (typeof aiSdkClient.extractLegacyChatOrder === 'function') {
      const aiPayload = await aiSdkClient.extractLegacyChatOrder({
        companyId,
        conversationId,
        customerName: isGenericCustomerName(rawCustomerName) ? null : rawCustomerName,
        customerPhone: resolvedCustomerPhone,
        hasPreConnectionHistory: Boolean(convMeta.hasPreConnectionHistory),
        pageConnectedAt: convMeta.pageConnectedAt || null,
        messages: sortedAsc.map((m) => ({
          sender: m.isFromCustomer ? 'customer' : 'page',
          content: String(m.content || ''),
          type: String(m.type || 'TEXT'),
          created_at: m.createdAt ? new Date(m.createdAt).toISOString() : null,
        })),
        products: (products || []).map((p) => ({
          id: String(p.id || ''),
          name: String(p.name || ''),
          price: p.price != null ? Number(p.price) : null,
        })),
      });

      const aiData = aiPayload?.data;
      if (aiPayload?.success && aiData && typeof aiData === 'object') {
        const hasSuggestion = Boolean(aiData.has_order && aiData.suggestion);
        const orderStatus = aiData.order_status || (hasSuggestion ? 'confirmed_or_active' : 'inquiry_only');
        const statusNote = aiData.status_note || '';
        const reason = hasSuggestion
          ? 'detected_ai'
          : orderStatus === 'cancelled'
            ? 'cancelled'
            : 'no_order_signals';

        const cacheEntry = {
          cacheVersion: AI_CACHE_VERSION,
          latestMessageId,
          messageCount,
          computedAt: new Date().toISOString(),
          model: aiPayload.model || null,
          hasSuggestion,
          reason,
          orderStatus,
          statusNote,
          suggestion: hasSuggestion ? aiData.suggestion : null,
        };

        // Persist AI verdict in conversation.metadata so subsequent views cost 0 tokens
        await prisma.conversation.update({
          where: { id: conversationId },
          data: {
            metadata: JSON.stringify({
              ...convMeta,
              legacyOrderAiCache: cacheEntry,
            }),
            updatedAt: new Date(),
          },
        }).catch(() => {});

        return {
          hasSuggestion,
          reason,
          extractionSource: 'ai',
          cached: false,
          model: aiPayload.model || null,
          orderStatus,
          statusNote,
          suggestion: hasSuggestion ? aiData.suggestion : null,
          syncState,
        };
      }
    }
  } catch (aiErr) {
    console.warn(
      `⚠️ [LEGACY-ORDER-AI] AI extraction unavailable for conv=${conversationId}, falling back to deterministic extractor:`,
      aiErr.message,
    );
  }

  // Fallback ONLY when AI service is unreachable or unconfigured
  const fallbackSuggestion = extractLegacyOrderCandidate(messages, {
    customer: conversation.customer,
    products,
    conversationMeta: convMeta,
  });

  if (fallbackSuggestion) {
    fallbackSuggestion.extractionSource = 'fallback';
  }

  return {
    hasSuggestion: Boolean(fallbackSuggestion),
    reason: fallbackSuggestion ? 'detected_fallback' : 'no_order_signals',
    extractionSource: 'fallback',
    cached: false,
    suggestion: fallbackSuggestion,
    syncState,
  };
};

/**
 * 1-click approve: convert the reviewed legacy suggestion into a real Order in DB.
 */
const approveLegacyOrderSuggestion = async ({
  companyId,
  conversationId,
  userId = null,
  userName = null,
  overrides = {},
}) => {
  const prisma = getSharedPrismaClient();

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    include: {
      customer: {
        select: { id: true, firstName: true, lastName: true, phone: true, email: true },
      },
    },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  const current = await getLegacyOrderSuggestion(companyId, conversationId);
  const base = current.suggestion || {};

  const customerName = String(
    overrides.customerName ??
      base.customerName ??
      ([conversation.customer?.firstName, conversation.customer?.lastName].filter(Boolean).join(' ').trim() ||
        'عميل فيسبوك'),
  ).trim();
  const customerPhone = String(overrides.customerPhone ?? base.customerPhone ?? conversation.customer?.phone ?? '').trim();
  const productName = String(overrides.productName ?? base.productName ?? 'طلب من المحادثة القديمة').trim();
  const productColor = String(overrides.productColor ?? base.productColor ?? '').trim() || undefined;
  const productSize = String(overrides.productSize ?? base.productSize ?? '').trim() || undefined;
  const quantity = Math.max(1, Number.parseInt(overrides.quantity ?? base.quantity ?? 1, 10) || 1);
  const rawPrice = Number(overrides.productPrice ?? base.productPrice ?? 0);
  const productPrice = Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0;
  const rawShipping = overrides.shippingCost ?? base.shippingCost;
  const shippingCost =
    rawShipping !== undefined && rawShipping !== null && rawShipping !== '' && Number.isFinite(Number(rawShipping))
      ? Number(rawShipping)
      : undefined;
  const city = String(overrides.city ?? base.city ?? '').trim() || undefined;
  const customerAddress = String(overrides.customerAddress ?? base.customerAddress ?? '').trim() || undefined;
  const extraNotes = String(overrides.notes || '').trim();
  const notes = [
    '[طلب قديم معتمد من محادثة فيسبوك قبل ربط النظام]',
    customerAddress ? `العنوان: ${customerAddress}` : null,
    extraNotes || null,
  ]
    .filter(Boolean)
    .join('\n');

  const orderService = require('./orderService');
  const created = await orderService.createOrderFromConversation({
    conversationId,
    customerId: conversation.customer?.id,
    companyId,
    productName,
    productColor,
    productSize,
    productPrice,
    ...(shippingCost !== undefined ? { shipping: shippingCost } : {}),
    quantity,
    customerName,
    customerPhone,
    customerAddress,
    city,
    notes,
    createdBy: userId || undefined,
    createdByName: userName || undefined,
  });

  if (created?.duplicate && !created?.success) {
    return {
      success: false,
      duplicate: true,
      order: created.order || null,
      message: created.message || 'يوجد طلب مطابق مسجل بالفعل لهذا العميل',
    };
  }

  const orderRecord = created?.order || created;

  if (customerPhone && conversation.customer?.id) {
    await attachExtractedPhoneToCustomer(prisma, {
      customerId: conversation.customer.id,
      companyId,
      phone: customerPhone,
    });
  }

  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      metadata: JSON.stringify({
        ...convMeta,
        legacyOrderConvertedOrderId: orderRecord?.id || null,
        legacyOrderConvertedOrderNumber: orderRecord?.orderNumber || null,
        legacyOrderConvertedAt: new Date().toISOString(),
        legacyOrderConvertedBy: userId || null,
      }),
      updatedAt: new Date(),
    },
  });

  return {
    success: true,
    order: orderRecord,
    message: `تم تسجيل الطلب بنجاح${orderRecord?.orderNumber ? ` (#${orderRecord.orderNumber})` : ''}`,
  };
};

/**
 * Dismiss a legacy order suggestion so it doesn't keep appearing for this conversation.
 */
const dismissLegacyOrderSuggestion = async ({ companyId, conversationId, userId = null }) => {
  const prisma = getSharedPrismaClient();
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId, channel: 'FACEBOOK' },
    select: { id: true, metadata: true },
  });

  if (!conversation) {
    const err = new Error('المحادثة غير موجودة أو ليست محادثة Facebook');
    err.statusCode = 404;
    throw err;
  }

  const convMeta = parseJsonSafely(conversation.metadata, {});
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      metadata: JSON.stringify({
        ...convMeta,
        legacyOrderDismissedAt: new Date().toISOString(),
        legacyOrderDismissedBy: userId || null,
      }),
      updatedAt: new Date(),
    },
  });

  return { success: true, message: 'تم تجاهل مقترح الطلب القديم' };
};

module.exports = {
  extractLegacyOrderCandidate,
  getLegacyOrderSuggestion,
  approveLegacyOrderSuggestion,
  dismissLegacyOrderSuggestion,
  __testables: {
    extractPriceFromText,
    extractSizeFromText,
    extractColorFromText,
    extractQuantityFromText,
    extractGovernorateFromText,
  },
};
