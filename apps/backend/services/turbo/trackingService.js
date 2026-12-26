const axios = require('axios');
const { handleError, getTurboErrorMessage } = require('../../utils/turbo/errorHandler');
const { TURBO_STATUS_CODE_MAP } = require('../../utils/turbo/constants');
const { getSharedPrismaClient, safeQuery } = require('../sharedDatabase');

// Round-robin memory cursor per company so unchanged orders (e.g. awaiting pickup)
// never starve active in-transit orders on the 60-order Cloudflare-throttled quota.
const _lastPolledByCompany = new Map();
const TERMINAL_ORDER_STATUSES_FOR_POLL = [
  'CANCELLED', 'TRASH', 'DUPLICATE_ORDER', 'SHORTAGE_FAILED', 'NOT_SHIPPED',
  'DELIVERED', 'RETURNED', 'REFUNDED',
];
const STALE_SHIPMENT_STATUSES_FOR_POLL = [
  'turbo_saved', 'turbo_sent', 'processing', 'out_for_delivery', 'delayed',
  'PENDING', 'CREATED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY',
];

function getCompanyPollMap(companyId) {
  if (!_lastPolledByCompany.has(companyId)) {
    _lastPolledByCompany.set(companyId, new Map());
  }
  const map = _lastPolledByCompany.get(companyId);
  if (map.size > 5000) {
    const entries = Array.from(map.entries()).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < 1000; i++) map.delete(entries[i][0]);
  }
  return map;
}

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
          const pollWindowStart = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
          // Fetch active non-cancelled shipments FIRST so cancelled ON_CONFIRM waybills
          // and thousands of returned_to_company rows never starve the /search-order quota.
          const [activeOrders, activeGuestOrders, staleShipments] = await Promise.all([
            safeQuery(() =>
              prisma.order.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: { notIn: activeNotIn },
                  status: { notIn: TERMINAL_ORDER_STATUSES_FOR_POLL },
                  createdAt: { gte: pollWindowStart },
                },
                select: { turboShipmentId: true, turboTrackingNumber: true, updatedAt: true },
                orderBy: { updatedAt: 'asc' },
                take: 400
              }), 3
            ).catch(() => []),
            safeQuery(() =>
              prisma.guestOrder.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: { notIn: activeNotIn },
                  status: { notIn: ['cancelled', 'CANCELLED', 'delivered', 'DELIVERED', 'returned', 'RETURNED'] },
                  createdAt: { gte: pollWindowStart },
                },
                select: { turboShipmentId: true, turboTrackingNumber: true, updatedAt: true },
                orderBy: { updatedAt: 'asc' },
                take: 150
              }), 3
            ).catch(() => []),
            typeof prisma.shipment?.findMany === 'function'
              ? safeQuery(() =>
                  prisma.shipment.findMany({
                    where: {
                      companyId: this.companyId,
                      carrierType: 'TURBO',
                      status: { in: STALE_SHIPMENT_STATUSES_FOR_POLL },
                      createdAt: { gte: pollWindowStart },
                      order: {
                        status: { notIn: ['CANCELLED', 'TRASH', 'DUPLICATE_ORDER', 'SHORTAGE_FAILED', 'NOT_SHIPPED'] },
                      },
                    },
                    select: {
                      trackingNumber: true,
                      externalShipmentId: true,
                      updatedAt: true,
                    },
                    orderBy: { updatedAt: 'asc' },
                    take: 300,
                  }), 3
                ).catch(() => [])
              : Promise.resolve([]),
          ]);

          const pollMap = getCompanyPollMap(this.companyId);
          const candidateByCode = new Map();
          const registerCandidate = (code, updatedAt) => {
            const c = String(code || '').trim();
            if (!c || batchCodes.has(c) || candidateByCode.has(c)) return;
            candidateByCode.set(c, {
              code: c,
              lastPolled: pollMap.get(c) || 0,
              updatedMs: updatedAt ? new Date(updatedAt).getTime() : 0,
            });
          };

          for (const o of activeOrders || []) registerCandidate(o.turboShipmentId || o.turboTrackingNumber, o.updatedAt);
          for (const g of activeGuestOrders || []) registerCandidate(g.turboShipmentId || g.turboTrackingNumber, g.updatedAt);
          for (const s of staleShipments || []) registerCandidate(s.externalShipmentId || s.trackingNumber, s.updatedAt);

          if (candidateByCode.size < 60) {
            const fallbackOrders = await safeQuery(() =>
              prisma.order.findMany({
                where: {
                  companyId: this.companyId,
                  turboShipmentId: { not: null },
                  turboShipmentStatus: 'returned_to_company',
                  createdAt: { gte: pollWindowStart },
                },
                select: { turboShipmentId: true, turboTrackingNumber: true, updatedAt: true },
                orderBy: { updatedAt: 'asc' },
                take: 60
              }), 3
            ).catch(() => []);
            for (const o of fallbackOrders || []) registerCandidate(o.turboShipmentId || o.turboTrackingNumber, o.updatedAt);
          }

          // ☁️ Cloudflare WAF على backoffice.turbo-eg.com بيحظر بـ 429 عند الطلبات
          // المتلاحقة — قللنا حجم الجولة (60 بدل 100) والتزامن (2 بدل 5) مع
          // pacing بين الدفعات وbackoff عند 429 + تدوير round-robin حقيقي حتى لا تحجز
          // الطلبات الثابتة كل الجولات.
          const codesToFetch = Array.from(candidateByCode.values())
            .sort((a, b) => a.lastPolled - b.lastPolled || a.updatedMs - b.updatedMs)
            .slice(0, 60)
            .map((entry) => entry.code);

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
            const pollNow = Date.now();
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
                pollMap.set(batch[j], pollNow);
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
