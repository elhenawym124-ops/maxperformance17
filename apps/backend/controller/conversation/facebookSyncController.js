/**
 * facebookSyncController.js
 * مزامنة رسائل فيسبوك (يدوي من واجهة المحادثة — يعتمد على الخدمة الموحدة facebookHistorySyncService)
 */

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { getPageToken } = require('./conversationShared');
const {
    syncFullFacebookConversationHistory,
    normalizeFacebookMessageText,
    buildFacebookMessageSignature,
} = require('../../services/facebookHistorySyncService');
const {
    getLegacyOrderSuggestion,
    approveLegacyOrderSuggestion,
    dismissLegacyOrderSuggestion,
} = require('../../services/legacyChatOrderService');

// Sync Facebook messages from Facebook Graph API (full thread, rate-limit safe)
const syncFacebookMessages = async (req, res) => {
    try {
        const { id: conversationId } = req.params;
        const companyId = req.user?.companyId;

        if (!companyId) {
            return res.status(403).json({
                success: false,
                message: 'Company ID is required'
            });
        }

        const prisma = getSharedPrismaClient();

        const conversation = await prisma.conversation.findFirst({
            where: {
                id: conversationId,
                companyId: companyId,
                channel: 'FACEBOOK'
            },
            include: {
                customer: {
                    select: {
                        id: true,
                        facebookId: true
                    }
                }
            }
        });

        if (!conversation) {
            return res.status(404).json({
                success: false,
                message: 'المحادثة غير موجودة أو ليست محادثة Facebook'
            });
        }

        if (!conversation.customer?.facebookId) {
            return res.status(400).json({
                success: false,
                message: 'العميل لا يملك معرف Facebook'
            });
        }

        let pageId = null;
        if (conversation.metadata) {
            try {
                const metadata = JSON.parse(conversation.metadata);
                pageId = metadata.pageId;
            } catch {
                // ignore parse error
            }
        }

        let pageConnectedAt = null;
        if (!pageId) {
            const defaultPage = await prisma.facebookPage.findFirst({
                where: {
                    companyId: companyId,
                    status: 'connected'
                },
                orderBy: { connectedAt: 'desc' }
            });
            if (defaultPage) {
                pageId = defaultPage.pageId;
                pageConnectedAt = defaultPage.connectedAt || null;
            }
        }

        if (!pageId) {
            return res.status(400).json({
                success: false,
                message: 'لا توجد صفحة Facebook متصلة'
            });
        }

        const pageData = await getPageToken(pageId);
        if (!pageData || !pageData.pageAccessToken) {
            return res.status(400).json({
                success: false,
                message: 'لا يمكن الوصول إلى صفحة Facebook'
            });
        }

        const requestedMaxPages = Number.parseInt(req.body?.maxPages || req.query?.maxPages, 10);
        const maxPages = Number.isFinite(requestedMaxPages) && requestedMaxPages > 0
            ? Math.min(requestedMaxPages, 40)
            : 20; // up to 1,000 messages on manual sync

        let result;
        try {
            result = await syncFullFacebookConversationHistory({
                conversationId,
                companyId,
                customerId: conversation.customer.id,
                psid: conversation.customer.facebookId,
                pageId,
                pageAccessToken: pageData.pageAccessToken,
                pageConnectedAt,
                maxPages,
                resolveMissingAttachmentUrls: true,
            });
        } catch (facebookError) {
            const errorData = facebookError.response?.data?.error;
            if (errorData) {
                if (errorData.code === 100 || errorData.type === 'OAuthException') {
                    return res.status(403).json({
                        success: false,
                        message: 'لا توجد صلاحيات كافية لجلب الرسائل من Facebook',
                        error: errorData.message || 'Facebook API permissions required',
                        info: 'تأكد من أن الصفحة لديها صلاحيات pages_messaging'
                    });
                }

                if (errorData.code === 803 || facebookError.response?.status === 404) {
                    return res.status(404).json({
                        success: false,
                        message: 'لم يتم العثور على المحادثة أو الرسائل',
                        error: errorData.message
                    });
                }
            }

            const errorMessage = errorData?.message || facebookError.message || 'فشل في جلب الرسائل من Facebook';
            return res.status(500).json({
                success: false,
                message: errorMessage,
                error: errorMessage,
                code: errorData?.code || facebookError.response?.status || 500,
                type: errorData?.type || 'UNKNOWN_ERROR'
            });
        }

        if (!result.success && result.reason === 'fb_conversation_not_found') {
            return res.status(404).json({
                success: false,
                message: 'لم يتم العثور على محادثة في Facebook لهذا العميل',
                info: 'تأكد من أن المحادثة موجودة في صفحة Facebook'
            });
        }

        if (result.alreadyRunning) {
            return res.json({
                success: true,
                message: 'جاري مزامنة هذه المحادثة بالفعل في الخلفية',
                data: {
                    alreadyRunning: true,
                    totalFetched: 0,
                    saved: 0,
                    skipped: 0,
                    errors: 0,
                }
            });
        }

        if (result.totalFetched === 0) {
            return res.status(404).json({
                success: false,
                message: 'لا توجد رسائل في هذه المحادثة',
                info: 'المحادثة موجودة ولكن لا تحتوي على رسائل'
            });
        }

        const successMessage = result.saved > 0
            ? `تم جلب ${result.saved} رسالة جديدة وتم تخطي ${result.skipped} رسالة موجودة${result.errors > 0 ? ` وفشل حفظ ${result.errors} رسالة` : ''}`
            : `تم جلب ${result.totalFetched} رسالة ولكنها موجودة مسبقاً (تم تخطي ${result.skipped} رسالة)${result.errors > 0 ? ` وفشل حفظ ${result.errors} رسالة` : ''}`;

        return res.json({
            success: true,
            message: successMessage,
            data: {
                totalFetched: result.totalFetched,
                saved: result.saved,
                skipped: result.skipped,
                errors: result.errors,
                historyComplete: result.historyComplete,
                hasPreConnectionHistory: result.hasPreConnectionHistory,
                extractedPhone: result.extractedPhone || null,
            }
        });
    } catch (error) {
        console.error('❌ [SYNC-FB-MESSAGES] Error syncing Facebook messages:', error);
        const errorMessage =
            error.response?.data?.error?.message ||
            error.message ||
            'حدث خطأ أثناء جلب الرسائل';

        return res.status(500).json({
            success: false,
            message: errorMessage,
            error: error.message || 'Unknown error',
            details: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
};

const getFacebookLegacyOrderSuggestion = async (req, res) => {
    try {
        const { id: conversationId } = req.params;
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const forceRefresh = req.query?.refresh === 'true' || req.query?.refresh === '1';
        const data = await getLegacyOrderSuggestion(companyId, conversationId, { forceRefresh });
        return res.json({ success: true, data });
    } catch (error) {
        const status = error.statusCode || 500;
        return res.status(status).json({
            success: false,
            message: error.message || 'تعذر فحص الطلبات القديمة في المحادثة',
        });
    }
};

const approveFacebookLegacyOrderSuggestion = async (req, res) => {
    try {
        const { id: conversationId } = req.params;
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const userName = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ').trim() || req.user?.email || null;
        const result = await approveLegacyOrderSuggestion({
            companyId,
            conversationId,
            userId: req.user?.id || null,
            userName,
            overrides: req.body || {},
        });

        if (!result.success) {
            return res.status(result.duplicate ? 409 : 400).json(result);
        }

        return res.status(201).json(result);
    } catch (error) {
        const status = error.statusCode || 500;
        return res.status(status).json(
            error.payload || {
                success: false,
                message: error.message || 'تعذر اعتماد وتسجيل الطلب القديم',
            },
        );
    }
};

const dismissFacebookLegacyOrderSuggestion = async (req, res) => {
    try {
        const { id: conversationId } = req.params;
        const companyId = req.user?.companyId;
        if (!companyId) {
            return res.status(403).json({ success: false, message: 'Company ID is required' });
        }

        const result = await dismissLegacyOrderSuggestion({
            companyId,
            conversationId,
            userId: req.user?.id || null,
        });
        return res.json(result);
    } catch (error) {
        const status = error.statusCode || 500;
        return res.status(status).json({
            success: false,
            message: error.message || 'تعذر تجاهل مقترح الطلب القديم',
        });
    }
};

module.exports = {
    syncFacebookMessages,
    getFacebookLegacyOrderSuggestion,
    approveFacebookLegacyOrderSuggestion,
    dismissFacebookLegacyOrderSuggestion,
    __testables: {
        normalizeFacebookMessageText,
        buildFacebookMessageSignature
    }
};
