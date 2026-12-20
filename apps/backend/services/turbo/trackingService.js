const axios = require('axios');
const { handleError, getTurboErrorMessage } = require('../../utils/turbo/errorHandler');
const { TURBO_STATUS_CODE_MAP } = require('../../utils/turbo/constants');
const { getSharedPrismaClient, safeQuery } = require('../sharedDatabase');

class TrackingService {
  constructor(apiClient, companyId = null) {
    this._client = apiClient;
    this.companyId = companyId;
  }

  async findShipmentByInvoiceNumber(invoiceNumber) {
    if (!invoiceNumber) return null;
    const invStr = String(invoiceNumber).trim();
    try {
      const apiKey = await this._client.getApiKey();
      const headers = await this._client.getHeaders();
      const mainClientCode = await this._client.getMainClientCode();

      // 1. Try search-order
      try {
        const searchResponse = await axios.post(
          `${this._client.baseUrl}/search-order`,
          {
            authentication_key: apiKey,
            api_key: apiKey,
            main_client_code: mainClientCode || 37321,
            search_key: invStr,
            code: invStr
          },
          { headers, timeout: Math.min(this._client.timeout || 15000, 15000) }
        );
        const searchData = searchResponse.data;
        const searchItems = searchData?.result || searchData?.data;
        if (searchData && (searchData.success === 1 || searchData.success === true) && Array.isArray(searchItems) && searchItems.length > 0) {
          const match = searchItems.find(s => String(s.invoice_number || '').trim() === invStr) || searchItems[0];
          if (match && (match.code || match.bar_code)) {
            const shipmentCode = String(match.code || match.bar_code);
            return {
              success: true,
              shipmentId: shipmentCode,
              trackingNumber: shipmentCode,
              status: match.status_text || match.status || 'created',
              statusCode: match.status_code || null,
              expectedBranch: match.expected_branch || null,
              labelUrl: match.label_url || null,
              data: match
            };
          }
        }
      } catch (searchErr) {
        console.warn(`⚠️ [TURBO-INQUIRE] search-order failed for invoice ${invStr}:`, searchErr.response?.status, searchErr.message);
      }

      // 2. Fallback to get-status for last 30 days
      const today = new Date().toISOString().split('T')[0];
      const from30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      try {
        const statusResp = await axios.post(
          `${this._client.baseUrl}/get-status`,
          {
            authentication_key: apiKey,
            api_key: apiKey,
            main_client_code: mainClientCode || 37321,
            from: from30,
            to: today
          },
          { headers, timeout: Math.min(this._client.timeout || 15000, 15000) }
        );
        const list = statusResp.data?.data || [];
        const match = list.find(s => String(s.invoice_number || '').trim() === invStr);
        if (match && (match.code || match.bar_code)) {
          const shipmentCode = String(match.code || match.bar_code);
          return {
            success: true,
            shipmentId: shipmentCode,
            trackingNumber: shipmentCode,
            status: match.status_text || match.status || 'created',
            statusCode: match.status_code || null,
            expectedBranch: match.expected_branch || null,
            labelUrl: match.label_url || null,
            data: match
          };
        }
      } catch (statusErr) {
        console.warn(`⚠️ [TURBO-INQUIRE] get-status fallback failed for invoice ${invStr}:`, statusErr.response?.status, statusErr.message);
      }

      return null;
    } catch (err) {
      console.warn(`⚠️ [TURBO-INQUIRE] Exception inquiring invoice ${invStr}:`, err.message);
      return null;
    }
  }

  _extractTrackingFields(shipment, fallbackCode = '') {
    if (!shipment || typeof shipment !== 'object') return {};
    const status = shipment.status || shipment.status_text || 'created';
    const rawAttempts =
      shipment.logs ||
      shipment.history ||
      shipment.attempts ||
      shipment.status_history ||
      shipment.timeline ||
      [];
    const deliveryAttempts = Array.isArray(rawAttempts) ? rawAttempts : [];
    const receivedAmount =
      shipment.received_amount ??
      shipment.receivedAmount ??
      shipment.collected_amount ??
      shipment.collectedAmount ??
      null;
    return {
      code: String(shipment.code || shipment.bar_code || fallbackCode || ''),
      status,
      status_code: shipment.status_code || null,
      internalStatus: status,
      captainName: shipment.captain || shipment.captain_name || shipment.captainName || null,
      captainPhone: shipment.captain_number1 || shipment.captain_phone || shipment.captainPhone || null,
      captainPhone2: shipment.captain_number2 || null,
      branchName: shipment.branch || shipment.expected_branch || shipment.branchName || null,
      delayReason: shipment.delay_reason || shipment.delayReason || null,
      returnReason: shipment.return_reason || shipment.returnReason || null,
      receivedAmount: receivedAmount !== null && receivedAmount !== '' ? Number(receivedAmount) : null,
      deliveryAttempts,
      raw: shipment,
    };
  }

  async trackShipment(trackingNumber) {
    try {
      const apiKey = await this._client.getApiKey();
      const headers = await this._client.getHeaders();
      const mainClientCode = await this._client.getMainClientCode();
      const trackingNumberStr = String(trackingNumber || '');

      try {
        const searchResponse = await axios.post(`${this._client.baseUrl}/search-order`, { authentication_key: apiKey, main_client_code: mainClientCode || 37321, search_key: trackingNumberStr }, { headers, timeout: this._client.timeout });
        const searchData = searchResponse.data;
        console.log(`🔍 [TURBO-TRACK] search-order for ${trackingNumberStr}: success=${searchData?.success}, hasResult=${!!searchData?.result}, hasData=${!!searchData?.data}`);
        const searchItems = searchData?.result || searchData?.data;
        if (searchData && (searchData.success === 1 || searchData.success === true) && searchItems) {
          const shipment = Array.isArray(searchItems) ? searchItems[0] : searchItems;
          if (shipment) return { success: true, data: this._extractTrackingFields(shipment, trackingNumberStr) };
        }
        return { success: false, error: 'Shipment not found in Turbo' };
      } catch (searchErr) {
        console.warn(`⚠️ [TURBO-TRACK] search-order failed for ${trackingNumberStr}:`, searchErr.response?.status, searchErr.response?.data?.message || searchErr.message);
      }

      const today = new Date().toISOString().split('T')[0];
      const from90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      try {
        const statusResp = await axios.post(`${this._client.baseUrl}/get-status`, { authentication_key: apiKey, main_client_code: mainClientCode || 37321, from: from90, to: today }, { headers, timeout: this._client.timeout });
        const found = (statusResp.data?.data || []).find(s => String(s.code) === trackingNumberStr || String(s.bar_code) === trackingNumberStr || String(s.invoice_number) === trackingNumberStr);
        if (found) return { success: true, data: this._extractTrackingFields(found, trackingNumberStr) };
      } catch (statusErr) {
        console.warn(`⚠️ [TURBO-TRACK] get-status fallback failed for ${trackingNumberStr}:`, statusErr.response?.status, statusErr.response?.data?.message || statusErr.message);
      }

      return { success: false, error: 'Shipment not found in Turbo خلال آخر 90 يوم' };
    } catch (outerErr) {
      return { success: false, error: outerErr.message || 'Unknown error', trackingNumber: String(trackingNumber || ''), status: null, currentLocation: null, estimatedDelivery: null, history: [], data: null };
    }
  }

  async getShipmentStatus(shipmentId) {
    try {
      const headers = await this._client.getHeaders();
      const response = await axios.get(`${this._client.baseUrl}/shipments/${shipmentId}`, { headers, timeout: this._client.timeout });
      const shipment = response.data;
      return { success: true, shipmentId: shipment.id || shipment.shipment_id, status: shipment.status, trackingNumber: shipment.tracking_number, currentLocation: shipment.current_location || null, estimatedDelivery: shipment.estimated_delivery || null, deliveredAt: shipment.delivered_at || null, data: shipment };
    } catch (error) {
      handleError(error, 'Get Shipment Status');
    }
  }

  async fetchAllStatuses(fromDate, toDate) {
    try {
      const apiKey = await this._client.getApiKey();
      const headers = await this._client.getHeaders();
      const mainClientCode = await this._client.getMainClientCode();
      const today = new Date();
      const ninetyDaysAgo = new Date(today); ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
      const from = fromDate || ninetyDaysAgo.toISOString().split('T')[0];
      const to = toDate || today.toISOString().split('T')[0];
      const response = await axios.post(`${this._client.baseUrl}/get-status`, { authentication_key: apiKey, main_client_code: mainClientCode || 37321, from, to }, { headers, timeout: this._client.timeout });
      const result = response.data;
      if (result.success === 0 || result.success === false) throw new Error(`Turbo API error: ${result.error_msg || result.message || 'Unknown error'}`);
      const shipments = Array.isArray(result.data) ? [...result.data] : [];

      // 📊 DIAGNOSTIC: Log status distribution from get-status
      const statusDist = {};
      shipments.forEach(s => {
        const code = String(s.status_code || '?');
        const text = s.status || '?';
        const key = `${code}(${text})`;
        statusDist[key] = (statusDist[key] || 0) + 1;
      });
      console.log(`📊 [TURBO-GETSTATUS] Returned ${shipments.length} orders. Distribution:`, JSON.stringify(statusDist));

      // 🚨 Turbo API /get-status returns only ~20 records (first page, no pagination).
      // Fetch remaining non-terminal orders in CONCURRENT batches via /search-order.
      if (this.companyId && shipments.length > 0) {
        const batchCodes = new Set(shipments.map(s => s.code).filter(Boolean));
        try {
          const prisma = getSharedPrismaClient();
          const terminalTurboStatuses = [
            'delivered', 'cancelled', 'returned', 'returned_received',
            'returned_destroyed', 'returned_missing', 'remitted', 'archived'
          ];
          const activeNotIn = [...terminalTurboStatuses, 'returned_to_company'];
          // Fetch active shipments FIRST so thousands of returned_to_company rows
          // can never starve the Cloudflare-throttled /search-order quota.
          const [activeOrders, activeGuestOrders] = await Promise.all([
            safeQuery(() =>
              prisma.order.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: { notIn: activeNotIn }
                },
                select: { turboShipmentId: true, turboTrackingNumber: true },
                // 🚨 PRODUCTION-FIX (turbo-sync-rotation): الأقدم تحديثًا أولى — كده
                // كل جولة (كل 30 دقيقة) بتغطي دفعة مختلفة من العالق بدل ما نفس
                // الأحدث بيتفحص كل مرة والقديم يفضل محبوس (172 أوردر created).
                orderBy: { updatedAt: 'asc' },
                take: 150
              }), 3
            ).catch(() => []),
            safeQuery(() =>
              prisma.guestOrder.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: { notIn: activeNotIn }
                },
                select: { turboShipmentId: true, turboTrackingNumber: true },
                orderBy: { updatedAt: 'asc' },
                take: 150
              }), 3
            ).catch(() => [])
          ]);

          let allDbCandidates = [...(activeOrders || []), ...(activeGuestOrders || [])];
          if (allDbCandidates.length < 60) {
            const fallbackOrders = await safeQuery(() =>
              prisma.order.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: 'returned_to_company'
                },
                select: { turboShipmentId: true, turboTrackingNumber: true },
                orderBy: { updatedAt: 'asc' },
                take: 60
              }), 3
            ).catch(() => []);
            allDbCandidates = allDbCandidates.concat(fallbackOrders || []);
          }
          // ☁️ Cloudflare WAF على backoffice.turbo-eg.com بيحظر بـ 429 عند الطلبات
          // المتلاحقة — قللنا حجم الجولة (60 بدل 100) والتزامن (2 بدل 5) مع
          // pacing بين الدفعات وbackoff عند 429. 60/30 دقيقة = ~2,880 كود/يوم.
          const codesToFetch = allDbCandidates
            .map(o => o.turboShipmentId || o.turboTrackingNumber)
            .filter(c => c && !batchCodes.has(c))
            .slice(0, 60);

          if (codesToFetch.length > 0) {
            const CONCURRENCY = 2;
            const is429 = (s) => s.status === 'rejected' && (s.reason?.response?.status === 429 || s.reason?.response?.data?.message?.includes('Too Many'));
            const searchOne = (code) => axios.post(`${this._client.baseUrl}/search-order`, {
              authentication_key: apiKey,
              main_client_code: mainClientCode || 37321,
              search_key: String(code)
            }, { headers, timeout: this._client.timeout });
            const results = [];
            let aborted429 = false;
            for (let i = 0; i < codesToFetch.length; i += CONCURRENCY) {
              const batch = codesToFetch.slice(i, i + CONCURRENCY);
              if (i > 0) await new Promise(r => setTimeout(r, 300)); // pacing بين الدفعات
              let settled = await Promise.allSettled(batch.map(searchOne));
              if (settled.some(is429)) {
                // Backoff: مهلة 3 ثوان ومحاولة واحدة إضافية للدفعة
                await new Promise(r => setTimeout(r, 3000));
                settled = await Promise.allSettled(batch.map(searchOne));
                if (settled.some(is429)) {
                  console.warn(`☁️ [TURBO-GETSTATUS] Cloudflare 429 persists — stopping this run early (${i}/${codesToFetch.length} fetched). Next run continues from oldest.`);
                  aborted429 = true;
                }
              }
              if (aborted429) break;
              for (let j = 0; j < settled.length; j++) {
                const s = settled[j];
                if (s.status === 'fulfilled') {
                  const item = s.value.data?.result?.[0];
                  if (item) {
                    shipments.push(item);
                    results.push(batch[j]);
                  }
                }
              }
            }
            if (results.length > 0) {
              console.log(`📊 [TURBO-GETSTATUS] Fetched ${results.length} additional orders concurrently via /search-order. Total: ${shipments.length}${aborted429 ? ' (aborted early on 429)' : ''}`);
            }
          }
        } catch (_) { /* DB fallback: continue with batch results only */ }
      }

      return {
        success: true,
        shipments: shipments.map(s => {
          const rawStatus = (s.status || '').trim();
          const statusCodeStr = String(s.status_code || '');
          const mapped = TURBO_STATUS_CODE_MAP[rawStatus] || TURBO_STATUS_CODE_MAP[rawStatus.toLowerCase()] || TURBO_STATUS_CODE_MAP[statusCodeStr] || (rawStatus ? rawStatus.toLowerCase() : 'turbo_saved');
          return { code: s.code, barCode: s.bar_code, status: s.status, statusCode: s.status_code, internalStatus: mapped, returnReason: s.return_reason, delayReason: s.delay_reason, branch: s.branch, captain: s.captain, captainNumber1: s.captain_number1, captainNumber2: s.captain_number2, receivedAmount: s.received_amount, expectedBranch: s.expected_branch, invoiceNumber: s.invoice_number, returnedInventoryStatus: s.returned_inventory_status, raw: s };
        }),
        count: shipments.length,
        dateRange: { from, to }
      };
    } catch (error) {
      handleError(error, 'Fetch All Statuses');
    }
  }
}

module.exports = TrackingService;
