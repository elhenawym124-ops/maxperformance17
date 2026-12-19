/**
 * Turbo Shipment Messages & Action Requests Service
 * إدارة محادثات الشحنات وطلبات إعادة الإرسال والإلغاء عبر Turbo External API
 */

const axios = require('axios');
const { handleError } = require('../../utils/turbo/errorHandler');

class TurboMessageService {
  constructor(apiClient) {
    this._client = apiClient;
  }

  /**
   * Resend Request for an order in Turbo
   * طلب إعادة إرسال الشحنة
   */
  async resendRequest(shipmentCodeOrId) {
    try {
      const apiKey = await this._client.getApiKey();
      const headers = await this._client.getHeaders();
      const response = await axios.post(
        `${this._client.baseUrl}/resend-request`,
        {
          authentication_key: apiKey,
          id: String(shipmentCodeOrId),
        },
        { headers, timeout: this._client.timeout }
      );
      return response.data;
    } catch (error) {
      handleError(error, 'Turbo Resend Request');
    }
  }

  /**
   * Cancel Request for an order in Turbo
   * طلب إلغاء الشحنة
   */
  async cancelRequest(shipmentCodeOrId) {
    try {
      const apiKey = await this._client.getApiKey();
      const headers = await this._client.getHeaders();
      const response = await axios.post(
        `${this._client.baseUrl}/canceled`,
        {
          authentication_key: apiKey,
          id: String(shipmentCodeOrId),
        },
        { headers, timeout: this._client.timeout }
      );
      return response.data;
    } catch (error) {
      handleError(error, 'Turbo Cancel Request');
    }
  }

  /**
   * Fetch shipment conversations
   * جلب قائمة محادثات الشحنات
   */
  async getConversations(options = {}) {
    try {
      const apiKey = await this._client.getApiKey();
      const mainClientCode = await this._client.getMainClientCode();
      const headers = await this._client.getHeaders();

      const page = Math.max(1, Number(options.page) || 1);
      const payload = {
        authentication_key: apiKey,
        main_client_code: String(mainClientCode || ''),
        page,
      };

      const searchCode = options.code || options.search;
      if (searchCode) payload.code = String(searchCode).trim();
      if (options.isRead !== undefined && options.isRead !== null && options.isRead !== '') {
        payload.is_read = options.isRead ? 1 : 0;
      }

      const response = await axios.post(
        `${this._client.baseUrl}/shipment-messages/conversations`,
        payload,
        { headers, timeout: this._client.timeout, validateStatus: (status) => status < 500 }
      );
      const result = response.data || {};
      if (response.status === 404) {
        return {
          success: true,
          conversations: [],
          pagination: { page, perPage: 15, total: 0, lastPage: 0 },
          data: result,
        };
      }
      if (result.success === 0 || result.success === false) {
        throw new Error(`Turbo API error: ${result.error_msg || result.message || 'Unknown error'}`);
      }

      const rawList =
        result.feed?.data ||
        result.conversations?.data ||
        (Array.isArray(result.conversations) ? result.conversations : null) ||
        result.data?.data ||
        (Array.isArray(result.data) ? result.data : null) ||
        (Array.isArray(result.feed) ? result.feed : null) ||
        (Array.isArray(result) ? result : []);

      const conversations = Array.isArray(rawList) ? rawList : [];
      const meta =
        result.meta ||
        (result.feed && !Array.isArray(result.feed) ? result.feed : null) ||
        (result.conversations && !Array.isArray(result.conversations) ? result.conversations : null) ||
        result.pagination ||
        {};
      const perPage = Number(meta.per_page ?? meta.perPage ?? options.perPage ?? (conversations.length || 15));
      const total = Number(meta.total ?? conversations.length);
      const lastPage = Number(meta.last_page ?? meta.lastPage ?? (perPage > 0 ? Math.ceil(total / perPage) : 1));
      const currentPage = Number(meta.current_page ?? meta.page ?? page);

      return {
        ...result,
        success: true,
        conversations,
        pagination: {
          page: currentPage,
          perPage,
          total,
          lastPage: Math.max(1, lastPage || 1),
        },
        data: result,
      };
    } catch (error) {
      handleError(error, 'Turbo Get Conversations');
    }
  }

  /**
   * Get messages for a specific shipment
   * جلب رسائل شحنة محددة
   */
  async getShipmentMessages(shipmentCode) {
    try {
      const apiKey = await this._client.getApiKey();
      const mainClientCode = await this._client.getMainClientCode();
      const headers = await this._client.getHeaders();

      const payload = {
        authentication_key: apiKey,
        main_client_code: String(mainClientCode || ''),
        code: String(shipmentCode),
      };

      const response = await axios.post(
        `${this._client.baseUrl}/shipment-messages/messages`,
        payload,
        { headers, timeout: this._client.timeout, validateStatus: (status) => status < 500 }
      );
      const result = response.data || {};
      if (response.status === 404) {
        return {
          success: true,
          messages: [],
          can_send: true,
          data: result,
        };
      }
      if (result.success === 0 || result.success === false) {
        return {
          ...result,
          success: false,
          error: result.error_msg || result.message || 'تعذر جلب رسائل الشحنة من تربو',
          messages: [],
          can_send: false,
          data: result,
        };
      }

      const rawMessages =
        result.messages ||
        result.feed?.messages ||
        result.feed?.data ||
        (Array.isArray(result.feed) ? result.feed : null) ||
        result.data?.messages ||
        (Array.isArray(result.data) ? result.data : null) ||
        [];

      const canSendRaw =
        result.can_send !== undefined
          ? result.can_send
          : result.feed?.can_send !== undefined
          ? result.feed.can_send
          : result.data?.can_send;

      return {
        ...result,
        success: true,
        messages: Array.isArray(rawMessages) ? rawMessages : [],
        can_send: canSendRaw !== undefined ? Boolean(canSendRaw) : true,
        data: result,
      };
    } catch (error) {
      handleError(error, 'Turbo Get Shipment Messages');
    }
  }

  /**
   * Send a message on a specific shipment
   * إرسال رسالة بخصوص شحنة لمندوب أو إدارة تربو
   */
  async sendShipmentMessage(shipmentCode, messageText) {
    try {
      const apiKey = await this._client.getApiKey();
      const mainClientCode = await this._client.getMainClientCode();
      const headers = await this._client.getHeaders();

      const payload = {
        authentication_key: apiKey,
        main_client_code: String(mainClientCode || ''),
        code: String(shipmentCode),
        message: String(messageText || ''),
      };

      const response = await axios.post(
        `${this._client.baseUrl}/shipment-messages/send`,
        payload,
        { headers, timeout: this._client.timeout }
      );
      const result = response.data || {};
      if (result.success === 0 || result.success === false) {
        throw new Error(`Turbo API error: ${result.error_msg || result.message || 'Unknown error'}`);
      }
      return {
        ...result,
        success: true,
        message: result.message || 'تم إرسال الرسالة بنجاح',
        data: result,
      };
    } catch (error) {
      handleError(error, 'Turbo Send Shipment Message');
    }
  }
}

module.exports = TurboMessageService;
