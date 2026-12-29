/**
 * unifiedInboxController.js
 * وحدة التحكم الموحدة لصندوق الوارد - تجمع المحادثات من جميع المنصات
 * (Facebook, Instagram, WhatsApp, Telegram) في واجهة واحدة
 */

const { getSharedPrismaClient, executeWithRetry } = require('../services/sharedDatabase');
const { proxyFacebookMediaDeep, proxyMessageMediaUrl } = require('../utils/facebookMediaProxy');

const tryParseJSON = (val) => {
  if (typeof val === 'object') return val;
  try { return JSON.parse(val); } catch { return null; }
};

/**
 * بعض معاينات واتساب القديمة اتخزنت كـ payload خام من ميتا (رسايل unsupported
 * زي ألبوم الصور). بنستبدلها بنص مفهوم بدل ما JSON يظهر في قائمة المحادثات.
 */
const sanitizeWhatsAppPreview = (preview) => {
  const text = String(preview || '');
  if (text.startsWith('{"from"') && text.includes('"unsupported"')) {
    return 'رسالة غير مدعومة';
  }
  return text;
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🧩 Wave-1 shared helpers (thread cards, tenant-scoped WhatsApp access, socket)
// ═══════════════════════════════════════════════════════════════════════════════

// Conversation-backed inbox channels. WhatsApp threads are served from
// WhatsAppContact, so shadow Conversation rows with channel='WHATSAPP' must not
// be merged into the unified list (they would duplicate every WhatsApp thread).
const CONVERSATION_CARD_CHANNELS = ['FACEBOOK', 'INSTAGRAM', 'TELEGRAM'];
const INBOX_PLATFORM_TO_CHANNEL = {
    facebook: 'FACEBOOK',
    instagram: 'INSTAGRAM',
    whatsapp: 'WHATSAPP',
    telegram: 'TELEGRAM'
};
const CONVERSATION_STATUS_INPUT_MAP = {
    active: 'ACTIVE',
    open: 'ACTIVE',
    pending: 'PENDING',
    resolved: 'RESOLVED',
    done: 'RESOLVED',
    closed: 'CLOSED'
};

const parseJsonObject = (value) => {
    if (!value) return {};
    if (typeof value === 'object') return value;
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
        return {};
    }
};

// Additive socket fan-out; never blocks or fails the HTTP request.
const emitCompanyEvent = (companyId, eventName, payload) => {
    try {
        const socketService = require('../services/socketService');
        if (socketService && typeof socketService.emitToCompany === 'function') {
            socketService.emitToCompany(companyId, eventName, payload);
        }
    } catch (e) {
        // Sockets are an additive enhancement; the API must stay functional.
    }
};

// WhatsAppContact has no companyId column: ownership is resolved through the
// parent WhatsAppSession, which is the tenant anchor.
const findWhatsAppContactForCompany = (prisma, contactId, companyId, args = {}) =>
    prisma.whatsAppContact.findFirst({
        where: { id: contactId, whatsAppSession: { companyId } },
        ...args
    });

const conversationCardInclude = {
    customer: {
        select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            avatar: true,
            facebookId: true,
            orders: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { orderNumber: true, status: true }
            },
            _count: { select: { orders: true } }
        }
    },
    user: {
        select: { id: true, firstName: true, lastName: true, avatar: true }
    },
    messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { content: true, type: true, isFromCustomer: true, isRead: true, createdAt: true }
    }
};

const whatsAppContactCardSelect = {
    id: true,
    sessionId: true,
    jid: true,
    phoneNumber: true,
    name: true,
    pushName: true,
    profilePicUrl: true,
    isGroup: true,
    category: true,
    unreadCount: true,
    lastMessageAt: true,
    lastMessagePreview: true,
    isPinned: true,
    isMuted: true,
    whatsAppSession: {
        select: { name: true, phoneNumber: true }
    },
    customer: {
        select: {
            id: true,
            firstName: true,
            lastName: true,
            status: true,
            conversations: {
                where: {
                    channel: 'WHATSAPP',
                    status: { in: ['ACTIVE', 'PENDING'] }
                },
                select: { id: true, aiEnabled: true },
                take: 1
            },
            orders: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { orderNumber: true, status: true }
            },
            _count: { select: { orders: true } }
        }
    }
};

const normalizeConversationCard = (conv) => {
    const lastMsg = conv.messages?.[0];
    const metadata = parseJsonObject(conv.metadata);

    return {
        id: conv.id,
        platform: conv.channel?.toLowerCase() || 'facebook',
        platformIcon: getPlatformIcon(conv.channel),
        contactName: conv.customer
            ? `${conv.customer.firstName || ''} ${conv.customer.lastName || ''}`.trim()
            : 'Unknown',
        contactAvatar: conv.customer?.avatar || null,
        contactId: conv.customerId,
        contactEmail: conv.customer?.email || null,
        contactPhone: conv.customer?.phone || null,
        lastMessage: sanitizeWhatsAppPreview(lastMsg?.content || conv.lastMessagePreview || ''),
        lastMessageType: lastMsg?.type || 'TEXT',
        lastMessageTime: conv.lastMessageAt || conv.updatedAt,
        lastMessageIsFromCustomer: lastMsg?.isFromCustomer ?? conv.lastMessageIsFromCustomer,
        unreadCount: conv.unreadCount || 0,
        status: conv.status?.toLowerCase() || 'active',
        assignedTo: conv.user ? {
            id: conv.user.id,
            name: `${conv.user.firstName || ''} ${conv.user.lastName || ''}`.trim(),
            avatar: conv.user.avatar
        } : null,
        isPinned: conv.isPinned || false,
        isMuted: false,
        tags: conv.tags ? conv.tags.split(',').map(t => t.trim()) : [],
        aiEnabled: conv.aiEnabled !== false,
        lastOrderNumber: conv.customer?.orders?.[0]?.orderNumber || null,
        lastOrderStatus: conv.customer?.orders?.[0]?.status || null,
        totalOrders: conv.customer?._count?.orders || 0,
        metadata: {
            pageId: metadata.pageId,
            pageName: metadata.pageName,
            conversationId: conv.id,
            channel: conv.channel
        }
    };
};

const normalizeWhatsAppContactCard = (contact) => ({
    id: `wa_${contact.id}`,
    platform: 'whatsapp',
    platformIcon: '📱',
    contactName: contact.name || contact.pushName || contact.phoneNumber,
    contactAvatar: contact.profilePicUrl || null,
    contactId: contact.customer?.id || contact.id,
    contactEmail: null,
    contactPhone: contact.phoneNumber,
    lastMessage: sanitizeWhatsAppPreview(contact.lastMessagePreview),
    lastMessageType: 'TEXT',
    lastMessageTime: contact.lastMessageAt,
    lastMessageIsFromCustomer: contact.lastMessageIsFromMe !== undefined ? !contact.lastMessageIsFromMe : true,
    unreadCount: contact.unreadCount || 0,
    status: 'active',
    assignedTo: null,
    isPinned: contact.isPinned,
    isMuted: contact.isMuted,
    tags: [],
    aiEnabled: contact.customer?.conversations?.[0]?.aiEnabled !== false,
    lastOrderNumber: contact.customer?.orders?.[0]?.orderNumber || null,
    lastOrderStatus: contact.customer?.orders?.[0]?.status || null,
    totalOrders: contact.customer?._count?.orders || 0,
    metadata: {
        sessionId: contact.sessionId,
        jid: contact.jid,
        sessionName: contact.whatsAppSession?.name,
        isGroup: contact.isGroup,
        category: contact.category,
        channel: 'WHATSAPP'
    }
});

// Resolve a unified thread id (`cuid` for Conversation rows, `wa_<id>` for
// WhatsApp contacts) scoped to the caller's company. Returns null when the
// thread does not exist for that tenant (caller responds 404).
const resolveUnifiedThread = async (prisma, companyId, id) => {
    if (!id || typeof id !== 'string') return null;

    if (id.startsWith('wa_')) {
        const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
            select: { id: true, sessionId: true, jid: true, customerId: true, isPinned: true }
        });
        return contact ? { type: 'whatsapp', contact } : null;
    }

    const conversation = await prisma.conversation.findFirst({
        where: { id, companyId },
        select: { id: true, channel: true, metadata: true, assignedUserId: true }
    });
    return conversation ? { type: 'conversation', conversation } : null;
};

const applyMessageMetadataUpdate = async (prisma, thread, messageId, updater) => {
    if (thread.type === 'whatsapp') {
        const message = await prisma.whatsAppMessage.findFirst({
            where: {
                id: messageId,
                sessionId: thread.contact.sessionId,
                remoteJid: thread.contact.jid
            },
            select: { id: true, metadata: true }
        });
        if (!message) return null;

        const metadata = parseJsonObject(message.metadata);
        if (updater(metadata) === false) return null;

        await prisma.whatsAppMessage.update({
            where: { id: message.id },
            data: { metadata: JSON.stringify(metadata) }
        });
        return metadata;
    }

    const message = await prisma.message.findFirst({
        where: { id: messageId, conversationId: thread.conversation.id },
        select: { id: true, metadata: true }
    });
    if (!message) return null;

    const metadata = parseJsonObject(message.metadata);
    if (updater(metadata) === false) return null;

    await prisma.message.update({
        where: { id: message.id },
        data: { metadata: JSON.stringify(metadata) }
    });
    return metadata;
};

// ═══════════════════════════════════════════════════════════════════════════════
// 📋 جلب جميع المحادثات الموحدة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get unified conversations from all platforms
 * GET /api/v1/unified-inbox/conversations
 */
const getUnifiedConversations = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const {
            page = 1,
            limit = 30,
            platform,      // 'all' | 'facebook' | 'instagram' | 'whatsapp' | 'telegram'
            search,
            status,        // 'active' | 'pending' | 'resolved' | 'closed'
            unreadOnly,
            tab,           // 'all' | 'unreplied' | 'done' | 'main' | 'general' | 'requests' | 'spam' (legacy)
            folder,        // 'all' | 'unread' | 'unreplied' | 'done' | 'pinned' (canonical)
            sortBy = 'lastMessageAt',
            sortOrder = 'desc',
            isPinned         // 'true' | undefined
        } = req.query;

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const take = parseInt(limit);
        const folderParam = typeof folder === 'string' ? folder.toLowerCase() : '';

        // ──────────────────────────────────────────────────────────
        // 1. Fetch Facebook/Messenger conversations (from Conversation model)
        // ──────────────────────────────────────────────────────────
        const fbWhere = { companyId };
        const selectedPlatforms = platform ? platform.toUpperCase().split(',') : [];
        const hasAll = selectedPlatforms.length === 0 || selectedPlatforms.includes('ALL');

        if (hasAll) {
            // WhatsApp is served from WhatsAppContact below; shadow Conversation
            // rows with channel='WHATSAPP' are excluded to avoid duplicate threads.
            fbWhere.channel = { in: ['FACEBOOK', 'INSTAGRAM', 'TELEGRAM', 'WEBSITE', 'TEST'] };
        } else {
            const nonWaSelected = selectedPlatforms.filter(p => p !== 'WHATSAPP');
            if (nonWaSelected.length > 0) {
                fbWhere.channel = { in: nonWaSelected };
            } else {
                fbWhere.id = 'none'; // Force no match
            }
        }

        const isDoneScope = folderParam === 'done' || tab === 'done';

        if (status) {
            const statusMap = {
                'active': 'ACTIVE',
                'pending': 'PENDING',
                'resolved': 'RESOLVED',
                'closed': 'CLOSED'
            };
            fbWhere.status = statusMap[status.toLowerCase()] || status.toUpperCase();
        } else if (isDoneScope) {
            fbWhere.status = { in: ['RESOLVED', 'CLOSED'] };
        } else {
            fbWhere.status = { in: ['ACTIVE', 'PENDING'] };
        }

        // Handle tab-based filtering (legacy; kept for back-compat)
        if (tab && tab !== 'all') {
            const tabMap = {
                'done': { status: { in: ['RESOLVED', 'CLOSED'] } },
                'unreplied': { lastMessageIsFromCustomer: true },
                'main': {
                    status: { in: ['ACTIVE', 'OPEN', 'PENDING'] },
                    metadata: { contains: '"tab":"main"' }
                },
                'general': {
                    status: { in: ['ACTIVE', 'OPEN', 'PENDING'] },
                    metadata: { contains: '"tab":"general"' }
                },
                'requests': {
                    status: { in: ['ACTIVE', 'OPEN', 'PENDING'] },
                    metadata: { contains: '"tab":"requests"' }
                },
                'spam': {
                    status: { in: ['ACTIVE', 'OPEN', 'PENDING'] },
                    metadata: { contains: '"tab":"spam"' }
                }
            };
            const tabFilter = tabMap[tab];
            if (tabFilter) {
                Object.assign(fbWhere, tabFilter);
            }
        }

        // Canonical folder mapping (wave-1 contract). WA follows the same folder
        // semantics on WhatsAppContact (no status column: done is Conversation-only).
        let waFolderFilter = null;
        if (folderParam === 'unread') {
            fbWhere.unreadCount = { gt: 0 };
            waFolderFilter = { unreadCount: { gt: 0 } };
        } else if (folderParam === 'unreplied') {
            fbWhere.lastMessageIsFromCustomer = true;
            waFolderFilter = { lastMessageIsFromMe: false };
        } else if (folderParam === 'done') {
            fbWhere.status = { in: ['RESOLVED', 'CLOSED'] };
        } else if (folderParam === 'pinned') {
            fbWhere.isPinned = true;
            waFolderFilter = { isPinned: true };
        }

        if (unreadOnly === 'true') {
            // Unread = stored unread counter only (see audit P0-14; the previous
            // `lastMessageIsFromCustomer` guard hid unread threads whose last
            // message was outbound).
            fbWhere.unreadCount = { gt: 0 };
            waFolderFilter = { ...(waFolderFilter || {}), unreadCount: { gt: 0 } };
        }

        if (isPinned === 'true') {
            fbWhere.isPinned = true;
        }

        if (search) {
            fbWhere.OR = [
                { lastMessagePreview: { contains: search } },
                { customer: { firstName: { contains: search } } },
                { customer: { lastName: { contains: search } } },
                { customer: { email: { contains: search } } },
                { customer: { phone: { contains: search } } },
                // 🔍 Allow searching by order number
                { customer: { orders: { some: { orderNumber: { contains: search } } } } }
            ];
        }

        const prisma = getSharedPrismaClient();

        // A merged page can come from either source, so each is read from its start up to the end
        // of the page and the page is cut after the merge. Skipping in one source only repeated the
        // newest WhatsApp threads on every page and never reached the older ones.
        const isMerged = hasAll || (selectedPlatforms.includes('WHATSAPP') && selectedPlatforms.length > 1);
        const sourceSkip = isMerged ? 0 : skip;
        const sourceTake = isMerged ? skip + take : take;

        // Run conversations query and count in parallel
        const [conversations, totalCount] = await Promise.all([
            executeWithRetry(async () => {
                return await prisma.conversation.findMany({
                    where: fbWhere,
                    include: conversationCardInclude,
                    orderBy: { [sortBy]: sortOrder },
                    skip: sourceSkip,
                    take: sourceTake
                });
            }, 3),
            executeWithRetry(async () => {
                return await prisma.conversation.count({ where: fbWhere });
            }, 3)
        ]);

        // ──────────────────────────────────────────────────────────
        // 2. Also fetch WhatsApp contacts if platform includes whatsapp
        // ──────────────────────────────────────────────────────────
        let whatsappContacts = [];
        let waContactTotal = 0;
        let waSessionIds = null;
        const warnings = [];
        // "done" is a Conversation-only folder (WhatsAppContact has no status).
        const shouldFetchWhatsApp = (hasAll || selectedPlatforms.includes('WHATSAPP')) && !isDoneScope;
        const isWhatsAppOnly = !hasAll && selectedPlatforms.includes('WHATSAPP') && selectedPlatforms.length === 1;

        if (shouldFetchWhatsApp) {
            try {
                waSessionIds = (await prisma.whatsAppSession.findMany({
                    where: { companyId },
                    select: { id: true }
                })).map(s => s.id);

                if (waSessionIds.length > 0) {
                    const waWhere = {
                        sessionId: { in: waSessionIds },
                        isArchived: false,
                        totalMessages: { gt: 0 }
                    };

                    if (waFolderFilter) {
                        Object.assign(waWhere, waFolderFilter);
                    }

                    if (isPinned === 'true') {
                        waWhere.isPinned = true;
                    }

                    if (search) {
                        waWhere.OR = [
                            { name: { contains: search } },
                            { pushName: { contains: search } },
                            { phoneNumber: { contains: search } },
                            // 🔍 Allow searching by order number in WhatsApp
                            { customer: { orders: { some: { orderNumber: { contains: search } } } } }
                        ];
                    }

                    const [waRows, waCount] = await Promise.all([
                        prisma.whatsAppContact.findMany({
                            where: waWhere,
                            // Pinned first only where nothing is merged: the merge sorts by time.
                            orderBy: isMerged
                                ? { lastMessageAt: 'desc' }
                                : [{ isPinned: 'desc' }, { lastMessageAt: 'desc' }],
                            skip: sourceSkip,
                            take: sourceTake,
                            select: whatsAppContactCardSelect
                        }),
                        prisma.whatsAppContact.count({ where: waWhere })
                    ]);

                    whatsappContacts = waRows;
                    waContactTotal = waCount;
                }
            } catch (waErr) {
                console.error('⚠️ [UNIFIED] Error fetching WhatsApp contacts:', waErr.message);
                warnings.push({ platform: 'whatsapp', message: 'تعذر تحميل محادثات واتساب، قد تكون بعض المحادثات غير مكتملة' });
            }
        }

        // ──────────────────────────────────────────────────────────
        // 3. Normalize all conversations into unified format
        // ──────────────────────────────────────────────────────────
        const normalizedConversations = conversations.map(normalizeConversationCard);
        const normalizedWhatsApp = whatsappContacts.map(normalizeWhatsAppContactCard);

        // Merge and sort all conversations
        let allConversations;
        if (isWhatsAppOnly) {
            allConversations = normalizedWhatsApp;
        } else if (!hasAll && !selectedPlatforms.includes('WHATSAPP')) {
            allConversations = normalizedConversations;
        } else {
            // Merge all, sort by lastMessageTime
            allConversations = [...normalizedConversations, ...normalizedWhatsApp]
                .sort((a, b) => {
                    const dateA = new Date(a.lastMessageTime || 0);
                    const dateB = new Date(b.lastMessageTime || 0);
                    return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
                })
                .slice(skip, skip + take);
        }

        // ──────────────────────────────────────────────────────────
        // 4. Get platform counts
        // WhatsApp count comes from WhatsAppContact (actual data source), not Conversation
        // ──────────────────────────────────────────────────────────
        if (!waSessionIds) {
            waSessionIds = (await prisma.whatsAppSession.findMany({ where: { companyId }, select: { id: true } })).map(s => s.id);
        }

        const [fbCount, igCount, waCountRaw, tgCount, unrepliedCount] = await Promise.all([
            prisma.conversation.count({ where: { companyId, channel: 'FACEBOOK', status: { in: ['ACTIVE', 'PENDING'] } } }),
            prisma.conversation.count({ where: { companyId, channel: 'INSTAGRAM', status: { in: ['ACTIVE', 'PENDING'] } } }),
            waSessionIds.length > 0
                ? prisma.whatsAppContact.count({ where: { sessionId: { in: waSessionIds }, isArchived: false } })
                : Promise.resolve(0),
            prisma.conversation.count({ where: { companyId, channel: 'TELEGRAM', status: { in: ['ACTIVE', 'PENDING'] } } }),
            prisma.conversation.count({
                where: {
                    companyId,
                    // Shadow WHATSAPP conversations are excluded (WA is counted from
                    // WhatsAppContact) so the unreplied badge is not double-counted.
                    channel: { in: ['FACEBOOK', 'INSTAGRAM', 'TELEGRAM'] },
                    status: { in: ['ACTIVE', 'PENDING'] },
                    lastMessageIsFromCustomer: true
                }
            })
        ]);
        const waCount = waCountRaw;

        // Real merged total (previous code summed the page-limited WA rows).
        const total = isWhatsAppOnly
            ? waContactTotal
            : (!hasAll && !selectedPlatforms.includes('WHATSAPP'))
                ? totalCount
                : totalCount + waContactTotal;
        const totalPages = Math.ceil(total / take);

        res.json({
            success: true,
            data: allConversations,
            warnings: warnings.length > 0 ? warnings : undefined,
            pagination: {
                total,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages
            },
            counts: {
                all: fbCount + igCount + waCount + tgCount,
                facebook: fbCount,
                instagram: igCount,
                whatsapp: waCount,
                telegram: tgCount,
                unreplied: unrepliedCount
            }
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting unified conversations:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🗂️ عدادات المجلدات (Folder counts)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get per-folder / per-channel inbox counts
 * GET /api/v1/unified-inbox/folders/counts
 */
const getFolderCounts = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const prisma = getSharedPrismaClient();
        const activeStatus = { in: ['ACTIVE', 'PENDING'] };
        const conversationChannels = { in: CONVERSATION_CARD_CHANNELS };

        const waSessionIds = (await prisma.whatsAppSession.findMany({
            where: { companyId },
            select: { id: true }
        })).map(s => s.id);

        const [
            facebook,
            instagram,
            telegram,
            conversationUnread,
            conversationUnreplied,
            done,
            conversationPinned
        ] = await Promise.all([
            prisma.conversation.count({ where: { companyId, channel: 'FACEBOOK', status: activeStatus } }),
            prisma.conversation.count({ where: { companyId, channel: 'INSTAGRAM', status: activeStatus } }),
            prisma.conversation.count({ where: { companyId, channel: 'TELEGRAM', status: activeStatus } }),
            prisma.conversation.aggregate({
                where: { companyId, channel: conversationChannels, status: activeStatus, unreadCount: { gt: 0 } },
                _sum: { unreadCount: true }
            }),
            prisma.conversation.count({
                where: { companyId, channel: conversationChannels, status: activeStatus, lastMessageIsFromCustomer: true }
            }),
            prisma.conversation.count({
                where: { companyId, channel: conversationChannels, status: { in: ['RESOLVED', 'CLOSED'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: conversationChannels, status: activeStatus, isPinned: true }
            })
        ]);

        let whatsapp = 0;
        let whatsappUnread = 0;
        let whatsappUnreplied = 0;
        let whatsappPinned = 0;

        if (waSessionIds.length > 0) {
            const waBase = { sessionId: { in: waSessionIds }, isArchived: false };
            const [waAll, waUnreadAgg, waUnreplied, waPinned] = await Promise.all([
                prisma.whatsAppContact.count({ where: waBase }),
                prisma.whatsAppContact.aggregate({
                    where: { ...waBase, unreadCount: { gt: 0 } },
                    _sum: { unreadCount: true }
                }),
                prisma.whatsAppContact.count({ where: { ...waBase, lastMessageIsFromMe: false } }),
                prisma.whatsAppContact.count({ where: { ...waBase, isPinned: true } })
            ]);
            whatsapp = waAll;
            whatsappUnread = waUnreadAgg?._sum?.unreadCount || 0;
            whatsappUnreplied = waUnreplied;
            whatsappPinned = waPinned;
        }

        const conversationUnreadTotal = conversationUnread?._sum?.unreadCount || 0;

        res.json({
            success: true,
            data: {
                all: facebook + instagram + telegram + whatsapp,
                unread: conversationUnreadTotal + whatsappUnread,
                unreplied: conversationUnreplied + whatsappUnreplied,
                done,
                pinned: conversationPinned + whatsappPinned,
                facebook,
                instagram,
                whatsapp,
                telegram
            }
        });
    } catch (error) {
        console.error('❌ [UNIFIED] Error getting folder counts:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🧵 محادثة واحدة (Thread card — deep links / refresh)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get a single unified conversation (supports `wa_<contactId>` ids)
 * GET /api/v1/unified-inbox/conversations/:id
 */
const getConversationById = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const prisma = getSharedPrismaClient();

        if (id.startsWith('wa_')) {
            const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
                select: whatsAppContactCardSelect
            });
            if (!contact) {
                return res.status(404).json({ success: false, message: 'Conversation not found' });
            }
            return res.json({ success: true, data: normalizeWhatsAppContactCard(contact) });
        }

        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId },
            include: conversationCardInclude
        });
        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        return res.json({ success: true, data: normalizeConversationCard(conversation) });
    } catch (error) {
        console.error('❌ [UNIFIED] Error getting conversation:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ✅ تعليم المحادثات كمقروءة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Mark a single conversation as read
 * POST /api/v1/unified-inbox/conversations/:id/read
 */
const markConversationRead = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const prisma = getSharedPrismaClient();

        if (id.startsWith('wa_')) {
            const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
                select: { id: true }
            });
            if (!contact) {
                return res.status(404).json({ success: false, message: 'Conversation not found' });
            }

            await prisma.whatsAppContact.update({
                where: { id: contact.id },
                data: { unreadCount: 0 }
            });

            emitCompanyEvent(companyId, 'conversation:read', {
                conversationId: id,
                platform: 'whatsapp',
                unreadCount: 0
            });

            return res.json({ success: true, data: { unreadCount: 0 } });
        }

        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId },
            select: { id: true, channel: true }
        });
        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        await Promise.all([
            prisma.conversation.update({
                where: { id },
                data: { unreadCount: 0, isRead: true }
            }),
            prisma.message.updateMany({
                where: { conversationId: id, isFromCustomer: true, isRead: false },
                data: { isRead: true, readAt: new Date() }
            })
        ]);

        emitCompanyEvent(companyId, 'conversation:read', {
            conversationId: id,
            platform: conversation.channel?.toLowerCase(),
            unreadCount: 0
        });

        return res.json({ success: true, data: { unreadCount: 0 } });
    } catch (error) {
        console.error('❌ [UNIFIED] Error marking conversation as read:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Mark everything in the current scope as read
 * POST /api/v1/unified-inbox/conversations/read-all
 */
const markAllConversationsRead = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const body = req.body || {};
        const platformKey = String(body.platform || 'all').toLowerCase();
        const validPlatforms = ['all', 'facebook', 'instagram', 'whatsapp', 'telegram'];
        if (!validPlatforms.includes(platformKey)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_PLATFORM',
                message: `Unsupported platform: ${body.platform}`
            });
        }

        const prisma = getSharedPrismaClient();
        const activeStatus = { in: ['ACTIVE', 'PENDING'] };
        const channel = INBOX_PLATFORM_TO_CHANNEL[platformKey] || null;
        const wantConversations = platformKey !== 'whatsapp';
        const wantWhatsApp = platformKey === 'all' || platformKey === 'whatsapp';

        const conversationChannel = platformKey === 'all'
            ? { in: CONVERSATION_CARD_CHANNELS }
            : channel;

        let conversationUpdated = 0;
        let whatsAppUpdated = 0;

        const operations = [];

        if (wantConversations) {
            operations.push(
                prisma.conversation.updateMany({
                    where: { companyId, channel: conversationChannel, status: activeStatus, unreadCount: { gt: 0 } },
                    data: { unreadCount: 0, isRead: true }
                }).then(result => {
                    conversationUpdated = result?.count || 0;
                })
            );

            operations.push(
                prisma.message.updateMany({
                    where: {
                        isFromCustomer: true,
                        isRead: false,
                        conversation: { companyId, channel: conversationChannel, status: activeStatus }
                    },
                    data: { isRead: true, readAt: new Date() }
                })
            );
        }

        if (wantWhatsApp) {
            operations.push((async () => {
                const waSessionIds = (await prisma.whatsAppSession.findMany({
                    where: { companyId },
                    select: { id: true }
                })).map(s => s.id);

                if (waSessionIds.length === 0) return;

                const result = await prisma.whatsAppContact.updateMany({
                    where: {
                        sessionId: { in: waSessionIds },
                        isArchived: false,
                        unreadCount: { gt: 0 }
                    },
                    data: { unreadCount: 0 }
                });
                whatsAppUpdated = result?.count || 0;
            })());
        }

        await Promise.all(operations);

        const updated = conversationUpdated + whatsAppUpdated;
        emitCompanyEvent(companyId, 'conversation:read', {
            platform: platformKey,
            scope: 'all',
            updated
        });

        return res.json({ success: true, data: { updated } });
    } catch (error) {
        console.error('❌ [UNIFIED] Error marking all conversations as read:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 💬 جلب رسائل محادثة موحدة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Shared helper: query standard Conversation+Message model
 */
async function getStandardConversationMessages(req, res, companyId, id, skip, take) {
    try {
        const prisma = getSharedPrismaClient();
        const { page = 1, limit = 50 } = req.query;

        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId },
            select: { id: true, channel: true, customerId: true }
        });

        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        const [messages, total] = await Promise.all([
            prisma.message.findMany({
                where: { conversationId: id },
                orderBy: { createdAt: 'desc' },
                skip,
                take,
                select: {
                    id: true,
                    content: true,
                    type: true,
                    isFromCustomer: true,
                    isRead: true,
                    readAt: true,
                    attachments: true,
                    metadata: true,
                    createdAt: true,
                    senderId: true,
                    user: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            avatar: true
                        }
                    }
                }
            }),
            prisma.message.count({ where: { conversationId: id } })
        ]);

        const normalizedMessages = messages.map(msg => {
            let attachments = [];
            try { attachments = msg.attachments ? JSON.parse(msg.attachments) : []; } catch (e) { }
            let metadata = {};
            try { metadata = msg.metadata ? JSON.parse(msg.metadata) : {}; } catch (e) { }

            const replyTo = metadata.replyTo;
            const quotedMessage = replyTo ? {
                id: replyTo.messageId || metadata.replyToResolvedMessageId || null,
                content: replyTo.content || '',
                senderName: replyTo.senderName || '',
                type: replyTo.type || 'text',
                imageUrl: replyTo.imageUrl || null,
                mediaUrl: replyTo.mediaUrl || null
            } : null;

            const normalizedAttachments = Array.isArray(attachments)
                ? attachments.map((att, idx) => ({
                    ...att,
                    attachmentIndex: idx,
                    url: att.url || att.payload?.url || att.image_data?.url || att.file_url || null,
                    type: att.type || (att.image_data ? 'image' : 'file')
                }))
                : [];

            const proxiedAttachments = proxyFacebookMediaDeep(normalizedAttachments, { messageId: msg.id });
            const rawMediaUrl = normalizedAttachments[0]?.url || attachments[0]?.url || metadata.attachmentUrl || null;
            const proxiedMediaUrl = proxiedAttachments[0]?.url || proxyMessageMediaUrl(msg.id, rawMediaUrl);
            const proxiedContent = proxyMessageMediaUrl(msg.id, msg.content || '');

            return {
                id: msg.id,
                platform: conversation.channel?.toLowerCase() || 'facebook',
                content: proxiedContent,
                type: msg.type?.toLowerCase() || 'text',
                isFromCustomer: msg.isFromCustomer,
                timestamp: msg.createdAt,
                status: msg.isRead ? 'read' : 'delivered',
                attachments: proxiedAttachments,
                mediaUrl: proxiedMediaUrl,
                mediaType: normalizedAttachments[0]?.type || attachments[0]?.type || metadata.attachmentType || null,
                mediaFileName: attachments[0]?.name || null,
                quotedMessage: quotedMessage,
                isStarred: metadata.isStarred === true,
                reactions: metadata.reactions || undefined,
                isAIResponse: metadata.isAIResponse || (!msg.isFromCustomer && !msg.senderId) || false,
                sender: msg.isFromCustomer ? 'customer' : (msg.senderId && msg.user ? `${msg.user.firstName} ${msg.user.lastName}`.trim() : (metadata.isAIResponse || !msg.senderId ? 'ai' : 'agent')),
                senderAvatar: msg.user?.avatar || null,
                interactiveData: null
            };
        }).reverse();

        return res.json({
            success: true,
            data: normalizedMessages,
            pagination: {
                total,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages: Math.ceil(total / take)
            }
        });
    } catch (error) {
        console.error('❌ [UNIFIED] Error getting standard messages:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
}

/**
 * Get messages for a unified conversation
 * GET /api/v1/unified-inbox/conversations/:id/messages
 */
const getConversationMessages = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const { page = 1, limit = 50, platform } = req.query;
        const skip = (parseInt(page) - 1) * parseInt(limit);
        const take = parseInt(limit);
        const prisma = getSharedPrismaClient();

        // Determine platform type from ID prefix or explicit parameter
        const isWhatsAppContact = id.startsWith('wa_') || platform === 'whatsapp';

        if (isWhatsAppContact) {
            // WhatsApp messages - use WhatsAppMessage model
            const contactId = id.replace('wa_', '');
            let { sessionId, jid } = req.query;

            // Resolve the target thread from the contact when possible (never trust
            // arbitrary client sessionId/jid for `wa_` ids — tenant + thread scoped).
            if (id.startsWith('wa_')) {
                const contact = await findWhatsAppContactForCompany(prisma, contactId, companyId, {
                    select: { id: true, sessionId: true, jid: true }
                });
                if (contact) {
                    sessionId = contact.sessionId;
                    jid = contact.jid;
                } else if (!sessionId || !jid) {
                    return res.status(404).json({ success: false, message: 'Conversation not found' });
                }
            }

            if (!sessionId || !jid) {
                // Fall through to standard Conversation+Message model
                // instead of returning 400
                return getStandardConversationMessages(req, res, companyId, id, skip, take);
            }

            // Verify session ownership
            const session = await prisma.whatsAppSession.findFirst({
                where: { id: sessionId, companyId }
            });

            if (!session) {
                return res.status(404).json({ success: false, message: 'Session not found' });
            }

            const messageWhere = { sessionId, remoteJid: jid, isHidden: false };

            const [messages, total] = await Promise.all([
                prisma.whatsAppMessage.findMany({
                    where: messageWhere,
                    orderBy: { timestamp: 'desc' },
                    skip,
                    take,
                    select: {
                        id: true,
                        messageId: true,
                        fromMe: true,
                        messageType: true,
                        content: true,
                        mediaUrl: true,
                        mediaType: true,
                        mediaFileName: true,
                        quotedMessageId: true,
                        quotedContent: true,
                        status: true,
                        timestamp: true,
                        isAIResponse: true,
                        interactiveData: true,
                        metadata: true,
                        participant: true
                    }
                }),
                prisma.whatsAppMessage.count({ where: messageWhere })
            ]);

            // Normalize WhatsApp messages
            const normalizedMessages = messages.map(msg => {
                const rawMetadata = parseJsonObject(msg.metadata);
                return {
                    id: msg.id,
                    platform: 'whatsapp',
                    messageId: msg.messageId,
                    content: msg.content || '',
                    type: msg.messageType?.toLowerCase() || 'text',
                    isFromCustomer: !msg.fromMe,
                    timestamp: msg.timestamp,
                    status: msg.status?.toLowerCase() || 'sent',
                    mediaUrl: msg.mediaUrl,
                    mediaType: msg.mediaType,
                    mediaFileName: msg.mediaFileName,
                    quotedMessage: msg.quotedContent ? {
                        id: msg.quotedMessageId,
                        content: msg.quotedContent
                    } : null,
                    isStarred: rawMetadata.isStarred === true,
                    reactions: rawMetadata.reactions || undefined,
                    isAIResponse: msg.isAIResponse,
                    sender: msg.fromMe ? (msg.isAIResponse ? 'ai' : 'agent') : (msg.participant || 'customer'),
                    interactiveData: msg.interactiveData ? tryParseJSON(msg.interactiveData) : null
                };
            }).reverse(); // Reverse to show oldest first

            return res.json({
                success: true,
                data: normalizedMessages,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / take)
                }
            });
        }

        // Facebook/Telegram - use Conversation + Message models
        return getStandardConversationMessages(req, res, companyId, id, skip, take);

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting messages:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 📤 إرسال رسالة موحدة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Send a message through the unified inbox - routes to the correct platform
 * POST /api/v1/unified-inbox/conversations/:id/messages
 */
const sendUnifiedMessage = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        const userId = req.user?.id;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const { content, type = 'text', platform, sessionId, jid, quotedMessageId, mediaUrl, mediaFileName } = req.body || {};
        // Agent-initiated send (merchant pressed "generate & send"): the message
        // is stamped as AI and must NOT trigger the human-takeover pause — the
        // agent silencing itself after its own reply would be a bug.
        const isAiReply = req.body?.aiReply === true;
        const sendErrors = [];

        const isMedia = type.toLowerCase() !== 'text';

        if (!isMedia && !content) {
            return res.status(400).json({ success: false, message: 'Message content is required' });
        }
        if (isMedia && !mediaUrl) {
            return res.status(400).json({ success: false, message: 'Media URL is required for file attachments' });
        }

        const prisma = getSharedPrismaClient();

        // Route to appropriate platform handler
        if (platform === 'whatsapp' || id.startsWith('wa_')) {
            // WhatsApp send
            if (!sessionId || !jid) {
                return res.status(400).json({
                    success: false,
                    message: 'sessionId and jid are required for WhatsApp'
                });
            }

            // Verify session
            const session = await prisma.whatsAppSession.findFirst({
                where: { id: sessionId, companyId }
            });

            if (!session) {
                return res.status(404).json({ success: false, message: 'WhatsApp session not found' });
            }

            // For `wa_` thread ids, derive the target from the contact instead of
            // trusting arbitrary client sessionId/jid (prevents within-tenant IDOR).
            if (id.startsWith('wa_')) {
                const contact = await prisma.whatsAppContact.findFirst({
                    where: { id: id.slice(3), sessionId, jid },
                    select: { id: true }
                });
                if (!contact) {
                    return res.status(404).json({ success: false, message: 'Conversation not found' });
                }
            }

            // Use WhatsApp service to send
            const WhatsAppMessageHandler = require('../services/whatsapp/WhatsAppMessageHandler');
            let message;

            if (!isMedia) {
                message = await WhatsAppMessageHandler.sendText(sessionId, jid, content, {
                    quotedMessageId,
                    typingSimulation: true,
                    ...(isAiReply ? { isAIResponse: true, metadata: { source: 'manual_ai' } } : {}),
                });
            } else if (type.toLowerCase() === 'image') {
                message = await WhatsAppMessageHandler.sendImage(sessionId, jid, mediaUrl, content || '');
            } else if (type.toLowerCase() === 'video') {
                message = await WhatsAppMessageHandler.sendVideo(sessionId, jid, mediaUrl, content || '');
            } else if (type.toLowerCase() === 'audio') {
                message = await WhatsAppMessageHandler.sendAudio(sessionId, jid, mediaUrl);
            } else {
                message = await WhatsAppMessageHandler.sendDocument(sessionId, jid, mediaUrl, { caption: content || '' });
            }

            // 🛡️ Auto-pause AI on WhatsApp conversation due to human staff reply.
            // Agent-sent replies are exempt: the agent must not pause itself.
            if (!isAiReply) try {
                const contact = await prisma.whatsAppContact.findFirst({
                    where: { sessionId, jid }
                });
                if (contact?.customerId) {
                    const waConvs = await prisma.conversation.findMany({
                        where: { customerId: contact.customerId, channel: 'WHATSAPP', companyId }
                    });
                    const socketService = require('../services/socketService');
                    const io = socketService.getIO();
                    const { getHumanPauseMinutes, buildHumanReplyMetadata } = require('../services/aiReplyPolicy');
                    const humanPauseMinutes = await getHumanPauseMinutes(companyId, 'WHATSAPP');
                    for (const waConv of waConvs) {
                        let meta = {};
                        try {
                            meta = typeof waConv.metadata === 'string' ? JSON.parse(waConv.metadata) : (waConv.metadata || {});
                        } catch (e) { meta = {}; }

                        const humanPause = buildHumanReplyMetadata(meta, humanPauseMinutes, {
                            senderId: userId,
                            senderName: req.user?.firstName || 'موظف',
                        });
                        meta = humanPause.meta;

                        await prisma.conversation.update({
                            where: { id: waConv.id },
                            data: {
                                ...(humanPause.disableAi ? { aiEnabled: false } : {}),
                                ...(humanPause.resumeAi ? { aiEnabled: true } : {}),
                                metadata: JSON.stringify(meta),
                                updatedAt: new Date()
                            }
                        });

                        if (io) {
                            io.to(`company_${companyId}`).emit('conversation:ai_status_changed', {
                                conversationId: waConv.id,
                                channel: 'WHATSAPP',
                                aiEnabled: humanPause.disableAi ? false : (humanPause.resumeAi ? true : undefined),
                                aiPausedUntil: humanPause.pausedUntil
                            });
                        }
                    }
                }
            } catch (waPauseErr) {
                console.warn('⚠️ [UNIFIED] Error auto-pausing AI for WhatsApp:', waPauseErr.message);
            }

            return res.json({
                success: true,
                ...(isAiReply && sendErrors.length ? { warnings: sendErrors } : {}),
                data: {
                    id: message?.id || Date.now().toString(),
                    platform: 'whatsapp',
                    content: !isMedia ? content : (content || mediaUrl),
                    type: type.toLowerCase(),
                    isFromCustomer: false,
                    isAIResponse: Boolean(isAiReply),
                    timestamp: new Date(),
                    status: 'sent',
                    mediaUrl: isMedia ? mediaUrl : null,
                    mediaType: isMedia ? type.toLowerCase() : null,
                    mediaFileName: isMedia ? (mediaFileName || 'file') : null
                }
            });
        }

        // Facebook/Telegram/Instagram - send via Conversation model
        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId },
            include: { customer: true }
        });

        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        // Create message in database
        const messageData = {
            conversationId: id,
            senderId: isAiReply ? null : userId,
            type: type.toUpperCase(),
            content: !isMedia ? content : (content || mediaUrl),
            isFromCustomer: false,
            isRead: true,
            ...(isAiReply
                ? { metadata: JSON.stringify({ isAIResponse: true, source: 'manual_ai', senderType: 'AI' }) }
                : {}),
        };

        if (isMedia && mediaUrl) {
            messageData.attachments = JSON.stringify([{
                type: type.toLowerCase(),
                url: mediaUrl,
                name: mediaFileName || 'file'
            }]);
        }

        const message = await prisma.message.create({
            data: messageData
        });

        // Update conversation and auto-pause AI on human staff manual reply
        let convMeta = {};
        try {
            convMeta = typeof conversation.metadata === 'string' ? JSON.parse(conversation.metadata) : (conversation.metadata || {});
        } catch (e) { convMeta = {}; }

        const { getHumanPauseMinutes, buildHumanReplyMetadata } = require('../services/aiReplyPolicy');
        let humanPause = { meta: convMeta, disableAi: false, resumeAi: false, pausedUntil: null };
        if (!isAiReply) {
            const humanPauseMinutes = await getHumanPauseMinutes(companyId, conversation.channel);
            humanPause = buildHumanReplyMetadata(convMeta, humanPauseMinutes, {
                senderId: userId,
                senderName: req.user?.firstName || 'موظف',
            });
        }
        convMeta = humanPause.meta;

        const sentAt = new Date();
        await prisma.conversation.update({
            where: { id },
            data: {
                ...(humanPause.disableAi ? { aiEnabled: false } : {}),
                ...(humanPause.resumeAi ? { aiEnabled: true } : {}),
                metadata: JSON.stringify(convMeta),
                lastMessageAt: sentAt,
                lastMessagePreview: !isMedia ? content.substring(0, 100) : (type.toLowerCase() === 'image' ? '📷 صورة' : `📎 ${mediaFileName || 'ملف'}`),
                lastMessageIsFromCustomer: false,
                updatedAt: new Date()
            }
        });

        try {
            const socketService = require('../services/socketService');
            const io = socketService.getIO();
            if (io) {
                io.to(`company_${companyId}`).emit('conversation:ai_status_changed', {
                    conversationId: id,
                    channel: conversation.channel,
                    aiEnabled: humanPause.disableAi ? false : (humanPause.resumeAi ? true : undefined),
                    aiPausedUntil: humanPause.pausedUntil
                });
            }
        } catch (sockErr) {}

        // Route to platform-specific API for actual delivery
        if (conversation.channel === 'FACEBOOK') {
            try {
                let metadata = {};
                try { metadata = conversation.metadata ? JSON.parse(conversation.metadata) : {}; } catch (e) { }
                
                let actualPageId = metadata.pageId || conversation.facebookPageId || null;
                let pageAccessToken = metadata.pageAccessToken || null;

                if (!pageAccessToken && actualPageId) {
                    const { getPageToken } = require('./conversation/conversationShared');
                    const pageTokenData = await getPageToken(actualPageId);
                    pageAccessToken = pageTokenData?.pageAccessToken || null;
                }

                if (!pageAccessToken) {
                    const facebookPage = await prisma.facebookPage.findFirst({
                        where: { companyId, status: 'connected' }
                    });
                    if (facebookPage) {
                        actualPageId = facebookPage.pageId;
                        pageAccessToken = facebookPage.pageAccessToken;
                    }
                }

                if (pageAccessToken && conversation.customer?.facebookId) {
                    const { sendProductionFacebookMessage } = require('../utils/production-facebook-fix');
                    const payload = !isMedia ? content : mediaUrl;
                    // It reports a refusal in its result, it does not throw.
                    const fbResult = await sendProductionFacebookMessage(
                        conversation.customer.facebookId,
                        payload,
                        type.toUpperCase(),
                        actualPageId,
                        pageAccessToken
                    );
                    if (fbResult?.success === false) {
                        sendErrors.push(fbResult.message || fbResult.error || 'فيسبوك رفض الرسالة');
                    }
                } else {
                    sendErrors.push('الصفحة مش مربوطة بفيسبوك، أعد الربط وجرّب تاني');
                }
            } catch (fbErr) {
                console.error('⚠️ [UNIFIED] Facebook send error:', fbErr.message);
                sendErrors.push(fbErr.message);
            }
        } else if (conversation.channel === 'TELEGRAM') {
            try {
                let meta = {};
                try { meta = conversation.metadata ? JSON.parse(conversation.metadata) : {}; } catch (e) {}
                // Route to userbot if conversation belongs to one
                if (meta.isUserbot && meta.userbotConfigId) {
                    const telegramUserbotService = require('../services/TelegramUserbotService');
                    await telegramUserbotService.sendUserbotReply(id, content || '');
                } else {
                    const telegramBotService = require('../services/TelegramBotService');
                    const options = {};
                    if (isMedia) {
                        options.type = type.toLowerCase() === 'image' ? 'photo' : type.toLowerCase();
                        options.fileUrl = mediaUrl;
                        if (type.toLowerCase() === 'image') {
                            options.imageUrls = [mediaUrl];
                        }
                    }
                    await telegramBotService.sendReply(id, content || '', options);
                }
            } catch (tgErr) {
                console.error('⚠️ [UNIFIED] Telegram send error:', tgErr.message);
                sendErrors.push(tgErr.message);
            }
        } else if (conversation.channel === 'INSTAGRAM') {
            try {
                const igPage = await prisma.facebookPage.findFirst({
                    where: { companyId, instagramAccountId: { not: null } },
                    select: { pageAccessToken: true, instagramAccountId: true }
                });
                if (igPage?.pageAccessToken && igPage?.instagramAccountId && conversation.customer?.instagramId) {
                    const axios = require('axios');
                    const { getMetaGraphApiBaseUrl } = require('../config/metaApi');
                    const IG_GRAPH_API = `${getMetaGraphApiBaseUrl()}/${igPage.instagramAccountId}/messages`;
                    
                    const messagePayload = !isMedia
                        ? { text: content }
                        : {
                            attachment: {
                                type: type.toLowerCase() === 'image' ? 'image' : 'file',
                                payload: { url: mediaUrl }
                            }
                        };

                    await axios.post(IG_GRAPH_API, {
                        recipient: { id: conversation.customer.instagramId },
                        message: messagePayload,
                        access_token: igPage.pageAccessToken
                    }, { timeout: 15000 });
                } else {
                    sendErrors.push('حساب إنستجرام مش مربوط، أعد الربط وجرّب تاني');
                }
            } catch (igErr) {
                console.error('⚠️ [UNIFIED] Instagram send error:', igErr.message);
                sendErrors.push(igErr.message);
            }
        } else if (conversation.channel === 'TIKTOK' && isAiReply) {
            sendErrors.push('الإرسال من هنا مش متاح على تيك توك');
        }

        if (sendErrors.length) {
            // The customer never got it: say so on the message, and for an agent reply put the
            // thread back among the unanswered ones (unless something newer arrived meanwhile).
            const failureReason = String(sendErrors[0]).slice(0, 500);
            console.warn(`⚠️ [UNIFIED] Message ${message.id} not delivered on ${conversation.channel}: ${failureReason}`);
            try {
                await prisma.message.update({
                    where: { id: message.id },
                    data: { deliveryStatus: 'FAILED', failureReason }
                });
                if (isAiReply) {
                    await prisma.conversation.updateMany({
                        where: { id, companyId, lastMessageAt: sentAt },
                        data: {
                            lastMessageAt: conversation.lastMessageAt,
                            lastMessagePreview: conversation.lastMessagePreview,
                            lastMessageIsFromCustomer: conversation.lastMessageIsFromCustomer
                        }
                    });
                }
            } catch (markErr) {
                console.warn('⚠️ [UNIFIED] Could not record the failed delivery:', markErr.message);
            }
        }

        res.json({
            success: true,
            ...(isAiReply && sendErrors.length ? { warnings: sendErrors } : {}),
            data: {
                id: message.id,
                platform: conversation.channel?.toLowerCase(),
                content: message.content,
                type: message.type?.toLowerCase(),
                isFromCustomer: false,
                isAIResponse: Boolean(isAiReply),
                timestamp: message.createdAt,
                status: 'sent',
                mediaUrl: isMedia ? mediaUrl : null,
                mediaType: isMedia ? type.toLowerCase() : null,
                mediaFileName: isMedia ? (mediaFileName || 'file') : null
            }
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error sending message:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 📊 إحصائيات الصندوق الموحد
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get unified inbox stats
 * GET /api/v1/unified-inbox/stats
 */
const getUnifiedStats = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const prisma = getSharedPrismaClient();

        // Get WhatsApp session IDs for contact queries
        const waSessions = await prisma.whatsAppSession.findMany({
            where: { companyId },
            select: { id: true }
        });
        const waSessionIds = waSessions.map(s => s.id);

        const [
            fbActive,
            igActive,
            tgActive,
            fbUnreplied,
            igUnreplied,
            tgUnreplied,
            fbResolved,
            igResolved,
            tgResolved
        ] = await Promise.all([
            prisma.conversation.count({
                where: { companyId, channel: 'FACEBOOK', status: { in: ['ACTIVE', 'PENDING'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'INSTAGRAM', status: { in: ['ACTIVE', 'PENDING'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'TELEGRAM', status: { in: ['ACTIVE', 'PENDING'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'FACEBOOK', status: { in: ['ACTIVE', 'PENDING'] }, lastMessageIsFromCustomer: true }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'INSTAGRAM', status: { in: ['ACTIVE', 'PENDING'] }, lastMessageIsFromCustomer: true }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'TELEGRAM', status: { in: ['ACTIVE', 'PENDING'] }, lastMessageIsFromCustomer: true }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'FACEBOOK', status: { in: ['RESOLVED', 'CLOSED'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'INSTAGRAM', status: { in: ['RESOLVED', 'CLOSED'] } }
            }),
            prisma.conversation.count({
                where: { companyId, channel: 'TELEGRAM', status: { in: ['RESOLVED', 'CLOSED'] } }
            })
        ]);

        // Get WhatsApp stats from WhatsAppContact model (the actual data source)
        let waActive = 0;
        let waUnreplied = 0;
        let waUnread = 0;
        if (waSessionIds.length > 0) {
            try {
                [waActive, waUnread] = await Promise.all([
                    prisma.whatsAppContact.count({
                        where: { sessionId: { in: waSessionIds }, isArchived: false }
                    }),
                    prisma.whatsAppContact.aggregate({
                        where: { sessionId: { in: waSessionIds }, isArchived: false, unreadCount: { gt: 0 } },
                        _sum: { unreadCount: true }
                    }).then(r => r._sum.unreadCount || 0)
                ]);
                // WA "unreplied" = last message is from customer (not from me)
                waUnreplied = await prisma.whatsAppContact.count({
                    where: { sessionId: { in: waSessionIds }, isArchived: false, lastMessageIsFromMe: false }
                });
            } catch (e) {
                console.error('⚠️ [UNIFIED] Error fetching WhatsApp stats:', e.message);
            }
        }

        const totalActive = fbActive + igActive + tgActive + waActive;
        const totalUnreplied = fbUnreplied + igUnreplied + tgUnreplied + waUnreplied;
        const totalResolved = fbResolved + igResolved + tgResolved;

        res.json({
            success: true,
            data: {
                totalActive,
                totalUnreplied,
                totalResolved,
                platforms: {
                    facebook: { active: fbActive, icon: '💬' },
                    instagram: { active: igActive, icon: '📷' },
                    whatsapp: { active: waActive, unread: waUnread, icon: '📱' },
                    telegram: { active: tgActive, icon: '✈️' }
                }
            }
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting stats:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 👤 جلب بيانات العميل
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get customer profile for a conversation
 * GET /api/v1/unified-inbox/customer/:customerId
 */
const getCustomerProfile = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { customerId } = req.params;
        const prisma = getSharedPrismaClient();

        const customer = await prisma.customer.findFirst({
            where: {
                id: customerId,
                companyId
            },
            include: {
                orders: {
                    orderBy: { createdAt: 'desc' },
                    take: 50,
                    select: {
                        id: true,
                        orderNumber: true,
                        status: true,
                        total: true,
                        createdAt: true,
                        _count: {
                            select: { orderItems: true }
                        }
                    }
                },
                conversations: {
                    where: { channel: { in: ['FACEBOOK', 'WHATSAPP', 'TELEGRAM'] } },
                    orderBy: { lastMessageAt: 'desc' },
                    take: 5,
                    select: {
                        id: true,
                        channel: true,
                        status: true,
                        lastMessageAt: true,
                        lastMessagePreview: true
                    }
                },
                _count: {
                    select: {
                        orders: true,
                        conversations: true
                    }
                }
            }
        });

        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer not found' });
        }

        // 🧠 Smart Rating Calculation
        const totalOrders = customer._count.orders;
        let ltv = 0;
        
        // Calculate LTV from completed/delivered/paid orders (if fetched in full, or just approximate with recent orders if full isn't fetched)
        // Since we only fetched 5 recent orders, we'll fetch sum from DB for accuracy
        const ordersSum = await prisma.order.aggregate({
            where: {
                customerId,
                status: { in: ['DELIVERED'] }
            },
            _sum: { total: true }
        });
        ltv = ordersSum._sum.total || 0;

        let ratingStars = 1;
        let ratingLabel = 'عميل جديد';
        
        if (totalOrders === 0) {
            ratingStars = 1; ratingLabel = 'عميل جديد';
        } else if (totalOrders === 1 && ltv < 200) {
            ratingStars = 2; ratingLabel = 'عميل محتمل';
        } else if (totalOrders <= 3 || ltv < 500) {
            ratingStars = 3; ratingLabel = 'عميل متكرر';
        } else if (totalOrders <= 9 || ltv < 2000) {
            ratingStars = 4; ratingLabel = 'عميل مميز';
        } else {
            ratingStars = 5; ratingLabel = 'عميل VIP';
        }

        res.json({
            success: true,
            data: {
                id: customer.id,
                name: `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
                firstName: customer.firstName,
                lastName: customer.lastName,
                email: customer.email,
                phone: customer.phone,
                avatar: customer.avatar,
                status: customer.status,
                createdAt: customer.createdAt,
                totalOrders: customer._count.orders,
                totalConversations: customer._count.conversations,
                recentOrders: customer.orders,
                recentConversations: customer.conversations.map(c => ({
                    ...c,
                    platform: c.channel?.toLowerCase()
                })),
                tags: customer.tags ? customer.tags.split(',').map(t => t.trim()) : [],
                notes: customer.notes || '',
                // 🌟 Smart Rating Fields
                ltv,
                ratingStars,
                ratingLabel
            }
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting customer profile:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ⚡ الردود السريعة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get quick replies across all platforms
 * GET /api/v1/unified-inbox/quick-replies
 */
const getQuickReplies = async (req, res) => {
    try {
        const companyId = req.user?.companyId || req.headers['x-company-id'] || req.query?.companyId;
        if (!companyId) {
            if (req.user?.role === 'SUPER_ADMIN') {
                return res.json({ success: true, data: [] });
            }
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const prisma = getSharedPrismaClient();

        // 1. Get WhatsApp quick replies
        const waReplies = await prisma.whatsAppQuickReply.findMany({
            where: { companyId, isActive: true },
            orderBy: [
                { usageCount: 'desc' },
                { sortOrder: 'asc' }
            ],
            select: {
                id: true,
                title: true,
                shortcut: true,
                content: true,
                category: true,
                mediaUrl: true,
                mediaType: true
            }
        });

        // 2. Also get company text gallery items (حافظة النصوص المحفوظة)
        let galleryReplies = [];
        try {
            const textItems = await prisma.textGallery.findMany({
                where: { companyId },
                orderBy: [
                    { isPinned: 'desc' },
                    { createdAt: 'desc' }
                ],
                take: 50
            });

            galleryReplies = textItems.map(t => {
                const cleanTitle = (t.title || 'رد_محفوظ').trim().replace(/[\s\/\\]+/g, '_');
                const shortcut = `/${cleanTitle}`;
                let parsedImages = [];
                try {
                    if (t.imageUrls) {
                        parsedImages = typeof t.imageUrls === 'string' ? JSON.parse(t.imageUrls) : t.imageUrls;
                    }
                } catch (e) {}

                return {
                    id: `gallery-${t.id}`,
                    title: t.title || 'نص محفوظ',
                    shortcut: shortcut,
                    content: t.content,
                    category: 'نصوص محفوظة',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram'],
                    mediaUrl: parsedImages[0] || null,
                    mediaType: parsedImages.length > 0 ? 'image' : null,
                    imageUrls: parsedImages,
                    isPinned: !!t.isPinned
                };
            });
        } catch (err) {
            console.warn('⚠️ [UNIFIED] Could not fetch textGallery items:', err.message);
        }

        // Normalize WA replies
        const formattedWaReplies = waReplies.map(r => ({
            id: r.id,
            title: r.title,
            shortcut: r.shortcut.startsWith('/') ? r.shortcut : `/${r.shortcut}`,
            content: r.content,
            category: r.category || 'عام',
            platforms: ['whatsapp', 'facebook', 'instagram', 'telegram'],
            mediaUrl: r.mediaUrl,
            mediaType: r.mediaType,
            isPinned: false
        }));

        let combined = [...formattedWaReplies, ...galleryReplies];

        // 3. Fallback defaults if no quick replies or text gallery items exist
        if (combined.length === 0) {
            // Retrieve company details for custom defaults
            const company = await prisma.company.findUnique({
                where: { id: companyId },
                select: { name: true, slug: true, domain: true }
            }).catch(() => null);

            const cName = company?.name || 'شركتنا';
            const cDomain = company?.domain || (company?.slug ? `${company.slug}.maxp.online/shop` : 'maxp.online');

            combined = [
                {
                    id: 'default-welcome',
                    title: 'ترحيب بالعميل',
                    shortcut: '/ترحيب',
                    content: `🌸 أهلاً وسهلاً بحضرتك يا فندم ❤️\nمنورانا وشرف لينا تواصلك مع ${cName} ✨\nكيف نقدر نساعدك اليوم؟`,
                    category: 'عام',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-thanks',
                    title: 'شكر وتقدير',
                    shortcut: '/شكر',
                    content: `شكراً جزيلاً لتواصلك مع ${cName}! نقدر ثقتك الغالية ونتمنى لك يوماً سعيداً 🙏❤️`,
                    category: 'عام',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-order-confirm',
                    title: 'تأكيد بيانات الطلب',
                    shortcut: '/تأكيد_الطلب',
                    content: 'تمام يا فندم، لتأكيد طلبك أرجو تزويدنا بالبيانات التالية:\n▫️ الاسم ثلاثي:\n▫️ رقم الهاتف:\n▫️ رقم بديل (إن وجد):\n▫️ العنوان بالتفصيل (المحافظة - المنطقة - الشارع):',
                    category: 'طلبات',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-order-status',
                    title: 'حالة الطلب والتوصيل',
                    shortcut: '/متابعة_الطلب',
                    content: 'طلبك رقم #{{order_id}} قيد المتابعة مع شركة الشحن 📦\nالوصول المتوقع خلال 2 إلى 4 أيام عمل بإذن الله 🚚',
                    category: 'طلبات',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-shipping',
                    title: 'تفاصيل الشحن',
                    shortcut: '/الشحن',
                    content: 'نقوم بالشحن والتوصيل لجميع المحافظات خلال 2-4 أيام عمل، مع إمكانية المعاينة قبل الاستلام 🚚📦',
                    category: 'شحن',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-payment',
                    title: 'طرق الدفع',
                    shortcut: '/طرق_الدفع',
                    content: 'متاح لدينا:\n▫️ الدفع عند الاستلام بعد المعاينة 💵\n▫️ الدفع الإلكتروني عبر المحافظ الإلكترونية والبطاقات البنكية 💳',
                    category: 'دفع',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                },
                {
                    id: 'default-store-link',
                    title: 'رابط المتجر والمنتجات',
                    shortcut: '/المتجر',
                    content: `تفضل بزيارة متجرنا للاطلاع على كامل الكتالوج وأحدث العروض:\n🌐 https://${cDomain}`,
                    category: 'مبيعات',
                    platforms: ['whatsapp', 'facebook', 'instagram', 'telegram']
                }
            ];
        }

        res.json({
            success: true,
            data: combined
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting quick replies:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ⚙️ إعدادات الصندوق الموحد
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Get/Save unified inbox settings
 * GET /api/v1/unified-inbox/settings
 */
const getSettings = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const prisma = getSharedPrismaClient();

        // Check connected platforms
        const [
            waSessions,
            tgConfigs,
            fbAllPages,
            igPages
        ] = await Promise.all([
            prisma.whatsAppSession.findMany({
                where: { companyId },
                select: { id: true, name: true, phoneNumber: true, status: true, createdAt: true, provider: true, metadata: true }
            }),
            prisma.telegramConfig.findMany({
                where: { companyId },
                select: { id: true, botName: true, botUsername: true, isActive: true, type: true, label: true, inboxEnabled: true, createdAt: true }
            }),
            prisma.facebookPage.findMany({
                where: { companyId },
                select: { id: true, pageId: true, pageName: true, status: true, connectedAt: true }
            }),
            prisma.facebookPage.findMany({
                where: { companyId, instagramAccountId: { not: null } },
                select: { id: true, pageName: true, instagramAccountId: true, instagramAccountName: true, status: true }
            })
        ]);

        const activeWaSessions = waSessions.filter(s => {
            if (!s.metadata) return true;
            try {
                const meta = typeof s.metadata === 'string' ? JSON.parse(s.metadata) : s.metadata;
                return !meta.isDeleted;
            } catch (e) {
                return true;
            }
        });

        res.json({
            success: true,
            data: {
                platforms: {
                    facebook: {
                        connected: fbAllPages.length > 0,
                        count: fbAllPages.length,
                        pages: fbAllPages
                    },
                    instagram: {
                        connected: igPages.length > 0,
                        count: igPages.length,
                        pages: igPages
                    },
                    whatsapp: {
                        connected: activeWaSessions.some(s => s.status === 'CONNECTED'),
                        count: activeWaSessions.length,
                        sessions: activeWaSessions
                    },
                    telegram: {
                        connected: tgConfigs.some(c => c.isActive),
                        count: tgConfigs.length,
                        configs: tgConfigs
                    },
                    telegramUserbot: {
                        connected: tgConfigs.some(c => c.type === 'USERBOT' && c.inboxEnabled && c.isActive),
                        count: tgConfigs.filter(c => c.type === 'USERBOT').length,
                        configs: tgConfigs.filter(c => c.type === 'USERBOT').map(c => ({
                            id: c.id,
                            label: c.label,
                            isActive: c.isActive,
                            inboxEnabled: c.inboxEnabled,
                            type: c.type
                        }))
                    }
                }
            }
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error getting settings:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ✏️ تحديث محادثة موحدة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Update a unified conversation (status, assignment, etc.)
 * PUT /api/v1/unified-inbox/conversations/:id
 */
const updateUnifiedConversation = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const body = req.body || {};
        const prisma = getSharedPrismaClient();
        const warnings = [];

        // Normalize the status aliases (case-insensitive) used by the inbox UI.
        let mappedStatus = null;
        if (body.status !== undefined && body.status !== null && String(body.status).trim() !== '') {
            mappedStatus = CONVERSATION_STATUS_INPUT_MAP[String(body.status).trim().toLowerCase()] || null;
            if (!mappedStatus) {
                return res.status(400).json({
                    success: false,
                    code: 'INVALID_STATUS',
                    message: `Unsupported status: ${body.status}`
                });
            }
        }

        const assignmentProvided = body.assignedUserId !== undefined || body.assignedTo !== undefined;
        const rawAssignment = body.assignedUserId !== undefined ? body.assignedUserId : body.assignedTo;
        const normalizedAssignment = rawAssignment === undefined || rawAssignment === null || rawAssignment === ''
            ? null
            : String(rawAssignment);

        // ── WhatsApp thread (state lives on WhatsAppContact) ──
        if (id.startsWith('wa_')) {
            const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
                select: { id: true, customerId: true, isPinned: true, isMuted: true }
            });
            if (!contact) {
                return res.status(404).json({ success: false, message: 'Conversation not found' });
            }

            const contactData = {};
            if (body.isPinned !== undefined) contactData.isPinned = Boolean(body.isPinned);
            if (body.isMuted !== undefined) contactData.isMuted = Boolean(body.isMuted);
            if (Object.keys(contactData).length > 0) {
                await prisma.whatsAppContact.update({
                    where: { id: contact.id },
                    data: contactData
                });
            }

            if (mappedStatus) {
                warnings.push('status is not persisted for WhatsApp conversations');
            }
            if (assignmentProvided) {
                warnings.push('assignment is not persisted for WhatsApp conversations');
            }

            let aiEnabled;
            if (body.aiEnabled !== undefined) {
                aiEnabled = Boolean(body.aiEnabled);
                if (!contact.customerId) {
                    warnings.push('aiEnabled cannot be persisted because this WhatsApp contact is not linked to a customer');
                } else {
                    const waConvs = await prisma.conversation.findMany({
                        where: { customerId: contact.customerId, channel: 'WHATSAPP', companyId }
                    });
                    for (const waConv of waConvs) {
                        const meta = parseJsonObject(waConv.metadata);
                        if (aiEnabled === true) {
                            delete meta.aiPausedUntil;
                        }
                        await prisma.conversation.update({
                            where: { id: waConv.id },
                            data: {
                                aiEnabled,
                                metadata: JSON.stringify(meta),
                                updatedAt: new Date()
                            }
                        });
                    }
                    try {
                        const socketService = require('../services/socketService');
                        const io = socketService.getIO();
                        if (io) {
                            io.to(`company_${companyId}`).emit('conversation:ai_status_changed', {
                                conversationId: id,
                                channel: 'WHATSAPP',
                                aiEnabled
                            });
                        }
                    } catch (e) {}
                }
            }

            const isPinned = contactData.isPinned !== undefined ? contactData.isPinned : contact.isPinned;
            emitCompanyEvent(companyId, 'conversation:updated', {
                conversationId: id,
                platform: 'whatsapp',
                status: 'active',
                assignedToId: null,
                aiEnabled,
                isPinned
            });

            return res.json({
                success: true,
                data: { id, status: 'active', assignedTo: null, aiEnabled, isPinned },
                ...(warnings.length > 0 ? { warnings } : {})
            });
        }

        // ── Conversation-backed thread (Facebook / Instagram / Telegram) ──
        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId },
            include: {
                user: { select: { id: true, firstName: true, lastName: true, avatar: true } }
            }
        });

        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        const updateData = {};
        if (mappedStatus) updateData.status = mappedStatus;
        if (normalizedAssignment !== undefined && assignmentProvided) updateData.assignedUserId = normalizedAssignment;
        if (body.isPinned !== undefined) updateData.isPinned = Boolean(body.isPinned);
        if (body.isMuted !== undefined) {
            warnings.push('isMuted is not persisted for this channel');
        }
        if (body.aiEnabled !== undefined) {
            updateData.aiEnabled = Boolean(body.aiEnabled);
            if (body.aiEnabled === true) {
                const meta = parseJsonObject(conversation.metadata);
                delete meta.aiPausedUntil;
                updateData.metadata = JSON.stringify(meta);
            }
        }
        updateData.updatedAt = new Date();

        let updated = conversation;
        if (Object.keys(updateData).length > 1 || mappedStatus || assignmentProvided || body.isPinned !== undefined) {
            updated = await prisma.conversation.update({
                where: { id },
                data: updateData,
                include: {
                    user: { select: { id: true, firstName: true, lastName: true, avatar: true } }
                }
            });
        }

        if (body.aiEnabled !== undefined) {
            try {
                const socketService = require('../services/socketService');
                const io = socketService.getIO();
                if (io) {
                    io.to(`company_${companyId}`).emit('conversation:ai_status_changed', {
                        conversationId: updated.id,
                        channel: updated.channel,
                        aiEnabled: Boolean(body.aiEnabled)
                    });
                }
            } catch (e) {}
        }

        const assignedUser = updated.user || null;
        const assignedTo = assignedUser ? {
            id: assignedUser.id,
            name: `${assignedUser.firstName || ''} ${assignedUser.lastName || ''}`.trim(),
            avatar: assignedUser.avatar || null
        } : null;

        emitCompanyEvent(companyId, 'conversation:updated', {
            conversationId: updated.id,
            platform: updated.channel?.toLowerCase(),
            status: updated.status?.toLowerCase(),
            assignedToId: updated.assignedUserId || null,
            aiEnabled: updated.aiEnabled,
            isPinned: updated.isPinned
        });

        res.json({
            success: true,
            data: {
                id: updated.id,
                status: updated.status?.toLowerCase(),
                assignedTo,
                aiEnabled: updated.aiEnabled,
                isPinned: updated.isPinned
            },
            ...(warnings.length > 0 ? { warnings } : {})
        });

    } catch (error) {
        console.error('❌ [UNIFIED] Error updating conversation:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🗑️ حذف محادثة موحدة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Delete a unified conversation
 * DELETE /api/v1/unified-inbox/conversations/:id
 */
const deleteUnifiedConversation = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const prisma = getSharedPrismaClient();

        // Handle WhatsApp conversations
        if (id.startsWith('wa_')) {
            const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
                select: { id: true, sessionId: true, jid: true }
            });
            if (!contact) {
                return res.status(404).json({ success: false, message: 'Conversation not found' });
            }

            // Delete all messages for this contact, then the contact
            await prisma.whatsAppMessage.deleteMany({
                where: { sessionId: contact.sessionId, remoteJid: contact.jid }
            });
            await prisma.whatsAppContact.delete({
                where: { id: contact.id }
            });

            return res.json({ success: true, message: 'Conversation deleted' });
        }

        // Handle Conversation model (Facebook/Instagram/Telegram)
        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId }
        });
        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        await prisma.message.deleteMany({ where: { conversationId: id } });
        await prisma.conversation.delete({ where: { id } });

        res.json({ success: true, message: 'Conversation deleted' });

    } catch (error) {
        console.error('❌ [UNIFIED] Error deleting conversation:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 👤 تحديث بيانات العميل (ملاحظات)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Update customer (notes, etc.)
 * PUT /api/v1/unified-inbox/customer/:customerId
 */
const updateCustomer = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { customerId } = req.params;
        const { notes } = req.body || {};
        const prisma = getSharedPrismaClient();

        const customer = await prisma.customer.findFirst({
            where: { id: customerId, companyId }
        });
        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer not found' });
        }

        await prisma.customer.update({
            where: { id: customerId },
            data: { notes }
        });

        res.json({ success: true, message: 'Customer updated' });

    } catch (error) {
        console.error('❌ [UNIFIED] Error updating customer:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 😴 غفوة محادثة
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Snooze a conversation
 * POST /api/v1/unified-inbox/conversations/:id/snooze
 */
const snoozeConversation = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id } = req.params;
        const { snoozeUntil } = req.body || {};
        const prisma = getSharedPrismaClient();

        if (!snoozeUntil) {
            return res.status(400).json({ success: false, message: 'snoozeUntil is required' });
        }

        // WhatsApp conversations
        if (id.startsWith('wa_')) {
            const contact = await findWhatsAppContactForCompany(prisma, id.slice(3), companyId, {
                select: { id: true }
            });
            if (!contact) {
                return res.status(404).json({ success: false, message: 'Conversation not found' });
            }
            await prisma.whatsAppContact.update({
                where: { id: contact.id },
                data: { isArchived: true, lastMessageAt: new Date() }
            });
            return res.json({ success: true, message: 'WhatsApp conversation snoozed' });
        }

        // FB/IG/TG conversations
        const conversation = await prisma.conversation.findFirst({
            where: { id, companyId }
        });
        if (!conversation) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        // Store snooze in metadata
        const metadata = parseJsonObject(conversation.metadata);
        metadata.snoozedUntil = snoozeUntil;

        await prisma.conversation.update({
            where: { id },
            data: {
                status: 'PENDING',
                metadata: JSON.stringify(metadata),
                updatedAt: new Date()
            }
        });

        res.json({ success: true, message: 'Conversation snoozed' });

    } catch (error) {
        console.error('❌ [UNIFIED] Error snoozing conversation:', error);
        res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ⭐ إجراءات الرسائل (نجمة / تفاعل / حذف)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Toggle / force the star flag on a thread message
 * PUT /api/v1/unified-inbox/conversations/:id/messages/:messageId/star
 */
const toggleUnifiedMessageStar = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id, messageId } = req.params;
        const prisma = getSharedPrismaClient();
        const thread = await resolveUnifiedThread(prisma, companyId, id);
        if (!thread) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        const requested = (req.body || {}).isStarred;
        let isStarred = false;
        const metadata = await applyMessageMetadataUpdate(prisma, thread, messageId, (current) => {
            isStarred = typeof requested === 'boolean' ? requested : !current.isStarred;
            current.isStarred = isStarred;
        });
        if (!metadata) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        return res.json({ success: true, data: { isStarred } });
    } catch (error) {
        console.error('❌ [UNIFIED] Error toggling message star:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Toggle the current agent's reaction on a thread message
 * PUT /api/v1/unified-inbox/conversations/:id/messages/:messageId/reaction
 */
const toggleUnifiedMessageReaction = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id, messageId } = req.params;
        const rawReaction = (req.body || {}).reaction;
        if (rawReaction === undefined || rawReaction === null) {
            return res.status(400).json({ success: false, message: 'Reaction is required' });
        }

        const userId = req.user?.id || req.user?.userId;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'Authentication required' });
        }

        const reaction = String(rawReaction).trim();
        const prisma = getSharedPrismaClient();
        const thread = await resolveUnifiedThread(prisma, companyId, id);
        if (!thread) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        let reactions = {};
        const metadata = await applyMessageMetadataUpdate(prisma, thread, messageId, (current) => {
            const existing = current.reactions && typeof current.reactions === 'object' ? current.reactions : {};
            if (reaction) {
                existing[userId] = reaction;
            } else {
                delete existing[userId];
            }
            current.reactions = existing;
            reactions = existing;
        });
        if (!metadata) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }

        return res.json({ success: true, data: { reactions } });
    } catch (error) {
        console.error('❌ [UNIFIED] Error toggling message reaction:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

/**
 * Delete a thread message (Conversation: hard delete, WhatsApp: isHidden=true)
 * DELETE /api/v1/unified-inbox/conversations/:id/messages/:messageId
 */
const deleteUnifiedMessage = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { id, messageId } = req.params;
        const prisma = getSharedPrismaClient();
        const thread = await resolveUnifiedThread(prisma, companyId, id);
        if (!thread) {
            return res.status(404).json({ success: false, message: 'Conversation not found' });
        }

        if (thread.type === 'whatsapp') {
            const message = await prisma.whatsAppMessage.findFirst({
                where: {
                    id: messageId,
                    sessionId: thread.contact.sessionId,
                    remoteJid: thread.contact.jid
                },
                select: { id: true }
            });
            if (!message) {
                return res.status(404).json({ success: false, message: 'Message not found' });
            }
            await prisma.whatsAppMessage.update({
                where: { id: message.id },
                data: { isHidden: true }
            });
            return res.json({ success: true });
        }

        const message = await prisma.message.findFirst({
            where: { id: messageId, conversationId: thread.conversation.id },
            select: { id: true }
        });
        if (!message) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }
        await prisma.message.delete({ where: { id: message.id } });
        return res.json({ success: true });
    } catch (error) {
        console.error('❌ [UNIFIED] Error deleting message:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🚫 حظر عميل (إعادة استخدام منطق الحظر القديم)
// ═══════════════════════════════════════════════════════════════════════════════

const resolveCustomerPageId = async (prisma, companyId, customerId, explicitPageId) => {
    if (explicitPageId) return String(explicitPageId);

    const conversations = await prisma.conversation.findMany({
        where: { customerId, companyId },
        orderBy: { lastMessageAt: 'desc' },
        take: 5,
        select: { metadata: true }
    });
    for (const conversation of conversations) {
        const pageId = parseJsonObject(conversation.metadata).pageId;
        if (pageId) return String(pageId);
    }

    // Single-page companies are unambiguous; multi-page companies must resolve
    // through conversation metadata to avoid blocking on the wrong page.
    const pageCount = await prisma.facebookPage.count({ where: { companyId } });
    if (pageCount === 1) {
        const onlyPage = await prisma.facebookPage.findFirst({
            where: { companyId },
            select: { pageId: true }
        });
        if (onlyPage?.pageId) return String(onlyPage.pageId);
    }
    return null;
};

const invokeLegacyCustomerBlockHandler = async (handlerName, { user, customerId, pageId, reason }) => {
    const customerController = require('./customerController');
    const handler = customerController[handlerName];
    if (typeof handler !== 'function') {
        throw new Error(`Legacy handler ${handlerName} is unavailable`);
    }

    let statusCode = 200;
    let payload = null;
    const fakeReq = { user, body: { customerId, pageId, reason }, params: {}, query: {} };
    const fakeRes = {
        status(code) { statusCode = code; return fakeRes; },
        json(body) { payload = body; return fakeRes; }
    };

    await handler(fakeReq, fakeRes);
    return { statusCode, payload };
};

/**
 * Block / unblock a customer from the inbox (reuses the legacy page-block flow,
 * falls back to the WhatsApp native block when the customer has no Facebook page).
 * PUT /api/v1/unified-inbox/customer/:customerId/block
 */
const blockUnifiedCustomer = async (req, res) => {
    try {
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const { customerId } = req.params;
        const body = req.body || {};
        const shouldBlock = body.blocked !== false;
        const prisma = getSharedPrismaClient();

        const customer = await prisma.customer.findFirst({
            where: { id: customerId, companyId },
            select: { id: true, facebookId: true }
        });
        if (!customer) {
            return res.status(404).json({ success: false, message: 'Customer not found' });
        }

        const pageId = await resolveCustomerPageId(prisma, companyId, customer.id, body.pageId);

        if (pageId) {
            const facebookPage = await prisma.facebookPage.findFirst({
                where: { pageId, companyId },
                select: { id: true }
            });
            if (!facebookPage) {
                return res.status(404).json({ success: false, message: 'Facebook page not found' });
            }

            const existingBlock = await prisma.blockedCustomersOnPage.findFirst({
                where: { facebookPageId: facebookPage.id, customerId: customer.id },
                select: { id: true }
            });

            if (shouldBlock && existingBlock) {
                return res.json({ success: true, data: { blocked: true } });
            }
            if (!shouldBlock && !existingBlock) {
                return res.json({ success: true, data: { blocked: false } });
            }

            const legacy = await invokeLegacyCustomerBlockHandler(
                shouldBlock ? 'blockCustomerOnPage' : 'unblockCustomerOnPage',
                { user: req.user, customerId: customer.id, pageId, reason: body.reason }
            );

            if (legacy.statusCode >= 400 || legacy.payload?.success === false) {
                return res.status(legacy.statusCode >= 400 ? legacy.statusCode : 422).json({
                    success: false,
                    code: 'CUSTOMER_BLOCK_FAILED',
                    message: legacy.payload?.message || legacy.payload?.error || 'تعذر تحديث حالة حظر العميل'
                });
            }

            return res.json({ success: true, data: { blocked: shouldBlock } });
        }

        // WhatsApp-only customer: reuse the WhatsApp native block flow.
        const waContact = await prisma.whatsAppContact.findFirst({
            where: { customerId: customer.id, whatsAppSession: { companyId } },
            select: { id: true, sessionId: true, jid: true }
        });

        if (!waContact) {
            if (!shouldBlock) {
                return res.json({ success: true, data: { blocked: false } });
            }
            return res.status(422).json({
                success: false,
                code: 'BLOCK_TARGET_UNRESOLVED',
                message: 'تعذر تحديد الصفحة أو محادثة واتساب لهذا العميل'
            });
        }

        const warnings = [];
        try {
            const WhatsAppManager = require('../services/whatsapp/WhatsAppManager');
            if (shouldBlock) {
                await WhatsAppManager.blockContact(waContact.sessionId, waContact.jid);
            } else {
                await WhatsAppManager.unblockContact(waContact.sessionId, waContact.jid);
            }
        } catch (waError) {
            warnings.push('تعذر تحديث حظر واتساب من الخادم؛ تم تحديث السجل المحلي فقط');
        }

        await prisma.whatsAppContact.update({
            where: { id: waContact.id },
            data: { isBlocked: shouldBlock }
        });

        return res.json({
            success: true,
            data: { blocked: shouldBlock },
            ...(warnings.length > 0 ? { warnings } : {})
        });
    } catch (error) {
        console.error('❌ [UNIFIED] Error blocking customer:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

// ═══════════════════════════════════════════════════════════════════════════════
// 🔧 Helper functions
// ═══════════════════════════════════════════════════════════════════════════════

function getPlatformIcon(channel) {
    switch (channel?.toUpperCase()) {
        case 'FACEBOOK': return '💬';
        case 'WHATSAPP': return '📱';
        case 'INSTAGRAM': return '📷';
        case 'TELEGRAM': return '✈️';
        default: return '💬';
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 📤 Export
// ═══════════════════════════════════════════════════════════════════════════════

module.exports = {
    getUnifiedConversations,
    getFolderCounts,
    getConversationById,
    getConversationMessages,
    markConversationRead,
    markAllConversationsRead,
    sendUnifiedMessage,
    updateUnifiedConversation,
    deleteUnifiedConversation,
    toggleUnifiedMessageStar,
    toggleUnifiedMessageReaction,
    deleteUnifiedMessage,
    blockUnifiedCustomer,
    getUnifiedStats,
    getCustomerProfile,
    updateCustomer,
    snoozeConversation,
    getQuickReplies,
    getSettings
};
