const TurboService = require('../../services/turboService');
const { getSharedPrismaClient, safeQuery } = require('../../services/sharedDatabase');
const redisCacheService = require('../../services/redisCacheService');
const {
  isTurboConfigError,
  resolveCompanyId,
  resolveAccessibleTurboCompanies,
  entryId,
  isCurrentEntry,
  buildMatchedOrderSummaryMap,
  findMatchedOrderDetail,
} = require('./ticketOrderMatcher');
const { extractVerifiedAgentIdentity, appendAgentSignature } = require('../../utils/agentAttribution');
const {
  loadTurboAccounts,
  openTurboService,
  turboServiceForShipped,
  turboServiceForTicket,
} = require('../../services/turbo/turboAccounts');

const getTurboAccounts = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const companies = await resolveAccessibleTurboCompanies(req);
    const accounts = companies.map(c => ({
      id: entryId(c),
      name: c.name,
      clientCode: c.turboMainClientCode,
      isCurrent: isCurrentEntry(c, currentCompanyId)
    }));
    res.json({ success: true, accounts });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting turbo accounts:', error);
    res.status(500).json({ success: false, error: error.message, accounts: [] });
  }
};

const addTicket = async (req, res) => {
  try {
    const { description, content, type, categoryId, category_id, inquiryTypeId, inquiry_type_id, complaintTypeId, complaint_type_id, code, media, priority, relatedTo, related_to, targetCompanyId } = req.body;
    const activeCompanyId = resolveCompanyId(req);
    const { accounts } = await loadTurboAccounts(getSharedPrismaClient(), activeCompanyId);
    const chosenAccount = accounts.find((account) => account.id === targetCompanyId) || null;
    if (targetCompanyId && targetCompanyId !== activeCompanyId && !chosenAccount) {
      return res.status(403).json({ success: false, error: 'Cross-company ticket creation is not allowed', message: 'لا يمكن إنشاء تذكرة باسم شركة أخرى' });
    }
    const companyId = activeCompanyId;
    if (!companyId) return res.status(400).json({ success: false, error: 'Company ID is required', message: 'يرجى اختيار شركة أولاً' });
    const ticketContent = content || description || '';
    if (!ticketContent.trim()) return res.status(400).json({ success: false, error: 'Content/Description is required', message: 'يرجى كتابة تفاصيل التذكرة' });
    let finalCategoryId = categoryId || category_id;
    if (!finalCategoryId) {
      if (type === 1) finalCategoryId = inquiryTypeId || inquiry_type_id || type;
      else if (type === 2) finalCategoryId = complaintTypeId || complaint_type_id || type;
      else finalCategoryId = type || 3;
    }
    if (!finalCategoryId) return res.status(400).json({ success: false, error: 'Category ID is required', message: 'يرجى اختيار تصنيف التذكرة' });

    const imageFile = req.file || (Array.isArray(req.files) ? (req.files.find(f => /image|media|file|attachment|screenshot/i.test(f.fieldname)) || req.files[0]) : null);
    // A ticket about a parcel goes to the account that shipped it, whatever was picked.
    const turboService = code
      ? await turboServiceForShipped(getSharedPrismaClient(), { companyId, TurboService, codes: [code] })
      : openTurboService(chosenAccount, { companyId, TurboService });
    const result = await turboService.addTicket(ticketContent.trim(), finalCategoryId, code, media, priority, relatedTo || related_to, imageFile);
    if (!result.success) return res.status(400).json({ success: false, error: result.error, message: result.message || result.error });

    // Register the carrier ticket as a local thread so the 15-min sync cron pulls
    // its replies and fires the AGENT_SHIPPING_CARRIER_REPLY notification. Without
    // this the ticket lives only at Turbo and nobody is told when they answer.
    if (result.ticketId) {
      try {
        const ticketThreadService = require('../../services/shipping/ticketThreadService');
        await ticketThreadService.upsertThread({
          companyId,
          providerKey: 'TURBO',
          externalId: String(result.ticketId),
          code: code || null,
          subject: ticketContent.trim().slice(0, 120),
        });
      } catch (threadError) {
        console.warn('[TURBO-TICKET] thread registration failed (non-fatal):', threadError.message);
      }
    }

    res.json({ success: true, data: result, ticketId: result.ticketId, message: result.message });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error adding ticket:', error);
    res.status(400).json({ success: false, error: error.message || 'Failed to add ticket', message: error.message || 'فشل في إضافة التذكرة' });
  }
};

const getInquiriesTypes = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.json({ success: true, data: [] });
    const turboService = new TurboService(null, companyId);
    const result = await turboService.getInquiriesTypes();
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting inquiries types:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({ success: false, error: error.message || 'Failed to get inquiries types', types: [] });
  }
};

const getTickets = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const { page = 1, per_page = 15, status, search, account, category, category_id, categoryId } = req.query;

    let targetCategoryId = category_id || categoryId || null;
    if (!targetCategoryId && category && category !== 'all' && category !== 'unread') {
      const catKey = String(category).toLowerCase().trim();
      if (catKey === 'shipments' || catKey === 'delivery') targetCategoryId = 2;
      else if (catKey === 'finance' || catKey === 'financial') targetCategoryId = 49;
      else if (catKey === 'support' || catKey === 'inquiries' || catKey === 'inquiry') targetCategoryId = 1;
    }

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);

    if (accessibleCompanies.length === 0 && !currentCompanyId) {
      return res.json({
        success: true,
        data: { tickets: [], pagination: { total: 0, page: 1, per_page: 15, pages: 0, total_pages: 0 } },
        tickets: [],
        message: 'يرجى اختيار شركة لعرض التذاكر'
      });
    }

    // Determine target companies to fetch tickets from
    let targetCompanies = [];
    if (account && account !== 'all') {
      targetCompanies = accessibleCompanies.filter(c => entryId(c) === account || String(c.turboMainClientCode) === String(account));
      if (targetCompanies.length === 0 && currentCompanyId) {
        targetCompanies = accessibleCompanies.filter(c => c.id === currentCompanyId);
      }
    } else {
      // Default: fetch all accessible companies
      targetCompanies = accessibleCompanies.length > 0
        ? accessibleCompanies
        : [{ id: currentCompanyId, name: 'الحساب الحالي', turboMainClientCode: null }];
    }

    // 🛡️ clamp: page/per_page تُمرَّر حرفياً لـ API تربو — بدون سقف تبقى ناقل إساءة للمزوّد
    const p = Math.max(1, parseInt(page, 10) || 1);
    const pp = Math.min(50, Math.max(1, parseInt(per_page, 10) || 15));

    let allTickets = [];
    let combinedTotal = 0;
    let maxLastPage = 1;

    const fetchPromises = targetCompanies.map(async (comp) => {
      try {
        const turboService = openTurboService(comp.account, { companyId: comp.id, TurboService });
        const result = await turboService.getTickets(p, pp, { status, search, category_id: targetCategoryId });
        if (result && Array.isArray(result.tickets)) {
          const tagged = result.tickets.map(t => ({
            ...t,
            storeName: comp.name,
            clientCode: comp.turboMainClientCode,
            companyId: comp.id
          }));
          return {
            tickets: tagged,
            total: Number(result.pagination?.total ?? tagged.length),
            lastPage: Number(result.pagination?.lastPage ?? 1)
          };
        }
      } catch (err) {
        console.warn(`⚠️ [TURBO-CONTROLLER] Error fetching tickets for ${comp.name}:`, err.message);
      }
      return { tickets: [], total: 0, lastPage: 1 };
    });

    const results = await Promise.all(fetchPromises);
    results.forEach(r => {
      allTickets.push(...r.tickets);
      combinedTotal += r.total;
      if (r.lastPage > maxLastPage) maxLastPage = r.lastPage;
    });

    // 1. Strict Smart Sorting:
    // a. Active open/in-progress tickets with unread messages come first
    // b. Active open/in-progress tickets come next
    // c. Chronological newest tickets (by Ticket ID & created date) come next so newly created tickets are never buried
    allTickets.sort((a, b) => {
      const isOpenA = a.is_closed !== true && a.status?.value !== 'closed' && a.status !== 'closed';
      const isOpenB = b.is_closed !== true && b.status?.value !== 'closed' && b.status !== 'closed';

      const unreadA = Number(a.un_read_messages_count || a.unread_messages_count || (a.unread ? 1 : 0) || 0);
      const unreadB = Number(b.un_read_messages_count || b.unread_messages_count || (b.unread ? 1 : 0) || 0);

      const activeUnreadA = isOpenA && unreadA > 0;
      const activeUnreadB = isOpenB && unreadB > 0;
      if (activeUnreadA !== activeUnreadB) return activeUnreadA ? -1 : 1;

      if (isOpenA !== isOpenB) return isOpenA ? -1 : 1;

      // Higher ticket ID = newer ticket created in Turbo
      const idA = Number(a.id) || 0;
      const idB = Number(b.id) || 0;
      if (idB !== idA) return idB - idA;

      const timeA = new Date(a.created_at || a.updated_at || 0).getTime();
      const timeB = new Date(b.created_at || b.updated_at || 0).getTime();
      return timeB - timeA;
    });

    // If multi-company and we fetched from >1 company, slice to per_page
    const paginatedTickets = targetCompanies.length > 1
      ? allTickets.slice(0, pp)
      : allTickets;

    // 2. Batch order matching for badges across companies
    try {
      const ticketCodes = new Set();
      paginatedTickets.forEach((t) => {
        if (t.code) ticketCodes.add(String(t.code).trim());
        if (t.related_value) ticketCodes.add(String(t.related_value).trim());
        if (t.related_model?.id) ticketCodes.add(String(t.related_model.id).trim());
      });

      const codesList = Array.from(ticketCodes).filter(Boolean);
      if (codesList.length > 0) {
        const companyIdsFilter = targetCompanies.map(c => c.id);
        const orderMap = await buildMatchedOrderSummaryMap(codesList, companyIdsFilter);

        paginatedTickets.forEach((t) => {
          const code1 = t.code ? String(t.code).trim() : '';
          const code2 = t.related_value ? String(t.related_value).trim() : '';
          const code3 = t.related_model?.id ? String(t.related_model.id).trim() : '';
          const matched = orderMap.get(code1) || orderMap.get(code2) || orderMap.get(code3);
          if (matched) {
            t.matchedOrderSummary = {
              id: matched.id,
              orderNumber: matched.orderNumber,
              status: matched.status,
              customerName: matched.customerName,
              shippingStatus: matched.turboShipmentStatus
            };
          }
        });
      }
    } catch (matchErr) {
      console.warn('⚠️ [TURBO-CONTROLLER] Error matching tickets with orders:', matchErr.message);
    }

    const accountsSummary = accessibleCompanies.map(c => ({
      id: entryId(c),
      name: c.name,
      clientCode: c.turboMainClientCode,
      isCurrent: isCurrentEntry(c, currentCompanyId)
    }));

    res.json({
      success: true,
      data: {
        tickets: paginatedTickets,
        pagination: {
          total: combinedTotal,
          page: p,
          per_page: pp,
          pages: Math.ceil(combinedTotal / pp),
          lastPage: Math.max(maxLastPage, Math.ceil(combinedTotal / pp))
        },
        accounts: accountsSummary
      },
      accounts: accountsSummary,
      tickets: paginatedTickets,
      pagination: {
        total: combinedTotal,
        page: p,
        per_page: pp,
        lastPage: Math.max(maxLastPage, Math.ceil(combinedTotal / pp))
      }
    });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting tickets:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to get tickets',
      message: isConfigError
        ? 'خدمة تذاكر وشات تربو غير مفعلة لهذه الشركة'
        : (error.message || 'فشل في جلب التذاكر من تربو'),
      tickets: [],
      pagination: { total: 0, page: 1, per_page: 15, pages: 0 }
    });
  }
};

const getTicket = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const { id } = req.params;
    const requestedCompanyId = req.query?.companyId || req.headers['x-target-company-id'];

    if (!id) return res.status(400).json({ success: false, error: 'Ticket ID is required' });

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);

    // Build list of companies to search
    const companiesToTry = [];
    if (requestedCompanyId) {
      const found = accessibleCompanies.find(c => c.id === requestedCompanyId);
      if (found) companiesToTry.push(found);
    }
    if (currentCompanyId && !companiesToTry.some(c => c.id === currentCompanyId)) {
      const found = accessibleCompanies.find(c => c.id === currentCompanyId) || { id: currentCompanyId };
      companiesToTry.push(found);
    }
    accessibleCompanies.forEach(c => {
      if (!companiesToTry.some(t => entryId(t) === entryId(c))) companiesToTry.push(c);
    });

    let foundResult = null;
    let foundCompany = null;

    for (const comp of companiesToTry) {
      try {
        const cacheKey = `turbo:ticket:${comp.id}:${id}`;
        const cachedData = await redisCacheService.get(cacheKey).catch(() => null);
        if (cachedData) {
          return res.json({ success: true, data: cachedData, cached: true });
        }

        const turboService = openTurboService(comp.account, { companyId: comp.id, TurboService });
        const result = await turboService.getTicket(id);
        if (result && result.success && result.ticket) {
          foundResult = result;
          foundCompany = comp;
          break;
        }
      } catch {}
    }

    if (!foundResult) {
      return res.status(404).json({
        success: false,
        error: 'التذكرة غير موجودة',
        message: 'عذراً، لم يتم العثور على التذكرة المطلوبة في أي من حسابات Turbo المرتبطة',
        ticket: null
      });
    }

    const ticket = foundResult.ticket || foundResult.data?.ticket || foundResult.data;
    if (ticket && foundCompany) {
      ticket.storeName = foundCompany.name;
      ticket.companyId = foundCompany.id;
      ticket.clientCode = foundCompany.turboMainClientCode;

      // Complete Order details linking
      try {
        const codeCandidates = [
          ticket.code,
          ticket.related_value,
          ticket.related_model?.id,
          String(ticket.id)
        ].filter(Boolean).map(c => String(c).trim());

        const matchedOrder = await findMatchedOrderDetail(codeCandidates, foundCompany.id);
        if (matchedOrder) {
          ticket.matchedOrder = matchedOrder;
        }
      } catch (linkErr) {
        console.warn('⚠️ [TURBO-CONTROLLER] Error attaching matched order to ticket:', linkErr.message);
      }

      // Ensure sender orientation and attribution in messages
      if (Array.isArray(ticket.messages)) {
        const agentId = ticket.agent?.id ? String(ticket.agent.id) : null;
        ticket.messages.forEach((msg) => {
          if (msg.is_client_message === undefined || msg.is_client_message === null) {
            const userId = msg.user?.id ? String(msg.user.id) : null;
            const userName = (msg.user?.name || '').toLowerCase();
            const username = (msg.user?.username || '').toLowerCase();
            const email = (msg.user?.email || '').toLowerCase();
            const isSupport = (agentId && userId === agentId) ||
              username === 'ai_customer_service' ||
              email.includes('algoistic.com') ||
              userName.includes('ai customer') ||
              userName.includes('خدمة العملاء') ||
              userName.includes('الدعم الفني');
            msg.is_client_message = isSupport ? 0 : 1;
          }
        });
      }

      const cacheKey = `turbo:ticket:${foundCompany.id}:${id}`;
      await redisCacheService.set(cacheKey, ticket, 15).catch(() => {});
    }

    res.json({ success: true, data: ticket, ticket });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting ticket:', error);
    const isConfigError = isTurboConfigError(error);
    res.status(isConfigError ? 400 : 500).json({ success: false, error: error.message || 'Failed to get ticket', ticket: null });
  }
};

const getTicketLog = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const { id } = req.params;
    const requestedCompanyId = req.query?.companyId;
    if (!id) return res.status(400).json({ success: false, error: 'Ticket ID is required' });

    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);
    const companiesToTry = [];
    if (requestedCompanyId) {
      const found = accessibleCompanies.find(c => c.id === requestedCompanyId);
      if (found) companiesToTry.push(found);
    }
    if (currentCompanyId && !companiesToTry.some(c => c.id === currentCompanyId)) {
      const found = accessibleCompanies.find(c => c.id === currentCompanyId) || { id: currentCompanyId };
      companiesToTry.push(found);
    }
    accessibleCompanies.forEach(c => {
      if (!companiesToTry.some(t => entryId(t) === entryId(c))) companiesToTry.push(c);
    });

    for (const comp of companiesToTry) {
      try {
        const turboService = openTurboService(comp.account, { companyId: comp.id, TurboService });
        const result = await turboService.getTicketLog(id);
        if (result && result.success && (result.logs?.length > 0 || result.ticket)) {
          return res.json({ success: true, data: result });
        }
      } catch {}
    }

    res.json({ success: true, data: { ticket: null, logs: [] } });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting ticket log:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to get ticket log', ticket: null, logs: [] });
  }
};

const replyToTicket = async (req, res) => {
  try {
    const { id } = req.params;
    const { message, content, companyId: targetCompanyId } = req.body;
    const imageFile = req.file || (Array.isArray(req.files) ? (req.files.find(f => /image|media|file|attachment|screenshot/i.test(f.fieldname)) || req.files[0]) : null);
    if (!id) return res.status(400).json({ success: false, error: 'Ticket ID is required', message: 'معرف التذكرة مطلوب' });

    const agentAttr = extractVerifiedAgentIdentity(req);
    let finalMessage = (message || content || '').trim();
    if (!finalMessage) {
      if (imageFile) {
        finalMessage = 'مرفق صورة / لقطة شاشة';
      } else {
        return res.status(400).json({ success: false, error: 'Message or image is required', message: 'يرجى كتابة رد أو إرفاق صورة' });
      }
    } else if (agentAttr.isAiAgent && agentAttr.agentName) {
      finalMessage = appendAgentSignature(finalMessage, agentAttr.agentName);
    }

    const activeCompanyId = resolveCompanyId(req);
    if (targetCompanyId && targetCompanyId !== activeCompanyId) {
      return res.status(403).json({ success: false, error: 'Cross-company ticket reply is not allowed', message: 'لا يمكن الرد على تذكرة شركة أخرى' });
    }
    const currentCompanyId = targetCompanyId || activeCompanyId;
    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);

    const companiesToTry = [];
    if (currentCompanyId) {
      const found = accessibleCompanies.find(c => c.id === currentCompanyId) || { id: currentCompanyId };
      companiesToTry.push(found);
    }
    accessibleCompanies.forEach(c => {
      if (!companiesToTry.some(t => entryId(t) === entryId(c))) companiesToTry.push(c);
    });

    let imageData = null;
    if (imageFile?.buffer) {
      imageData = {
        buffer: imageFile.buffer,
        originalname: imageFile.originalname || 'screenshot.png',
        mimetype: imageFile.mimetype || 'image/png',
        size: imageFile.size
      };
    }

    let successResult = null;
    let successfulCompanyId = null;
    let lastErrorMessage = null;

    for (const comp of companiesToTry) {
      try {
        const turboService = openTurboService(comp.account, { companyId: comp.id, TurboService });
        const result = await turboService.replyToTicket(id, finalMessage, imageData);
        if (result && result.success) {
          successResult = result;
          successfulCompanyId = comp.id;
          await redisCacheService.del(`turbo:ticket:${comp.id}:${id}`).catch(() => {});
          break;
        } else if (result && !result.success) {
          lastErrorMessage = result.message || result.error;
        }
      } catch (tryErr) {
        lastErrorMessage = tryErr.message;
      }
    }

    if (!successResult) {
      return res.status(400).json({
        success: false,
        error: lastErrorMessage || 'فشل إرسال الرد على التذكرة في Turbo',
        message: lastErrorMessage || 'فشل إرسال الرد على التذكرة في Turbo'
      });
    }

    // Mirror Turbo reply into local CarrierTicket inbox so /shipping/carrier-inbox stays in sync immediately
    if (successfulCompanyId) {
      try {
        const prisma = getSharedPrismaClient();
        const ticketThreadService = require('../../services/shipping/ticketThreadService');
        const thread = await prisma.carrierTicket.findUnique({
          where: {
            companyId_providerKey_externalId: {
              companyId: successfulCompanyId,
              providerKey: 'TURBO',
              externalId: String(id),
            },
          },
          select: { id: true },
        });
        if (thread) {
          const authorName =
            agentAttr.isAiAgent && agentAttr.agentName
              ? `${agentAttr.agentName} (AI)`
              : req.user?.name ||
                [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ').trim() ||
                'المتجر';
          await ticketThreadService.appendMessage(thread.id, {
            companyId: successfulCompanyId,
            direction: 'OUTBOUND',
            externalId: String(successResult?.data?.id || successResult?.id || `turbo-out-${Date.now()}`),
            body: finalMessage,
            authorName,
            sentAt: new Date(),
          });
          await prisma.carrierTicket.update({
            where: { id: thread.id },
            data: { unreadCount: 0, status: 'RESOLVED' },
          });
        }
      } catch (mirrorErr) {
        console.warn('[TURBO-CONTROLLER] Mirror ticket reply to CarrierInbox skipped:', mirrorErr.message);
      }
    }

    res.json({ success: true, data: successResult, message: 'تم إرسال الرد بنجاح' });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error replying to ticket:', error);
    res.status(400).json({ success: false, error: error.message || 'Failed to reply to ticket', message: error.message || 'فشل في إرسال الرد' });
  }
};

// 2026 Resiliency Cache: cache unread counts for 90s to avoid repeated blocking calls to Turbo
const unreadCountsCache = new Map();
const UNREAD_CACHE_TTL_MS = 90 * 1000;

const getUnreadTicketsCount = async (req, res) => {
  try {
    const currentCompanyId = resolveCompanyId(req);
    const accessibleCompanies = await resolveAccessibleTurboCompanies(req);

    // 🛡️ ROOT-CAUSE FIX: لو الشركة غير مفعّلة في تربو، نرجع فوراً بدون إنشاء TurboService أو استعلامات فاشلة
    if (!accessibleCompanies || accessibleCompanies.length === 0) {
      return res.status(200).json({
        success: true,
        data: { counts: { tickets: 0, missions: 0, orders: 0 } },
        counts: { tickets: 0, missions: 0, orders: 0 },
        unconfigured: true,
      });
    }

    const targetCompanies = accessibleCompanies;

    const cacheKey = targetCompanies.map(c => c.id).sort().join(',');
    const cached = unreadCountsCache.get(cacheKey);
    const now = Date.now();

    // Serve from cache if fresh
    if (cached && cached.expiresAt > now) {
      return res.json({
        success: true,
        data: { counts: cached.counts },
        counts: cached.counts,
        fromCache: true
      });
    }

    let totalUnread = 0;
    let totalMissions = 0;
    let totalOrders = 0;

    await Promise.all(targetCompanies.map(async (comp) => {
      try {
        const turboService = openTurboService(comp.account, { companyId: comp.id, TurboService });
        const result = await turboService.getUnreadTicketsCount();
        if (result?.success && result.counts) {
          totalUnread += Number(result.counts.tickets || result.counts.unread || 0);
          totalMissions += Number(result.counts.missions || 0);
          totalOrders += Number(result.counts.orders || 0);
        }
      } catch {}
    }));

    const responseCounts = { tickets: totalUnread, missions: totalMissions, orders: totalOrders };
    unreadCountsCache.set(cacheKey, { counts: responseCounts, expiresAt: now + UNREAD_CACHE_TTL_MS });

    res.json({
      success: true,
      data: { counts: responseCounts },
      counts: responseCounts
    });
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error getting unread tickets count:', error);
    // Graceful fallback: return stale cache or zeros
    const currentCompanyId = resolveCompanyId(req);
    const cached = currentCompanyId ? unreadCountsCache.get(currentCompanyId) : null;
    const fallbackCounts = cached?.counts || { tickets: 0, missions: 0, orders: 0 };
    res.status(200).json({
      success: true,
      data: { counts: fallbackCounts },
      counts: fallbackCounts,
      fallback: true
    });
  }
};

const getTicketStatuses = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.json({ success: true, statuses: [] });
    const turboService = new TurboService(null, companyId);
    const result = await turboService.getTicketStatuses();
    res.json(result);
  } catch (error) {
    if (isTurboConfigError(error)) {
      return res.json({ success: true, statuses: [] });
    }
    console.error('❌ [TURBO-CONTROLLER] Error getting ticket statuses:', error);
    res.status(500).json({ success: false, error: error.message, statuses: [] });
  }
};

const getTicketInstructions = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.json({ success: true, instructions: [] });
    const turboService = new TurboService(null, companyId);
    const result = await turboService.getTicketInstructions();
    res.json(result);
  } catch (error) {
    if (isTurboConfigError(error)) {
      return res.json({ success: true, instructions: [] });
    }
    console.error('❌ [TURBO-CONTROLLER] Error getting ticket instructions:', error);
    res.status(500).json({ success: false, error: error.message, instructions: [] });
  }
};

const getCanCreateTicket = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.json({ success: true, canCreate: false, reason: 'يرجى اختيار شركة أولاً' });
    const turboService = new TurboService(null, companyId);
    const result = await turboService.canCreateTicket();
    res.json(result);
  } catch (error) {
    if (isTurboConfigError(error)) {
      return res.json({ success: true, canCreate: false, reason: 'Turbo not configured' });
    }
    console.error('❌ [TURBO-CONTROLLER] Error checking can-create ticket:', error);
    res.status(500).json({ success: false, error: error.message, canCreate: true });
  }
};

const getTotalOpenTickets = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) return res.json({ success: true, total: 0 });
    const turboService = new TurboService(null, companyId);
    const result = await turboService.getTotalOpenTickets();
    res.json(result);
  } catch (error) {
    if (isTurboConfigError(error)) {
      return res.json({ success: true, total: 0 });
    }
    console.error('❌ [TURBO-CONTROLLER] Error getting total open tickets:', error);
    res.status(500).json({ success: false, error: error.message, total: 0 });
  }
};

const rateTicket = async (req, res) => {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    const { rate } = req.body;
    if (!companyId) return res.status(400).json({ success: false, error: 'Company ID is required', message: 'يرجى اختيار شركة أولاً' });
    if (!id) return res.status(400).json({ success: false, error: 'Ticket ID is required' });
    if (!rate || Number(rate) < 1 || Number(rate) > 5) {
      return res.status(400).json({ success: false, error: 'Rate must be a number between 1 and 5' });
    }
    const turboService = await turboServiceForTicket(getSharedPrismaClient(), { companyId, TurboService, ticketId: id });
    const result = await turboService.rateTicket(id, Number(rate));
    res.json(result);
  } catch (error) {
    console.error('❌ [TURBO-CONTROLLER] Error rating ticket:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = {
  addTicket,
  getInquiriesTypes,
  getTickets,
  getTicket,
  getTicketLog,
  replyToTicket,
  getUnreadTicketsCount,
  getTicketStatuses,
  getTicketInstructions,
  getCanCreateTicket,
  getTotalOpenTickets,
  rateTicket,
  getTurboAccounts,
};
