/**
 * Mega (ميجا) Shipping Service
 * https://hazem-halan.com/api/shipment.php
 *
 * Supported actions: addBulkShipments, getAllSectors, getDeliveryCost,
 * getAllDeliveryCost. Status updates are webhook-only (no polling endpoint).
 */

const axios = require('axios');
const { getSharedPrismaClient, safeQuery } = require('./sharedDatabase');
const { calculateCollectableCodAmount } = require('../utils/shippingFinancialUtils');
const {
  cleanPhoneNumber,
  cleanCustomerName,
  cleanShippingAddress,
  cleanShippingNotes,
  resolveBestPhoneNumbers,
  formatShipmentContents,
  detectGovernorateFromText,
} = require('../utils/shippingSanitizer');
const { decryptMegaSettings } = require('./mega/megaCredentials');
const { normalizeMegaStatusText } = require('./mega/megaStatusMap');
const { resolveMegaSectorWithAi } = require('./mega/megaAiAreaResolver');
const { isExchangeOrder, getOriginalOrderNumber } = require('../utils/exchangeOrder');

const DEFAULT_API_URL = 'https://hazem-halan.com/api/shipment.php';
const SECTORS_TTL_MS = 30 * 60 * 1000;
const MAX_BULK_SHIPMENTS = 1000;
const MEGA_EXCHANGE_SERVICE_TYPE = 2;
const EXCHANGE_SHIPPING_NOTICE = 'المعاينة في وجود المندوب';
// Swan staff pick the area from Mega's own list (frontend components/ui/areaCarrier.tsx).
const AREA_PICKER_COMPANY_ID = 'cmleybpf70028juo2wwpmp8rt';

// Per-account cache: one shared slot made tenants evict each other and burn the 50 req/min limit.
const sectorsCache = new Map();
const deliveryCostCache = new Map();

const trimSlash = (value) => String(value || '').replace(/\/+$/, '');

const buildLogSuffix = (settings) =>
  String(settings?.apiName || settings?.username || settings?.apiKey || '').trim().slice(0, 6) || 'unknown';

const extractErrorText = (body) => {
  if (body === null || body === undefined) return '';
  if (typeof body === 'string') return body;
  if (typeof body === 'object') {
    if (body.message) return String(body.message);
    if (body.error) return String(body.error);
    try {
      return JSON.stringify(body);
    } catch {
      return String(body);
    }
  }
  return String(body);
};

const toFlag = (value) => {
  if (value === true || value === 1) return '1';
  const text = String(value ?? '').trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'yes' ? '1' : '0';
};

const splitKeywords = (value) =>
  String(value || '')
    .split(/[,،;|\n]+/)
    .map((part) => normalizeMegaStatusText(part))
    .filter((part) => part.length >= 2);

/** Mega prefixes districts ("حي بورفؤاد") and stores some names twice ("عزبة النخلعزبة النخل"). */
const bareSectorName = (name) => {
  const text = normalizeMegaStatusText(String(name || '').trim().replace(/^(?:حي|حى|مركز)\s+/, ''));
  const half = text.slice(0, text.length / 2);
  return half && half + half === text ? half : text;
};

class MegaService {
  constructor(options = {}, companyId = null) {
    if (typeof options === 'string') {
      this.apiName = options;
      this.apiPassword = '';
      this.apiUrl = trimSlash(process.env.MEGA_API_URL || DEFAULT_API_URL);
      this.settings = {};
    } else {
      const opts = options || {};
      this.apiName = opts.apiName || opts.username || opts.apiKey || '';
      this.apiPassword = opts.apiPassword || opts.password || '';
      this.apiUrl = trimSlash(opts.apiUrl || process.env.MEGA_API_URL || DEFAULT_API_URL);
      this.settings = opts.settings && typeof opts.settings === 'object' ? { ...opts.settings } : null;
    }
    this.companyId = companyId;
    this.timeout = 25000;
    this.logPrefix = 'unknown';
  }

  async ensureCredentials() {
    if (this.apiName && this.apiPassword) {
      if (!this.settings) this.settings = {};
      this.logPrefix = buildLogSuffix(this);
      return;
    }

    if (!this.companyId) {
      throw new Error('لم يتم تحديد معرّف الشركة (Company ID) لاسترجاع بيانات اعتماد ميجا.');
    }

    const prisma = getSharedPrismaClient();
    const carrier = await safeQuery(() =>
      prisma.shippingCompany.findFirst({
        where: {
          companyId: this.companyId,
          providerKey: 'MEGA',
          isActive: true,
        },
      })
    , 2);

    if (!carrier) {
      throw new Error('لم يتم العثور على شركة شحن ميجا مفعلة في إعدادات المتجر.');
    }

    const settings = decryptMegaSettings(carrier.settings);
    this.apiName = this.apiName || settings.apiName || settings.username || carrier.apiKey || '';
    this.apiPassword = this.apiPassword || settings.apiPassword || settings.password || '';
    if (carrier.apiUrl) {
      this.apiUrl = trimSlash(carrier.apiUrl);
    }
    this.settings = { ...settings, ...(this.settings || {}) };
    this.logPrefix = buildLogSuffix(settings);

    if (!this.apiName || !this.apiPassword) {
      throw new Error('بيانات الربط (API NAME أو API PASSWORD) الخاصة بميجا غير مكتملة.');
    }
  }

  formatOrderForMega(order = {}, customer = {}, items = []) {
    const rawCustomerName =
      order.customerName ||
      customer.name ||
      (customer.firstName ? `${customer.firstName} ${customer.lastName || ''}`.trim() : null) ||
      'عميل متجر';
    const recipientName = cleanCustomerName(rawCustomerName);

    const rawPhone = order.customerPhone || customer.phone || '';
    const rawAddress = order.shippingAddress || customer.address || order.customerAddress || '';
    const { primaryPhone, secondaryPhone } = resolveBestPhoneNumbers(
      rawPhone,
      order.altPhone || customer.altPhone || null,
      rawAddress,
    );
    const recipientPhone = primaryPhone || cleanPhoneNumber(rawPhone);
    const recipientPhone2 = secondaryPhone || cleanPhoneNumber(order.altPhone || customer.altPhone || '');

    const address = cleanShippingAddress(
      order.shippingAddress || customer.address || '',
      order.customerAddress || null,
      recipientName,
    );

    const detectedGov = detectGovernorateFromText(order.governorate || order.city || address);
    const governorate = detectedGov || order.governorate || order.city || 'القاهرة';

    const codAmount = calculateCollectableCodAmount(order);
    const orderNumber = String(order.orderNumber || order.id || Date.now());
    const paymentStatus = String(order.paymentStatus || '').toUpperCase();
    const isPrepaid = codAmount <= 0 && ['PAID', 'COMPLETED'].includes(paymentStatus);

    const itemCount = Array.isArray(items)
      ? items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)
      : (Number(order.itemsCount) || 1);

    const isExchange = isExchangeOrder(order);
    const rawNotes = order.notes || order.customerNotes || '';
    const cleanedNotes = isExchange
      ? cleanShippingNotes(rawNotes, EXCHANGE_SHIPPING_NOTICE)
      : cleanShippingNotes(rawNotes);
    const originalOrderNumber = isExchange ? getOriginalOrderNumber(order) : null;
    const notes = isExchange
      ? `استبدال: سلّم الجديد واستلم القطعة القديمة من العميل${originalOrderNumber ? ` (طلب #${originalOrderNumber})` : ''} - ${cleanedNotes}`
      : cleanedNotes;
    const contents = formatShipmentContents(items, order.metadata || null);

    return {
      orderId: order.id,
      orderNumber,
      recipientName,
      recipientPhone,
      recipientPhone2,
      address,
      governorate,
      city: order.city || governorate,
      codAmount,
      isPrepaid,
      isExchange,
      pieces: itemCount,
      weight: Number(order.weight) || 1,
      notes,
      contents,
      customerEmail: customer.email || order.customerEmail || order.email || '',
      clientId: customer.id || order.customerId || '',
      location: order.location || '',
      sectorId: order.sectorId || null,
      sectorKeyword: order.sectorKeyword || null,
    };
  }

  buildActionUrl(action) {
    const separator = this.apiUrl.includes('?') ? '&' : '?';
    return `${this.apiUrl}${separator}action=${encodeURIComponent(action)}`;
  }

  async postAction(action, payload, options = {}) {
    const targetUrl = this.buildActionUrl(action);
    const response = await axios.post(targetUrl, payload, {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'MaxP-ShippingPlatform/2.0',
      },
      timeout: options.timeout || this.timeout,
      validateStatus: (status) => status >= 200 && status < 500,
    });

    const data = response.data;
    const text = typeof data === 'string' ? data : JSON.stringify(data ?? '');
    if (response.status === 429) {
      const error = new Error('تم تجاوز حد طلبات ميجا (50 طلب/دقيقة). أعد المحاولة بعد دقيقة.');
      error.httpStatus = 429;
      throw error;
    }
    if (response.status === 401 || /user not found/i.test(text || '')) {
      const error = new Error('بيانات اعتماد ميجا غير صحيحة (User Not Found)');
      error.httpStatus = response.status;
      error.providerBody = data;
      throw error;
    }
    if (response.status >= 400) {
      const error = new Error(`خطأ من خادم ميجا (HTTP ${response.status}): ${extractErrorText(data)}`);
      error.httpStatus = response.status;
      error.providerBody = data;
      throw error;
    }
    return { data, status: response.status };
  }

  async getAllSectors(options = {}) {
    await this.ensureCredentials();
    const cacheKey = `${this.apiUrl}|${this.apiName}`;
    const useCache = options.useCache !== false;
    const cached = sectorsCache.get(cacheKey);
    if (useCache && cached && Date.now() - cached.fetchedAt < SECTORS_TTL_MS) {
      return cached.data;
    }

    const { data } = await this.postAction('getAllSectors', {
      user: this.apiName,
      password: this.apiPassword,
    });

    if (!Array.isArray(data)) {
      throw new Error('استجابة غير صالحة من خادم ميجا عند جلب القطاعات');
    }
    sectorsCache.set(cacheKey, { fetchedAt: Date.now(), data });
    return data;
  }

  findMatchingSector(sectors, text, keyword, city = '') {
    const normalizedText = normalizeMegaStatusText(text);
    const normalizedKeyword = normalizeMegaStatusText(keyword);

    const keywordTokens = (sector) => [
      ...splitKeywords(sector.key_words),
      ...splitKeywords(sector.name),
    ];

    if (normalizedKeyword) {
      const byKeyword = sectors.find((sector) => {
        const keys = String(sector.key_words || '')
          .split(/[,،;|\s]+/)
          .map((part) => normalizeMegaStatusText(part))
          .filter(Boolean);
        return (
          keys.includes(normalizedKeyword) ||
          normalizeMegaStatusText(sector.name) === normalizedKeyword ||
          normalizeMegaStatusText(sector.gov_name) === normalizedKeyword
        );
      });
      if (byKeyword) return byKeyword;
    }

    if (!normalizedText) return null;

    const mentionsGovernorate = (sector) => {
      const gov = normalizeMegaStatusText(sector.gov_name);
      return gov.length >= 3 && normalizedText.includes(gov);
    };

    // Area names and keywords are more specific than the governorate. Try them first
    // so "القاهرة مدينة نصر" does not resolve to the first Cairo sector (e.g. 15 مايو).
    // Ignore matches that only exist inside the governorate word (e.g. قليوب in القليوبية).
    const areaMatches = sectors
      .map((sector) => {
        const gov = normalizeMegaStatusText(sector.gov_name);
        const withoutGov = gov ? normalizedText.split(gov).join('') : normalizedText;
        const score = keywordTokens(sector)
          .filter((token) => token.length >= 3 && token !== gov)
          .reduce((best, token) => {
            const haystack = gov && gov.includes(token) ? withoutGov : normalizedText;
            return haystack.includes(token) ? Math.max(best, token.length) : best;
          }, 0);
        return { sector, score };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) =>
        (Number(mentionsGovernorate(b.sector)) - Number(mentionsGovernorate(a.sector))) || (b.score - a.score),
      );
    if (areaMatches.length > 0) return areaMatches[0].sector;

    // Exact city only: bare names such as "العرب" are too common to search for in a street line.
    const normalizedCity = normalizeMegaStatusText(city);
    const byCity = normalizedCity && sectors.find((sector) =>
      mentionsGovernorate(sector) &&
      normalizedCity !== normalizeMegaStatusText(sector.gov_name) &&
      bareSectorName(sector.name) === normalizedCity);
    if (byCity) return byCity;

    // Governorate only: accept a sector that IS the governorate (e.g. "الإسكندرية"), never the
    // first area of it. Cairo has 65 sectors and no catch-all, so "القاهرة + landmark" used to
    // land on "15 مايو" and send the courier to the wrong side of the city.
    return (
      sectors.find(
        (sector) =>
          mentionsGovernorate(sector) &&
          normalizeMegaStatusText(sector.name) === normalizeMegaStatusText(sector.gov_name),
      ) || null
    );
  }

  /** The sector whose governorate and name are exactly the ones saved on the order. */
  findPickedSector(sectors, { governorate, city } = {}) {
    const gov = normalizeMegaStatusText(governorate);
    const area = normalizeMegaStatusText(city);
    if (this.companyId !== AREA_PICKER_COMPANY_ID || !gov || !area) return null;
    const inGov = sectors.filter((sector) => normalizeMegaStatusText(sector.gov_name) === gov);
    return (
      inGov.find((sector) => normalizeMegaStatusText(sector.name) === area) ||
      inGov.find((sector) => bareSectorName(sector.name) === area) ||
      null
    );
  }

  /**
   * Same resolution as resolveSectorFromList, plus the matched sector row and where the
   * match came from: 'order' (explicit), 'address', 'default' (tenant fallback).
   */
  resolveSectorDetailed(orderData = {}, sectors = []) {
    const settings = this.settings || {};
    const list = Array.isArray(sectors) ? sectors : [];
    const rowById = (id) => list.find((sector) => String(sector.id) === String(id)) || null;
    const hasId = (sector) => Boolean(sector) && sector.id !== undefined && sector.id !== null;

    if (orderData.sectorId) {
      return { payload: { sector_id: orderData.sectorId }, sector: rowById(orderData.sectorId), source: 'order' };
    }
    if (settings.sectorId) {
      return { payload: { sector_id: settings.sectorId }, sector: rowById(settings.sectorId), source: 'default' };
    }

    const orderKeyword = String(orderData.sectorKeyword || '').trim();
    // The tenant keyword is a last-resort default. As a preferred match it routed every
    // shipment to the same sector regardless of the customer's address.
    const defaultKeyword = String(settings.sectorKeyword || '').trim();
    const fallbackKeyword = orderKeyword || defaultKeyword;
    const keywordResult = () => ({
      payload: { keyword: fallbackKeyword },
      sector: null,
      source: orderKeyword ? 'order' : 'default',
    });
    if (list.length === 0) {
      if (fallbackKeyword) return keywordResult();
      throw new Error('لا توجد قطاعات متاحة من خادم ميجا لتحديد sector_id');
    }

    // The picked area beats landmarks in the street line ("بجوار مدينة نصر").
    const picked = orderKeyword ? null : this.findPickedSector(list, orderData);
    const pickedIsWholeGov =
      normalizeMegaStatusText(orderData.city) === normalizeMegaStatusText(orderData.governorate);
    if (hasId(picked) && !pickedIsWholeGov) {
      return { payload: { sector_id: picked.id }, sector: picked, source: 'order' };
    }

    const searchText = [orderData.governorate, orderData.city, orderData.address].filter(Boolean).join(' ');
    let byAddress = this.findMatchingSector(list, searchText, orderKeyword, orderData.city);
    // City = governorate is also what an order without a city gets, so a more precise area
    // of the same governorate may still win, but never one of another governorate.
    if (hasId(picked) && byAddress?.gov_name !== picked.gov_name) byAddress = picked;
    if (hasId(byAddress)) {
      return { payload: { sector_id: byAddress.id }, sector: byAddress, source: orderKeyword ? 'order' : 'address' };
    }
    const byDefault = defaultKeyword ? this.findMatchingSector(list, '', defaultKeyword) : null;
    if (hasId(byDefault)) {
      return { payload: { sector_id: byDefault.id }, sector: byDefault, source: 'default' };
    }
    if (fallbackKeyword) return keywordResult();

    const unresolved = new Error('عنوان الطلب لا يحدد المنطقة (مثل: مدينة نصر، فيصل). عدّل العنوان أو المدينة ثم أعد الإرسال.');
    unresolved.code = 'MEGA_AREA_UNRESOLVED';
    throw unresolved;
  }

  /** Name match first; the AI only sees addresses that would otherwise be refused. */
  async resolveSectorWithAi(orderData = {}, sectors = []) {
    try {
      return this.resolveSectorDetailed(orderData, sectors);
    } catch (error) {
      if (error.code !== 'MEGA_AREA_UNRESOLVED') throw error;
      const sector = await resolveMegaSectorWithAi({ companyId: this.companyId, orderData, sectors });
      if (!sector) throw error;
      return { payload: { sector_id: sector.id }, sector, source: 'ai' };
    }
  }

  resolveSectorFromList(orderData = {}, sectors = []) {
    return this.resolveSectorDetailed(orderData, sectors).payload;
  }

  async getCachedDeliveryCost(sectorId) {
    await this.ensureCredentials();
    const cacheKey = `${this.apiUrl}|${this.apiName}|${sectorId}`;
    const cached = deliveryCostCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < SECTORS_TTL_MS) return cached.data;
    const [row] = await this.getDeliveryCost(sectorId);
    const toAmount = (value) => (value === undefined || value === null || value === '' || Number.isNaN(Number(value)) ? null : Number(value));
    const data = row ? { delivery: toAmount(row.costing_delivery), replace: toAmount(row.costing_replace) } : null;
    deliveryCostCache.set(cacheKey, { fetchedAt: Date.now(), data });
    return data;
  }

  /**
   * Read-only pre-dispatch check: the sector Mega will get and its delivery cost.
   * Never throws for resolution problems: they come back as `error` for the UI.
   */
  async previewShipment(orderData = {}) {
    await this.ensureCredentials();
    let resolved;
    try {
      let sectors = [];
      try {
        sectors = await this.getAllSectors();
      } catch (error) {
        if (!(orderData.sectorId || (this.settings || {}).sectorId || orderData.sectorKeyword || (this.settings || {}).sectorKeyword)) {
          throw error;
        }
      }
      resolved = await this.resolveSectorWithAi(orderData, sectors);
    } catch (error) {
      return { sectorId: null, sectorName: null, governorate: null, keyword: null, source: null, deliveryCost: null, error: error.message };
    }

    let deliveryCost = null;
    if (resolved.payload.sector_id) {
      try {
        deliveryCost = await this.getCachedDeliveryCost(resolved.payload.sector_id);
      } catch (error) {
        console.warn(`[MEGA] delivery cost lookup failed for sector ${resolved.payload.sector_id}: ${error.message}`);
      }
    }

    return {
      sectorId: resolved.payload.sector_id ?? null,
      sectorName: resolved.sector?.name || null,
      governorate: resolved.sector?.gov_name || null,
      keyword: resolved.payload.keyword || null,
      source: resolved.source,
      deliveryCost,
      error: null,
    };
  }

  async resolveSector(orderData = {}) {
    const settings = this.settings || {};
    const explicitSectorId = orderData.sectorId || settings.sectorId;
    if (explicitSectorId) return { sector_id: explicitSectorId };

    const keywordSetting = String(orderData.sectorKeyword || settings.sectorKeyword || '').trim();
    let sectors = [];
    try {
      sectors = await this.getAllSectors();
    } catch (error) {
      if (keywordSetting) return { keyword: keywordSetting };
      throw error;
    }
    return (await this.resolveSectorWithAi(orderData, sectors)).payload;
  }

  buildShipmentPayload(orderData = {}, sector = {}, settings = {}) {
    const phoneDigits = String(orderData.recipientPhone || '').replace(/\D/g, '');
    if (!phoneDigits) {
      const phoneError = new Error('رقم هاتف العميل مطلوب لإنشاء شحنة ميجا');
      phoneError.code = 'MEGA_VALIDATION_ERROR';
      phoneError.preDispatch = true;
      throw phoneError;
    }
    const phone2Digits = String(orderData.recipientPhone2 || '').replace(/\D/g, '');
    const productName = String(orderData.contents || orderData.notes || 'منتجات متنوعة').slice(0, 250);
    const rawClientId = String(orderData.clientId ?? '').trim();
    const clientId = /^\d+$/.test(rawClientId) ? Number(rawClientId) : null;
    const otpCode = typeof settings.otp === 'string' && settings.otp.trim() ? settings.otp.trim() : null;
    const price = Math.round(Number(orderData.codAmount) || 0);

    return {
      ...sector,
      product_name: productName,
      product_desc: productName,
      // Keep phones as strings so the leading 0 survives (Request Example uses "010...");
      // Number() turned 01040477108 into 1040477108 on Mega's dashboard.
      phone_1: phoneDigits,
      ...(phone2Digits ? { phone_2: phone2Digits } : {}),
      service_type: orderData.isExchange
        ? MEGA_EXCHANGE_SERVICE_TYPE
        : Number(settings.serviceType) || 1,
      price,
      weight: String(orderData.weight || 1),
      address: orderData.address || '',
      location: orderData.location || '',
      notes: orderData.notes || '',
      client_name: String(orderData.recipientName || 'عميل متجر').slice(0, 250),
      order_id: String(orderData.orderNumber || orderData.orderId || ''),
      email: orderData.customerEmail || '',
      ...(clientId !== null ? { client_id: clientId } : {}),
      quantity: String(Number(orderData.pieces) || 1),
      sender_name: settings.senderName || '',
      sender_phone: settings.senderPhone || '',
      sender_address: settings.senderAddress || '',
      sender_sector: settings.senderSector || '',
      allow_open: toFlag(settings.allowOpen),
      allow_partial: toFlag(settings.allowPartial),
      // A COD shipment is never "paid online": the courier would skip collecting the amount.
      paid_online: price <= 0 && (orderData.isPrepaid || toFlag(settings.paidOnline) === '1') ? '1' : '0',
      // OTP is an optional code string, not a boolean flag. Sending "0" here sets a real OTP code.
      otp: otpCode,
      pod: toFlag(settings.pod),
      national_id: toFlag(settings.nationalId),
    };
  }

  async createShipment(orderData = {}) {
    await this.ensureCredentials();
    const startedAt = new Date().toISOString();

    let dispatchedToProvider = false;
    try {
      const sector = await this.resolveSector(orderData);
      const shipment = this.buildShipmentPayload(orderData, sector, this.settings || {});
      dispatchedToProvider = true;
      const { data, status } = await this.postAction('addBulkShipments', {
        user: this.apiName,
        password: this.apiPassword,
        shipments: [shipment],
      });

      const items = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
      const created = items.find((item) => item && (item.waybill || item.id));
      if (!created) {
        throw new Error(extractErrorText(data) || 'استجابة غير متوقعة من خادم ميجا');
      }

      const trackingNumber = String(created.waybill || created.id);
      return {
        success: true,
        providerKey: 'MEGA',
        status: 'CREATED',
        providerStatus: null,
        mapToSystem: null,
        externalShipmentId: String(created.id || created.waybill),
        trackingNumber,
        labelUrl: null,
        serviceLevel: 'Mega Standard',
        cost: null,
        deliveredAt: null,
        courierName: null,
        courierPhone: null,
        requestedAt: startedAt,
        httpStatus: status,
        data: created,
      };
    } catch (error) {
      const errorText = error.providerBody
        ? extractErrorText(error.providerBody)
        : (error.message || 'خطأ غير معروف');
      console.error(`[MEGA] createShipment failed at ${startedAt}:`, errorText);
      const wrapped = new Error(`خطأ في ربط ميجا: ${errorText}`);
      if (error.code) wrapped.code = error.code;
      if (!dispatchedToProvider || error.preDispatch) {
        wrapped.preDispatch = true;
        if (!wrapped.code) wrapped.code = 'MEGA_VALIDATION_ERROR';
      }
      throw wrapped;
    }
  }

  /**
   * إنشاء عدة شحنات في طلب addBulkShipments واحد (الحد الأقصى 1000 شحنة).
   * يرجع مصفوفة بنفس ترتيب الطلبات: نجاح لكل طلب أو خطأ مستقل.
   */
  async createShipmentsBulk(orderDatas = []) {
    await this.ensureCredentials();
    const list = Array.isArray(orderDatas) ? orderDatas : [];
    const results = new Array(list.length).fill(null);
    if (list.length === 0) return results;

    const settings = this.settings || {};
    let sectors = [];
    const needsSectors = list.some((orderData) => !(orderData?.sectorId || settings.sectorId));
    if (needsSectors) {
      try {
        sectors = await this.getAllSectors();
      } catch (error) {
        const hasKeywordFallback = (orderData) =>
          Boolean(orderData?.sectorId || orderData?.sectorKeyword || settings.sectorId || settings.sectorKeyword);
        if (!list.every(hasKeywordFallback)) {
          const message = error.providerBody
            ? extractErrorText(error.providerBody)
            : (error.message || 'تعذر جلب قطاعات ميجا');
          return list.map(() => ({ success: false, error: `خطأ في ربط ميجا: ${message}` }));
        }
      }
    }

    const prepared = [];
    for (let index = 0; index < list.length; index += 1) {
      const orderData = list[index] || {};
      try {
        const sector = (await this.resolveSectorWithAi(orderData, sectors)).payload;
        const payload = this.buildShipmentPayload(orderData, sector, settings);
        prepared.push({
          index,
          orderNumber: String(orderData.orderNumber || orderData.orderId || ''),
          payload,
        });
      } catch (error) {
        results[index] = { success: false, error: error.message || 'بيانات الطلب غير مكتملة لشحن ميجا' };
      }
    }

    if (prepared.length === 0) {
      return results.map((r) => r || { success: false, error: 'لم تتم معالجة الطلب' });
    }

    for (let offset = 0; offset < prepared.length; offset += MAX_BULK_SHIPMENTS) {
      await this.sendBulkChunk(prepared.slice(offset, offset + MAX_BULK_SHIPMENTS), results);
    }

    return results.map((r) => r || { success: false, error: 'لم تتم معالجة الطلب' });
  }

  async sendBulkChunk(prepared, results) {
    const startedAt = new Date().toISOString();
    try {
      const { data, status } = await this.postAction('addBulkShipments', {
        user: this.apiName,
        password: this.apiPassword,
        shipments: prepared.map((entry) => entry.payload),
      });

      const createdList = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
      const byOrderId = new Map();
      for (const item of createdList) {
        if (item && item.order_id !== undefined && item.order_id !== null) {
          byOrderId.set(String(item.order_id), item);
        }
      }
      // Position is trusted only when Mega answered every shipment and the row carries no
      // order_id. Otherwise a rejected shipment shifts the list and hands its neighbour's waybill
      // to the wrong order.
      const sameLength = createdList.length === prepared.length;

      prepared.forEach((entry, idx) => {
        const positional = sameLength ? createdList[idx] : null;
        const item =
          byOrderId.get(entry.orderNumber) ||
          (positional && (positional.order_id === undefined || positional.order_id === null) ? positional : null);
        if (item && (item.waybill || item.id)) {
          const trackingNumber = String(item.waybill || item.id);
          results[entry.index] = {
            success: true,
            providerKey: 'MEGA',
            status: 'CREATED',
            providerStatus: null,
            mapToSystem: null,
            externalShipmentId: String(item.id || item.waybill),
            trackingNumber,
            labelUrl: null,
            serviceLevel: 'Mega Standard',
            cost: null,
            deliveredAt: null,
            courierName: null,
            courierPhone: null,
            requestedAt: startedAt,
            httpStatus: status,
            data: item,
          };
        } else {
          results[entry.index] = {
            success: false,
            error: item
              ? extractErrorText(item)
              : (!Array.isArray(data) && extractErrorText(data)) ||
                'لم يُرجع خادم ميجا بوليصة لهذا الطلب — راجع لوحة ميجا قبل إعادة الإرسال لتجنب التكرار',
          };
        }
      });
    } catch (error) {
      const errorText = error.providerBody
        ? extractErrorText(error.providerBody)
        : (error.message || 'خطأ غير معروف');
      console.error(`[MEGA] createShipmentsBulk failed at ${startedAt}:`, errorText);
      prepared.forEach((entry) => {
        results[entry.index] = { success: false, error: `خطأ في ربط ميجا: ${errorText}` };
      });
    }
  }

  /**
   * فحص الاتصال وصحة بيانات الاعتماد عبر getAllSectors (قراءة فقط).
   * استجابة 200 بقيمة null أو مصفوفة فارغة تُعتبر فشل مصادقة وليس نجاحاً.
   */
  async testConnection(customCredentials = {}) {
    const apiName =
      customCredentials.apiName ||
      customCredentials.username ||
      customCredentials.apiKey ||
      this.apiName;
    const apiPassword =
      customCredentials.apiPassword ||
      customCredentials.password ||
      this.apiPassword;
    const apiUrl = trimSlash(customCredentials.apiUrl || this.apiUrl);

    if (!apiName || !apiPassword) {
      throw new Error('يرجى إدخال اسم الـ API (API NAME) وكلمة المرور (API PASSWORD)');
    }

    const testedAt = new Date().toISOString();
    const targetUrl = `${apiUrl}${apiUrl.includes('?') ? '&' : '?'}action=getAllSectors`;

    try {
      const response = await axios.post(
        targetUrl,
        { user: apiName, password: apiPassword },
        {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain, */*',
            'User-Agent': 'MaxP-ShippingPlatform/2.0',
          },
          timeout: 15000,
          validateStatus: (status) => status >= 200 && status < 500,
        },
      );

      const raw = response.data;
      const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
      const accepted =
        response.status >= 200 &&
        response.status < 300 &&
        Array.isArray(raw) &&
        raw.length > 0 &&
        !/user not found/i.test(text || '');

      console.log(
        `[MEGA] test-connection at ${testedAt} | url=${apiUrl} | account=${String(apiName).slice(0, 6)}… | http=${response.status} | ${accepted ? 'AUTH_ACCEPTED' : 'AUTH_REJECTED'} | sectors=${Array.isArray(raw) ? raw.length : 0} | response=${String(text).slice(0, 200)}`,
      );

      if (!accepted) {
        const detail =
          extractErrorText(raw) ||
          (response.status >= 200 && response.status < 300
            ? 'استجابة فارغة — تأكد من صحة اسم المستخدم وكلمة المرور'
            : `HTTP ${response.status}`);
        throw new Error(`رفض خادم ميجا بيانات الاعتماد (HTTP ${response.status}): ${detail}`);
      }

      return {
        success: true,
        status: 'CONNECTED',
        httpStatus: response.status,
        testedAt,
        message: `تم التحقق من بيانات الاتصال بشركة ميجا بنجاح (${raw.length} قطاع متاح)`,
        data: { sectorsCount: raw.length },
      };
    } catch (error) {
      if (String(error.message || '').startsWith('رفض خادم ميجا')) {
        console.error(`[MEGA] test-connection FAILED at ${testedAt} | url=${apiUrl} | ${error.message}`);
        throw error;
      }
      const errText = error.response ? extractErrorText(error.response.data) : error.message;
      console.error(`[MEGA] test-connection FAILED at ${testedAt} | url=${apiUrl} | ${String(errText).slice(0, 300)}`);
      throw new Error(`فحص الاتصال بميجا: ${errText}`);
    }
  }

  async getDeliveryCost(sectorId) {
    await this.ensureCredentials();
    const { data } = await this.postAction('getDeliveryCost', {
      user: this.apiName,
      password: this.apiPassword,
      sector_id: sectorId,
    });
    // The live endpoint returns a single cost object (the PDF example wraps it in an array).
    if (Array.isArray(data)) return data;
    return data && typeof data === 'object' ? [data] : [];
  }

  async getAllDeliveryCost() {
    await this.ensureCredentials();
    const { data } = await this.postAction('getAllDeliveryCost', {
      user: this.apiName,
      password: this.apiPassword,
    });
    if (Array.isArray(data)) return data;
    return data && typeof data === 'object' ? [data] : [];
  }

  /** Read the saved settings for this tenant, decrypted in memory. */
  async getSavedSettings() {
    if (!this.companyId) return {};
    const prisma = getSharedPrismaClient();
    const carrier = await safeQuery(() =>
      prisma.shippingCompany.findFirst({
        where: { companyId: this.companyId, providerKey: 'MEGA', isActive: true },
        select: { settings: true },
      })
    , 2);
    return carrier ? decryptMegaSettings(carrier.settings) : {};
  }
}

module.exports = MegaService;
