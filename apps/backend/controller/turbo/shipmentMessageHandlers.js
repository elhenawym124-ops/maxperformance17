/**
 * Turbo Shipment Conversations Controller
 * إدارة قائمة محادثات الشحنات والرسائل المباشرة عبر Turbo External API
 */
const TurboService = require('../../services/turboService');
const {
  isTurboConfigError,
  resolveCompanyId,
  resolveAccessibleTurboCompanies,
  buildMatchedOrderSummaryMap,
  findMatchedOrderDetail,
} = require('./ticketOrderMatcher');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { openTurboService, turboServiceForShipped } = require('../../services/turbo/turboAccounts');
const { extractVerifiedAgentIdentity, appendAgentSignature } = require('../../utils/agentAttribution');

const extractUnreadCount = (conv = {}) => {
  if (conv.un_read_messages_count !== undefined && conv.un_read_messages_count !== null) {
    return Number(conv.un_read_messages_count) || 0;
  }
  if (conv.unread_messages_count !== undefined && conv.unread_messages_count !== null) {
    return Number(conv.unread_messages_count) || 0;
  }
  if (conv.unread_count !== undefined && conv.unread_count !== null) {
    return Number(conv.unread_count) || 0;
  }
  if (conv.is_seen === false || conv.is_seen === 0 || conv.seen === 0 || conv.seen === false || conv.is_read === 0 || conv.is_read === false || conv.unread === true) {
    return 1;
  }
  return 0;
};

const normalizeConversationItem = (conv = {}, comp = {}) => {
  const code = String(
    conv.code ||
      conv.tracking_number ||
      conv.order_code ||
      conv.shipment_code ||
      conv.bar_code ||
      conv.id ||
      ''
  ).trim();

  const lastMessageObj =
    conv.last_message && typeof conv.last_message === 'object' ? conv.last_message : null;
  const lastMessageText =
    lastMessageObj?.message ||
    lastMessageObj?.content ||
    (typeof conv.last_message === 'string' ? conv.last_message : null) ||
    conv.message ||
    conv.last_msg ||
    conv.content ||
    '';

  const attachment =
    lastMessageObj?.attachment ||
    lastMessageObj?.file ||
    lastMessageObj?.image ||
    lastMessageObj?.media_url ||
    conv.attachment ||
    conv.file ||
    conv.image ||
    null;

  const unreadCount = extractUnreadCount(conv);
  const createdAt =
    lastMessageObj?.created_at ||
    conv.updated_at ||
    conv.last_message_at ||
    conv.created_at ||
    null;

  return {
    ...conv,
    id: conv.id || code,
    code,
    last_message_text: String(lastMessageText || ''),
    last_message_at: createdAt,
    attachment,
    un_read_messages_count: unreadCount,
    is_seen: unreadCount === 0,
    status_label:
      typeof conv.status === 'object'
        ? conv.status?.label || conv.status?.name || conv.status?.value || ''
        : conv.status_label || conv.status_name || conv.status || '',
    area_name:
      conv.area?.name || conv.area_name || conv.government?.name || conv.branch_name || conv.area || '',
    collected_amount:
      conv.collected_amount ?? conv.amount ?? conv.cod ?? conv.total_amount ?? conv.net_amount ?? null,
    storeName: comp.name,
    clientCode: comp.turboMainClientCode,
    companyId: comp.id,
  };
};

const getShipmentConversations = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const { page = 1, per_page = 15, search, code, readStatus, is_read } = req.query;

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);
    if (accessibleCompanies.length === 0) {
      return res.json({
        success: true,
        data: {
          conversations: [],
          pagination: { total: 0, page: 1, per_page: 15, pages: 0, lastPage: 1 },
        },
        conversations: [],
        unconfigured: !currentCompanyId ? false : true,
      });
    }

    const p = Math.max(1, parseInt(page, 10) || 1);
    const pp = Math.min(50, Math.max(1, parseInt(per_page, 10) || 15));
    const searchCode = String(code || search || '').trim();

    let isReadOption;
    const readFilter = String(readStatus ?? is_read ?? '').toLowerCase().trim();
    if (readFilter === 'unread' || readFilter === '0' || readFilter === 'false') {
      isReadOption = false;
    } else if (readFilter === 'read' || readFilter === '1' || readFilter === 'true') {
      isReadOption = true;
    }

    const comp = accessibleCompanies[0];
    const query = { page: p, perPage: pp, code: searchCode || undefined, isRead: isReadOption };
    const pages = await Promise.all(
      accessibleCompanies.map(async (entry) => {
        const service = openTurboService(entry.account, { companyId: entry.id, TurboService });
        try {
          return { entry, result: await service.getConversations(query) };
        } catch (error) {
          // One account failing must not hide the conversations of the others.
          if (accessibleCompanies.length === 1) throw error;
          console.warn(`⚠️ [TURBO-SHIPMENT-CHAT] conversations failed for ${entry.name}:`, error.message);
          return { entry, result: null };
        }
      }),
    );
    const normalized = pages.flatMap(({ entry, result: found }) =>
      (Array.isArray(found?.conversations) ? found.conversations : []).map((item) => normalizeConversationItem(item, entry)),
    );
    let result = pages[0].result;
    if (pages.length > 1) {
      normalized.sort((a, b) => new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0));
      const paginations = pages.map(({ result: found }) => found?.pagination || {});
      result = {
        pagination: {
          total: paginations.reduce((sum, item) => sum + Number(item.total || 0), 0),
          page: p,
          perPage: pp * pages.length,
          lastPage: Math.max(1, ...paginations.map((item) => Number(item.lastPage || 1))),
        },
      };
    }

    // Match shipment codes against MaxP orders
    try {
      const codesList = Array.from(new Set(normalized.map((c) => c.code).filter(Boolean)));
      const orderMap = await buildMatchedOrderSummaryMap(codesList, [comp.id]);
      normalized.forEach((conv) => {
        const matched = orderMap.get(conv.code);
        if (matched) {
          conv.matchedOrderSummary = {
            id: matched.id,
            orderNumber: matched.orderNumber,
            status: matched.status,
            customerName: matched.customerName,
            shippingStatus: matched.turboShipmentStatus,
          };
        }
      });
    } catch (matchErr) {
      console.warn('⚠️ [TURBO-SHIPMENT-CHAT] Error matching conversations with orders:', matchErr.message);
    }

    const total = Number(result?.pagination?.total ?? normalized.length);
    const effectivePerPage = Number(result?.pagination?.perPage ?? pp) || pp;
    const lastPage = Number(
      result?.pagination?.lastPage ?? Math.max(1, Math.ceil(total / effectivePerPage))
    );

    res.json({
      success: true,
      data: {
        conversations: normalized,
        pagination: {
          total,
          page: Number(result?.pagination?.page ?? p),
          per_page: effectivePerPage,
          pages: lastPage,
          lastPage,
        },
      },
      conversations: normalized,
      pagination: {
        total,
        page: Number(result?.pagination?.page ?? p),
        per_page: effectivePerPage,
        lastPage,
      },
    });
  } catch (error) {
    console.error('❌ [TURBO-SHIPMENT-CHAT] Error getting shipment conversations:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to get shipment conversations',
      message: isConfigError
        ? 'خدمة محادثات تربو غير مفعلة لهذه الشركة'
        : error.message || 'فشل في جلب محادثات الشحنات من تربو',
      conversations: [],
      pagination: { total: 0, page: 1, per_page: 15, lastPage: 1 },
    });
  }
};

const getShipmentConversationMessages = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!code) {
      return res.status(400).json({ success: false, error: 'كود الشحنة مطلوب' });
    }

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);
    if (accessibleCompanies.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Turbo is not configured for this company',
        message: 'خدمة تربو غير مفعلة لهذه الشركة',
        messages: [],
      });
    }

    const comp = accessibleCompanies[0];
    const turboService = await turboServiceForShipped(getSharedPrismaClient(), { companyId: comp.id, TurboService, codes: [code] });

    const [result, matchedOrder] = await Promise.all([
      turboService.getShipmentMessages(code),
      findMatchedOrderDetail([code], comp.id).catch(() => null),
    ]);

    if (!result || result.success === false) {
      return res.status(400).json({
        success: false,
        code,
        error: result?.error || 'تعذر جلب رسائل الشحنة من تربو',
        message: result?.error || 'تعذر جلب رسائل الشحنة من تربو',
        messages: [],
        can_send: false,
        matchedOrder,
      });
    }

    const messages = (Array.isArray(result.messages) ? result.messages : []).map((m, idx) => ({
      ...m,
      id: m.id ?? `${code}-${idx}`,
      message: m.message ?? m.content ?? '',
      sender_name: m.sender_name || m.user?.name || (m.your_message ? comp.name : 'تربو / المندوب'),
      attachment: m.attachment || m.media_url || m.image || m.file || null,
      your_message: m.your_message ?? (m.is_client_message ? 1 : 0),
    }));

    res.json({
      success: true,
      code,
      messages,
      can_send: result.can_send !== undefined ? Boolean(result.can_send) : true,
      matchedOrder,
      storeName: comp.name,
      clientCode: comp.turboMainClientCode,
      companyId: comp.id,
    });
  } catch (error) {
    console.error('❌ [TURBO-SHIPMENT-CHAT] Error getting shipment messages:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to get shipment messages',
      message: error.message || 'فشل في جلب رسائل الشحنة',
      messages: [],
    });
  }
};

const sendShipmentConversationMessage = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    const messageText = String(req.body?.message || '').trim();

    if (!code) {
      return res.status(400).json({ success: false, error: 'كود الشحنة مطلوب' });
    }
    if (!messageText) {
      return res.status(400).json({ success: false, error: 'نص الرسالة مطلوب' });
    }

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);
    if (accessibleCompanies.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Turbo is not configured for this company',
        message: 'خدمة تربو غير مفعلة لهذه الشركة',
      });
    }

    const comp = accessibleCompanies[0];
    const agentAttr = extractVerifiedAgentIdentity(req);
    const finalMessage =
      agentAttr.isAiAgent && agentAttr.agentName
        ? appendAgentSignature(messageText, agentAttr.agentName)
        : messageText;
    const turboService = await turboServiceForShipped(getSharedPrismaClient(), { companyId: comp.id, TurboService, codes: [code] });
    const result = await turboService.sendShipmentMessage(code, finalMessage);

    res.json({
      success: true,
      code,
      message: result?.message || 'تم إرسال الرسالة بنجاح',
      data: result,
    });
  } catch (error) {
    console.error('❌ [TURBO-SHIPMENT-CHAT] Error sending shipment message:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to send shipment message',
      message: error.message || 'فشل في إرسال الرسالة',
    });
  }
};

module.exports = {
  getShipmentConversations,
  getShipmentConversationMessages,
  sendShipmentConversationMessage,
};
