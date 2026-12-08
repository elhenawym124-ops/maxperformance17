/**
 * Snapchat Conversions API v2 Service
 *
 * Official v2 endpoint: POST https://tr.snapchat.com/v2/conversion
 * Auth header: Authorization: Bearer <accessToken>
 * Docs: https://developers.snap.com/marketing-api/Conversions-API/Introduction
 */

const crypto = require('crypto');
const axios = require('axios');

const DEFAULT_SNAP_CAPI_V2_ENDPOINT = 'https://tr.snapchat.com/v2/conversion';

const EVENT_TYPE_MAP = {
  pageview: 'PAGE_VIEW',
  page_view: 'PAGE_VIEW',
  viewcontent: 'VIEW_CONTENT',
  view_content: 'VIEW_CONTENT',
  addtocart: 'ADD_CART',
  add_to_cart: 'ADD_CART',
  add_cart: 'ADD_CART',
  initiatecheckout: 'START_CHECKOUT',
  start_checkout: 'START_CHECKOUT',
  purchase: 'PURCHASE',
  completepayment: 'PURCHASE',
  search: 'SEARCH',
  addtowishlist: 'ADD_TO_WISHLIST',
  addwishlist: 'ADD_TO_WISHLIST',
  add_to_wishlist: 'ADD_TO_WISHLIST',
};

function normalizeSnapEventType(eventName) {
  const raw = String(eventName || '').trim();
  if (!raw) return 'PAGE_VIEW';
  const mapped = EVENT_TYPE_MAP[raw.toLowerCase()];
  return mapped || raw.toUpperCase();
}

class SnapchatEventsService {
  constructor(
    pixelId,
    accessToken,
    testEventCode = null,
    endpoint = null,
    transport = null,
  ) {
    this.pixelId = pixelId;
    this.accessToken = accessToken;
    this.testEventCode = testEventCode;
    this.endpoint =
      endpoint ||
      process.env.SNAPCHAT_EVENTS_API_ENDPOINT ||
      DEFAULT_SNAP_CAPI_V2_ENDPOINT;
    this.transport = typeof transport === 'function' ? transport : axios.post;
  }

  hashData(data) {
    if (!data) return null;
    try {
      const cleanData = data.toString().toLowerCase().trim();
      if (!cleanData) return null;
      return crypto.createHash('sha256').update(cleanData).digest('hex');
    } catch (error) {
      console.error('❌ [Snapchat CAPI] Error hashing data:', error.message);
      return null;
    }
  }

  cleanPhone(phone) {
    if (!phone) return '';
    return String(phone).replace(/\D/g, '');
  }

  buildPayload(eventName, userData = {}, properties = {}, eventId = null) {
    const safeUser = userData && typeof userData === 'object' ? userData : {};
    const safeProps =
      properties && typeof properties === 'object' ? properties : {};

    const payload = {
      pixel_id: this.pixelId,
      event_type: normalizeSnapEventType(eventName),
      event_conversion_type: 'WEB',
      timestamp: String(Date.now()),
    };

    if (eventId) {
      payload.client_dedup_id = String(eventId);
    }

    if (safeUser.pageUrl) {
      payload.page_url = String(safeUser.pageUrl);
    }

    const hashedEmail = this.hashData(safeUser.email);
    if (hashedEmail) {
      payload.hashed_email = hashedEmail;
    }

    const cleanedPhone = this.cleanPhone(safeUser.phone);
    if (cleanedPhone) {
      const hashedPhone = this.hashData(cleanedPhone);
      if (hashedPhone) {
        payload.hashed_phone_number = hashedPhone;
      }
    }

    if (safeUser.ip) {
      const hashedIp = this.hashData(safeUser.ip);
      if (hashedIp) {
        payload.hashed_ip_address = hashedIp;
      }
    }

    if (safeUser.userAgent) {
      payload.user_agent = String(safeUser.userAgent);
    }

    if (safeUser.uuidC1 || safeUser.scid) {
      payload.uuid_c1 = String(safeUser.uuidC1 || safeUser.scid);
    }

    if (safeUser.clickId || safeUser.sccid) {
      payload.click_id = String(safeUser.clickId || safeUser.sccid);
    }

    if (safeProps.price !== undefined && safeProps.price !== null) {
      payload.price = String(safeProps.price);
    }
    if (safeProps.currency) {
      payload.currency = String(safeProps.currency).toUpperCase();
    }
    if (Array.isArray(safeProps.item_ids) && safeProps.item_ids.length > 0) {
      payload.item_ids = safeProps.item_ids.map((id) => String(id));
    }
    if (safeProps.number_items !== undefined && safeProps.number_items !== null) {
      payload.number_items = String(safeProps.number_items);
    }
    if (safeProps.transaction_id) {
      payload.transaction_id = String(safeProps.transaction_id);
    }
    if (safeProps.search_string) {
      payload.search_string = String(safeProps.search_string);
    }
    if (safeProps.item_category) {
      payload.item_category = String(safeProps.item_category);
    }
    if (safeProps.description) {
      payload.description = String(safeProps.description);
    }

    if (this.testEventCode) {
      payload.event_tag = String(this.testEventCode);
    }

    return payload;
  }

  async trackPurchase(userData, order, eventId) {
    const items = Array.isArray(order?.items) ? order.items : [];
    const itemIds = items
      .map((item) => item?.productId || item?.id)
      .filter(Boolean)
      .map((id) => String(id));
    const totalQuantity = items.reduce(
      (sum, item) => sum + (Number(item?.quantity) || 1),
      0,
    );
    const totalPrice = Number(order?.total || 0);

    const properties = {
      price: Number.isFinite(totalPrice) ? totalPrice.toFixed(2) : '0.00',
      currency: order?.currency || 'EGP',
      item_ids: itemIds,
      number_items: totalQuantity,
      transaction_id: order?.orderNumber ? String(order.orderNumber) : undefined,
    };

    const payload = this.buildPayload('PURCHASE', userData, properties, eventId);
    return this.sendEvent(payload);
  }

  async sendEvent(payload) {
    if (!this.pixelId) {
      console.warn('⚠️ [Snapchat CAPI] Pixel ID missing. Skipping.');
      return { success: false, skipped: true, reason: 'missing_pixel_id' };
    }

    if (!this.endpoint) {
      console.warn('⚠️ [Snapchat CAPI] Endpoint not configured. Skipping.');
      return { success: false, skipped: true, reason: 'missing_endpoint' };
    }

    if (!this.accessToken) {
      console.warn('⚠️ [Snapchat CAPI] Access token missing. Skipping.');
      return { success: false, skipped: true, reason: 'missing_token' };
    }

    try {
      const response = await this.transport(this.endpoint, payload, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.accessToken}`,
        },
        timeout: 10000,
      });

      return {
        success: true,
        data: response?.data ?? response,
      };
    } catch (error) {
      console.error('❌ [Snapchat CAPI] Request failed:', {
        message: error.message,
        status: error.response?.status,
      });
      throw error;
    }
  }
}

SnapchatEventsService.DEFAULT_ENDPOINT = DEFAULT_SNAP_CAPI_V2_ENDPOINT;
SnapchatEventsService.normalizeSnapEventType = normalizeSnapEventType;

module.exports = SnapchatEventsService;
