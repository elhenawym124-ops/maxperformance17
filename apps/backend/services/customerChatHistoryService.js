const { getSharedPrismaClient } = require('./sharedDatabase');

function normalizeDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function buildPhoneSuffixes(phone) {
  const digits = normalizeDigits(phone);
  if (!digits) return [];
  const suffixes = new Set([digits]);
  if (digits.startsWith('20') && digits.length >= 11) {
    suffixes.add(digits.slice(2));
    suffixes.add(`0${digits.slice(2)}`);
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    suffixes.add(digits.slice(1));
    suffixes.add(`20${digits.slice(1)}`);
  }
  if (digits.length >= 9) {
    suffixes.add(digits.slice(-9));
  }
  return Array.from(suffixes).filter(Boolean);
}

function channelMatches(channelFilter, convChannel) {
  const filter = String(channelFilter || 'ALL').toUpperCase().trim();
  if (!filter || filter === 'ALL') return true;
  const ch = String(convChannel || '').toUpperCase().trim();
  if (filter === 'WHATSAPP') return ch === 'WHATSAPP';
  if (filter === 'MESSENGER' || filter === 'FACEBOOK') {
    return ch === 'FACEBOOK' || ch === 'MESSENGER' || ch === 'INSTAGRAM';
  }
  return ch === filter;
}

async function resolveOrderAndCustomer(prisma, { companyId, phone, orderNumber, customerId }) {
  let order = null;
  let customer = null;

  const cleanOrder = String(orderNumber || '').trim().replace(/^#/, '');
  if (cleanOrder) {
    order = await prisma.order.findFirst({
      where: {
        companyId,
        OR: [
          { orderNumber: cleanOrder },
          { turboTrackingNumber: cleanOrder },
          { turboShipmentId: cleanOrder },
        ],
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        total: true,
        shipping: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
        turboTrackingNumber: true,
        turboShipmentStatus: true,
        turboCaptainName: true,
        turboReturnReason: true,
        turboDelayReason: true,
        createdAt: true,
      },
    });

    if (!order && prisma.guestOrder?.findFirst) {
      const guest = await prisma.guestOrder.findFirst({
        where: {
          companyId,
          OR: [
            { orderNumber: cleanOrder },
            { turboTrackingNumber: cleanOrder },
            { turboShipmentId: cleanOrder },
          ],
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          total: true,
          shippingCost: true,
          guestName: true,
          guestPhone: true,
          turboTrackingNumber: true,
          turboShipmentStatus: true,
          turboCaptainName: true,
          turboReturnReason: true,
          turboDelayReason: true,
          createdAt: true,
        },
      });
      if (guest) {
        order = {
          id: guest.id,
          orderNumber: guest.orderNumber,
          status: guest.status,
          total: guest.total,
          shipping: guest.shippingCost,
          customerId: null,
          customerName: guest.guestName,
          customerPhone: guest.guestPhone,
          turboTrackingNumber: guest.turboTrackingNumber,
          turboShipmentStatus: guest.turboShipmentStatus,
          turboCaptainName: guest.turboCaptainName,
          turboReturnReason: guest.turboReturnReason,
          turboDelayReason: guest.turboDelayReason,
          createdAt: guest.createdAt,
          isGuestOrder: true,
        };
      }
    }
  }

  const effectiveCustomerId = customerId || order?.customerId || null;
  if (effectiveCustomerId) {
    customer = await prisma.customer.findFirst({
      where: { id: effectiveCustomerId, companyId },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true },
    });
  }

  const effectivePhone = phone || order?.customerPhone || customer?.phone || '';
  const suffixes = buildPhoneSuffixes(effectivePhone);

  if (!customer && suffixes.length > 0) {
    customer = await prisma.customer.findFirst({
      where: {
        companyId,
        OR: suffixes.map((s) => ({ phone: { contains: s } })),
      },
      select: { id: true, firstName: true, lastName: true, phone: true, email: true },
    });
  }

  return { order, customer, effectivePhone, suffixes };
}

async function getCustomerChatHistory({
  companyId,
  phone = null,
  orderNumber = null,
  customerId = null,
  channel = 'ALL',
  limit = 40,
} = {}) {
  if (!companyId) {
    return { success: false, error: 'companyId is required' };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100);
  const prisma = getSharedPrismaClient();
  const { order, customer, effectivePhone, suffixes } = await resolveOrderAndCustomer(prisma, {
    companyId,
    phone,
    orderNumber,
    customerId,
  });

  if (!customer && !order && suffixes.length === 0) {
    return {
      success: true,
      found: false,
      message: 'لم يتم العثور على عميل أو رقم هاتف أو طلب مطابق لقراءة المحادثات.',
      whatsappMessages: [],
      messengerMessages: [],
      otherMessages: [],
      notificationLogs: [],
      timeline: [],
    };
  }

  const channelUpper = String(channel || 'ALL').toUpperCase().trim();
  const includeWhatsapp = channelUpper === 'ALL' || channelUpper === 'WHATSAPP';
  const includeConversations =
    channelUpper === 'ALL' || channelUpper === 'WHATSAPP' || channelUpper === 'MESSENGER' || channelUpper === 'FACEBOOK';

  const whatsappMessages = [];
  const messengerMessages = [];
  const otherMessages = [];
  const notificationLogs = [];

  // 1) WhatsApp Baileys/Session inbox messages (public.whatsapp_messages)
  if (includeWhatsapp && suffixes.length > 0 && prisma.whatsAppMessage?.findMany) {
    const jidOrFilters = [];
    for (const s of suffixes) {
      jidOrFilters.push({ remoteJid: { contains: s } });
    }
    const waRows = await prisma.whatsAppMessage.findMany({
      where: {
        whatsAppSession: { companyId },
        isHidden: false,
        OR: jidOrFilters,
      },
      orderBy: { timestamp: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        remoteJid: true,
        fromMe: true,
        messageType: true,
        content: true,
        mediaUrl: true,
        mediaType: true,
        status: true,
        timestamp: true,
        isAIResponse: true,
      },
    });

    for (const m of waRows) {
      whatsappMessages.push({
        id: m.id,
        channel: 'WHATSAPP',
        source: 'whatsapp_messages',
        sender: m.fromMe ? (m.isAIResponse ? 'المتجر (AI)' : 'المتجر (موظف)') : 'العميل',
        isFromCustomer: !m.fromMe,
        messageType: m.messageType || 'TEXT',
        content: m.content || (m.mediaUrl ? `[مرفق ${m.mediaType || 'وسائط'}]` : ''),
        mediaUrl: m.mediaUrl || null,
        timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : null,
      });
    }
  }

  // 2) Omnichannel Conversations (Messenger, Facebook, Instagram, Cloud WhatsApp)
  if (includeConversations && prisma.conversation?.findMany) {
    const convOrFilters = [];
    if (customer?.id) convOrFilters.push({ customerId: customer.id });
    if (order?.id && !order.isGuestOrder) {
      convOrFilters.push({ orders: { some: { id: order.id } } });
    }
    if (suffixes.length > 0) {
      convOrFilters.push({
        customer: {
          OR: suffixes.map((s) => ({ phone: { contains: s } })),
        },
      });
    }

    if (convOrFilters.length > 0) {
      const convs = await prisma.conversation.findMany({
        where: {
          companyId,
          OR: convOrFilters,
        },
        orderBy: { lastMessageAt: 'desc' },
        take: 10,
        select: {
          id: true,
          channel: true,
          status: true,
          subject: true,
          lastMessageAt: true,
          messages: {
            orderBy: { createdAt: 'desc' },
            take: safeLimit,
            select: {
              id: true,
              type: true,
              content: true,
              attachments: true,
              isFromCustomer: true,
              channel: true,
              createdAt: true,
            },
          },
        },
      });

      for (const conv of convs) {
        if (!channelMatches(channelUpper, conv.channel)) continue;
        const convCh = String(conv.channel || 'UNKNOWN').toUpperCase();
        for (const msg of conv.messages || []) {
          const item = {
            id: msg.id,
            conversationId: conv.id,
            channel: msg.channel || convCh,
            source: 'conversations',
            sender: msg.isFromCustomer ? 'العميل' : 'المتجر',
            isFromCustomer: Boolean(msg.isFromCustomer),
            messageType: msg.type || 'TEXT',
            content: msg.content || (msg.attachments ? '[مرفق]' : ''),
            timestamp: msg.createdAt ? new Date(msg.createdAt).toISOString() : null,
          };
          if (convCh === 'WHATSAPP') {
            whatsappMessages.push(item);
          } else if (convCh === 'FACEBOOK' || convCh === 'MESSENGER' || convCh === 'INSTAGRAM') {
            messengerMessages.push(item);
          } else {
            otherMessages.push(item);
          }
        }
      }
    }
  }

  // 3) Outbound WhatsApp Notification Logs for this order/phone
  if (includeWhatsapp && prisma.whatsAppNotificationLog?.findMany) {
    const logOrFilters = [];
    if (order?.id && !order.isGuestOrder) logOrFilters.push({ orderId: order.id });
    for (const s of suffixes) {
      logOrFilters.push({ recipientPhone: { contains: s } });
    }
    if (logOrFilters.length > 0) {
      const logs = await prisma.whatsAppNotificationLog.findMany({
        where: {
          companyId,
          OR: logOrFilters,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          orderId: true,
          eventType: true,
          status: true,
          recipientPhone: true,
          content: true,
          sentAt: true,
          deliveredAt: true,
          readAt: true,
          failureReason: true,
          createdAt: true,
        },
      });
      for (const log of logs) {
        notificationLogs.push({
          id: log.id,
          eventType: log.eventType,
          status: log.status,
          recipientPhone: log.recipientPhone,
          content: log.content || '',
          timestamp: (log.sentAt || log.createdAt) ? new Date(log.sentAt || log.createdAt).toISOString() : null,
          failureReason: log.failureReason || null,
        });
      }
    }
  }

  const timeline = [...whatsappMessages, ...messengerMessages, ...otherMessages]
    .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
    .slice(-safeLimit);

  return {
    success: true,
    found: timeline.length > 0 || notificationLogs.length > 0,
    customer: customer
      ? {
          id: customer.id,
          name: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
          phone: customer.phone || effectivePhone || null,
        }
      : effectivePhone
        ? { id: null, name: order?.customerName || '', phone: effectivePhone }
        : null,
    order: order
      ? {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          total: order.total != null ? Number(order.total) : null,
          shipping: order.shipping != null ? Number(order.shipping) : null,
          turboTrackingNumber: order.turboTrackingNumber || null,
          turboShipmentStatus: order.turboShipmentStatus || null,
          turboCaptainName: order.turboCaptainName || null,
          turboReturnReason: order.turboReturnReason || null,
          turboDelayReason: order.turboDelayReason || null,
        }
      : null,
    counts: {
      whatsapp: whatsappMessages.length,
      messenger: messengerMessages.length,
      other: otherMessages.length,
      notifications: notificationLogs.length,
    },
    whatsappMessages: whatsappMessages
      .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
      .slice(-safeLimit),
    messengerMessages: messengerMessages
      .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
      .slice(-safeLimit),
    otherMessages: otherMessages
      .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
      .slice(-safeLimit),
    notificationLogs,
    timeline,
  };
}

module.exports = {
  getCustomerChatHistory,
  normalizeDigits,
  buildPhoneSuffixes,
};
