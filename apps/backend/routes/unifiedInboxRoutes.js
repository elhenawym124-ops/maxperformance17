/**
 * unifiedInboxRoutes.js
 * مسارات الصندوق الموحد - Unified Reply Center API
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { conversationAccessGuard } = require('../middleware/numberAccessGuard');
const unifiedInboxController = require('../controller/unifiedInboxController');
const aiReplyAssistController = require('../controller/conversation/aiReplyAssistController');
const whatsappInboxController = require('../controller/whatsappInboxController');

// Auth stack shared by every unified-inbox route.
const auth = [
    verifyToken.authenticateToken,
    checkAppAccess('unified-inbox')
];

// `conversationAccessGuard` reads `req.params.conversationId`; adapt `:id`
// routes that want number-level access checks to it without touching the
// guard (or the existing /:conversationId/correct route).
const conversationAccessGuardById = (req, res, next) => {
    if (!req.params.conversationId && req.params.id && !String(req.params.id).startsWith('wa_')) {
        req.params.conversationId = req.params.id;
    }
    return conversationAccessGuard(req, res, next);
};

// ═══════════════════════════════════════════════════════════════════════════════
// 📋 المحادثات
// ═══════════════════════════════════════════════════════════════════════════════

// Get unified conversations (all platforms)
router.get('/conversations', ...auth, unifiedInboxController.getUnifiedConversations);

// ⚠️ Static routes MUST stay before the `/:id` routes below.
// Get per-folder / per-channel counts
router.get('/folders/counts', ...auth, unifiedInboxController.getFolderCounts);

// Mark all conversations in scope as read
router.post('/conversations/read-all', ...auth, unifiedInboxController.markAllConversationsRead);

// Get a single conversation (supports `wa_<contactId>` ids)
router.get('/conversations/:id', ...auth, unifiedInboxController.getConversationById);

// Update conversation (status, assignment, AI, pin, mute, ...)
router.put('/conversations/:id', ...auth, unifiedInboxController.updateUnifiedConversation);

// Delete conversation
router.delete('/conversations/:id', ...auth, unifiedInboxController.deleteUnifiedConversation);

// Mark a conversation as read
router.post('/conversations/:id/read', ...auth, unifiedInboxController.markConversationRead);

// Snooze conversation
router.post('/conversations/:id/snooze', ...auth, unifiedInboxController.snoozeConversation);

// Get messages for a specific conversation
router.get('/conversations/:id/messages', ...auth, unifiedInboxController.getConversationMessages);

// Send a message to a conversation
router.post('/conversations/:id/messages', ...auth, unifiedInboxController.sendUnifiedMessage);

// AI reply draft — suggestion only, never sends (merchant edits, then sends above)
router.post('/conversations/:id/ai/draft', ...auth, aiReplyAssistController.generateDraft);

// AI reply — compose + send in one click (goes through the inbox outbound path)
router.post('/conversations/:id/ai/send', ...auth, aiReplyAssistController.generateAndSend);

// ═══════════════════════════════════════════════════════════════════════════════
// 🕘 ردود الفائت — unreplied conversations inside the channel window
// ═══════════════════════════════════════════════════════════════════════════════

router.get('/ai-catchup/candidates', ...auth, aiReplyAssistController.getCatchUpCandidates);
router.post('/ai-catchup/run', ...auth, aiReplyAssistController.startCatchUp);
router.get('/ai-catchup/runs/:runId', ...auth, aiReplyAssistController.getCatchUpRun);

// ═══════════════════════════════════════════════════════════════════════════════
// ⭐ إجراءات الرسائل
// ═══════════════════════════════════════════════════════════════════════════════

router.put('/conversations/:id/messages/:messageId/star', ...auth, unifiedInboxController.toggleUnifiedMessageStar);
router.put('/conversations/:id/messages/:messageId/reaction', ...auth, unifiedInboxController.toggleUnifiedMessageReaction);
router.delete('/conversations/:id/messages/:messageId', ...auth, unifiedInboxController.deleteUnifiedMessage);

// ═══════════════════════════════════════════════════════════════════════════════
// ✏️ تصحيح رد الوكيل AI (يعمل على جميع المنصات)
// ═══════════════════════════════════════════════════════════════════════════════

// Correct an AI-generated message (works for all platforms)
router.post('/conversations/:conversationId/messages/:messageId/correct',
    ...auth,
    conversationAccessGuardById,
    whatsappInboxController.correctMessage
);

// ═══════════════════════════════════════════════════════════════════════════════
// 👤 العملاء
// ═══════════════════════════════════════════════════════════════════════════════

// Block / unblock a customer (page-block + WhatsApp fallback, tenant-scoped)
router.put('/customer/:customerId/block', ...auth, unifiedInboxController.blockUnifiedCustomer);

// Get customer profile
router.get('/customer/:customerId', ...auth, unifiedInboxController.getCustomerProfile);

// Update customer (notes, etc.)
router.put('/customer/:customerId', ...auth, unifiedInboxController.updateCustomer);

// ═══════════════════════════════════════════════════════════════════════════════
// 📊 إحصائيات
// ═══════════════════════════════════════════════════════════════════════════════

// Get unified inbox stats
router.get('/stats', ...auth, unifiedInboxController.getUnifiedStats);

// ═══════════════════════════════════════════════════════════════════════════════
// ⚡ الردود السريعة
// ═══════════════════════════════════════════════════════════════════════════════

// Get quick replies
router.get('/quick-replies',
    ...auth,
    unifiedInboxController.getQuickReplies
);

// ═══════════════════════════════════════════════════════════════════════════════
// ⚙️ الإعدادات
// ═══════════════════════════════════════════════════════════════════════════════

// Get unified inbox settings
router.get('/settings', ...auth, unifiedInboxController.getSettings);

module.exports = router;
