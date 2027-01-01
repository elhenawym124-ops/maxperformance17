const express = require('express');
const router = express.Router();
const multer = require('multer');
const agencyController = require('../controller/agencyController');
const agencyProposalController = require('../controller/agencyProposalController');
const agencyBlueprintController = require('../controller/agencyBlueprintController');
const agencyAdsCopilotService = require('../services/agencyAdsCopilotService');
const agencyVaultService = require('../services/agencyVaultService');
const agencyActivityController = require('../controller/agencyActivityController');
const agencyClientExpensesController = require('../controller/agencyClientExpensesController');
const agencyActivityRecorder = require('../middleware/agencyActivityRecorder');
const verifyToken = require('../utils/verifyToken');
const { checkAppAccess } = require('../middleware/checkAppAccess');
const { requirePermission } = require('../middleware/rbacMiddleware');
const { isAdminInPerson } = require('../services/roleAssignmentGuard');
const { extractSubdomainMiddleware } = require('../middleware/subdomainMiddleware');

// Meta CSV upload (in-memory only — لا كتابة على الديسك، والملف يُقرأ كنص)
const csvUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
});

// Public portal routes for clients to review and approve (no authentication needed)
router.get('/public/approval/:token', agencyController.getPublicApproval);
router.post('/public/approval/:token', agencyController.respondPublicApproval);
router.get('/public-approval/:token', agencyController.getPublicApproval);
router.post('/public-approval/:token', agencyController.respondPublicApproval);

// Public interactive growth proposal & pitch deck (no authentication needed)
router.get('/public/proposal/:slugOrToken', extractSubdomainMiddleware, agencyProposalController.getPublicProposal);
router.post('/public/proposal/:slugOrToken/accept', extractSubdomainMiddleware, agencyProposalController.acceptPublicProposal);

// Public client invoice page (signed token — no authentication needed)
router.get('/public/invoice/:token', agencyController.getPublicInvoice);
router.get('/public/invoice/:token/pdf', agencyController.downloadPublicInvoicePdf);

// Public white-label performance report (same signed token scope as the invoice)
router.get('/public/report/:token', agencyController.getPublicReport);
router.get('/public/report/:token/pdf', agencyController.downloadPublicReportPdf);

// Public client portal — report + invoices + approvals on one signed link
router.get('/public/portal/:token', agencyController.getPublicClientPortal);

// Authenticated Agency Hub routes
const agencyAuth = [verifyToken.authenticateToken, checkAppAccess('marketing-agency-pro')];

// سجل النشاط — كل عملية كتابة ناجحة على الوكالة بتتسجل تلقائيًا هنا.
router.use(agencyActivityRecorder);
router.get('/activity', agencyAuth, agencyActivityController.getActivityLog);

router.get('/overview', agencyAuth, agencyController.getAgencyOverview);

// Scheduled agency tasks, reminders & client visits
router.get('/tasks', agencyAuth, agencyController.getAgencyTasks);
router.post('/tasks', agencyAuth, agencyController.createAgencyTask);
router.patch('/tasks/:taskId', agencyAuth, agencyController.updateAgencyTask);
router.delete('/tasks/:taskId', agencyAuth, agencyController.deleteAgencyTask);

// Client portfolio management
router.get('/clients', agencyAuth, agencyController.getClients);
router.get('/team', agencyAuth, agencyController.getAgencyTeam);
router.post('/clients', agencyAuth, agencyController.createClient);
router.post('/clients/restore', agencyAuth, agencyController.restoreClient);
router.put('/clients/:clientId', agencyAuth, agencyController.updateClient);
router.delete('/clients/:clientId', agencyAuth, agencyActivityRecorder.peekClientName, agencyController.deleteClient);

// دفتر حسابات العملاء (أتعاب/أمانة إعلانات) — بناء/إعادة بناء من البيانات الحالية
router.post(
    '/accounts/backfill',
    agencyAuth,
    requirePermission('settings.manage'),
    agencyController.backfillClientAccounts
);

// محفظة العميل: الأرصدة + آخر الحركات
router.get('/clients/:clientId/accounts', agencyAuth, agencyController.getClientAccounts);

// Performance & manual entry (Daily & Monthly for on-platform and off-platform clients)
router.post('/clients/:clientId/performance', agencyAuth, agencyController.logClientPerformance);
router.delete('/clients/:clientId/daily-logs/:date', agencyAuth, agencyController.deleteDailyLog);

// Real Meta Ads spend sync (reads client.adAccountId + company Meta token — no manual numbers)
router.post('/clients/:clientId/sync-meta', agencyAuth, agencyController.syncClientMetaSpend);

// CSV fallback import (Meta report: Date, Campaign Name, Amount Spent, Purchases)
// يقبل multipart (حقل file) أو JSON { csv: "..." } أو نص CSV خام.
router.post(
    '/clients/:clientId/import-csv',
    agencyAuth,
    csvUpload.single('file'),
    express.text({ type: ['text/csv', 'text/plain'], limit: '10mb' }),
    agencyController.importClientCsv
);

// Extra billable services / add-on line items (logo design, video, photoshoot, expenses)
router.post('/clients/:clientId/extra-services', agencyAuth, agencyController.addExtraService);
router.delete('/clients/:clientId/extra-services/:serviceId', agencyAuth, agencyController.deleteExtraService);
router.post('/clients/:clientId/payments', agencyAuth, agencyController.addClientPayment);
router.delete('/clients/:clientId/payments/:paymentId', agencyAuth, agencyController.deleteClientPayment);

// مصروفات العميل المباشرة — جانب التكلفة في تقرير أرباح كل عميل
router.post('/clients/:clientId/expenses', agencyAuth, agencyClientExpensesController.addClientExpense);
router.post(
    '/clients/:clientId/expenses/:expenseId/confirm',
    agencyAuth,
    requirePermission('treasury.expenses.create'),
    agencyClientExpensesController.confirmClientExpense
);
router.delete('/clients/:clientId/expenses/:expenseId', agencyAuth, agencyClientExpensesController.deleteClientExpense);
router.get('/services', agencyAuth, agencyController.getAgencyServices);
router.post('/services', agencyAuth, agencyController.createAgencyService);
router.delete('/services/:serviceId', agencyAuth, agencyController.deleteAgencyService);
router.put('/clients/:clientId/services', agencyAuth, agencyController.updateClientServices);

// Billing statements & invoices
router.get('/invoices', agencyAuth, agencyController.getInvoices);
router.get('/invoices/export/:format', agencyAuth, agencyController.downloadInvoicesExport);
router.post('/invoices/share-link', agencyAuth, agencyController.createInvoiceShareLink);
router.get('/invoices/:clientId/export/:format', agencyAuth, agencyController.downloadInvoiceExport);
router.patch('/clients/:clientId/invoices/:month/status', agencyAuth, agencyController.toggleInvoiceStatus);

// تقرير أداء العميل (White-label) — شاشة + PDF + رابط عام
router.get('/clients/:clientId/report', agencyAuth, agencyController.getClientReport);
router.get('/clients/:clientId/report/pdf', agencyAuth, agencyController.downloadClientReportPdf);
router.post('/clients/:clientId/report/share-link', agencyAuth, agencyController.createReportShareLink);
router.post('/clients/:clientId/portal-link', agencyAuth, agencyController.createClientPortalLink);

// Creative approval pipeline
router.get('/approvals', agencyAuth, agencyController.getApprovals);
router.post('/approvals', agencyAuth, agencyController.createApproval);
router.put('/approvals/:approvalId', agencyAuth, agencyController.updateApproval);
router.delete('/approvals/:approvalId', agencyAuth, agencyController.deleteApproval);

// الأرشيف — حذف على خطوتين: أرشفة، وبعدها استرجاع أو حذف نهائي (تلقائي بعد 30 يوم)
router.get('/archive', agencyAuth, agencyController.getArchive);
router.post('/archive/:entryId/restore', agencyAuth, agencyController.restoreArchived);
router.delete('/archive/:entryId', agencyAuth, agencyController.purgeArchived);

// Interactive Growth Proposals & Pitch Decks
router.get('/proposals', agencyAuth, agencyProposalController.getProposals);
router.post('/proposals', agencyAuth, agencyProposalController.createProposal);
router.post('/proposals/seed-codetreps', agencyAuth, agencyProposalController.generateCodeTrepsProposal);
router.get('/proposals/:proposalId', agencyAuth, agencyProposalController.getProposal);
router.put('/proposals/:proposalId', agencyAuth, agencyProposalController.updateProposal);
router.delete('/proposals/:proposalId', agencyAuth, agencyProposalController.deleteProposal);

// Visual Identity & AI Brand Kit Directives
router.get('/visual-identity', agencyAuth, agencyController.getVisualIdentity);
router.put('/visual-identity', agencyAuth, agencyController.updateVisualIdentity);

// Agency Settings — ملف الوكالة / الفوترة / التشغيل
router.get('/settings', agencyAuth, agencyController.getAgencySettings);
router.put('/settings', agencyAuth, requirePermission('settings.manage'), agencyController.updateAgencySettings);

// Finance bridge — ربط الوكالة بالخزينة
// القراءة متاحة لأي مستخدم عنده أداة الوكالة (عشان شاشة الفواتير ماتكسرش)،
// وأي حركة فلوس فعلية محتاجة صلاحية خزينة صريحة.
router.get('/finance/policy', agencyAuth, agencyController.getFinancePolicy);
router.put('/finance/policy', agencyAuth, requirePermission('settings.manage'), agencyController.updateFinancePolicy);
router.get('/finance/collections', agencyAuth, agencyController.getFinanceCollections);
router.post(
    '/finance/collections/:paymentId/confirm',
    agencyAuth,
    requirePermission('treasury.expenses.create'),
    agencyController.confirmCollection
);
router.post(
    '/finance/collections/:paymentId/void',
    agencyAuth,
    requirePermission('treasury.expenses.approve'),
    agencyController.voidCollection
);

// إعادة محاولة الترحيل لدفعة فشل ترحيلها (idempotent)
router.post(
    '/finance/collections/:paymentId/retry',
    agencyAuth,
    requirePermission('settings.manage'),
    agencyController.retryCollection
);

// ── Multi-Client Agency Ad Hub (Per-Client Ad Profile, Drafts, Publish, Actions & Portfolio Digest) ──
const agencyAdsHubService = require('../services/agencyAdsHubService');

router.get('/ads/portfolio-digest', agencyAuth, async (req, res) => {
    try {
        const days = Math.max(1, Math.min(90, Number(req.query?.days) || 7));
        const digest = await agencyAdsHubService.buildPortfolioAdsDigest({
            agencyCompanyId: req.user.companyId,
            days,
        });
        return res.json({ success: true, data: digest });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message });
    }
});

router.get('/clients/:clientId/ad-profile', agencyAuth, async (req, res) => {
    try {
        const profile = await agencyAdsHubService.getClientAdProfile({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
        });
        return res.json({ success: true, data: profile });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message });
    }
});

router.put('/clients/:clientId/ad-profile', agencyAuth, async (req, res) => {
    try {
        const profile = await agencyAdsHubService.updateClientAdProfile({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            patch: req.body || {},
        });
        return res.json({ success: true, data: profile });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message });
    }
});

router.get('/clients/:clientId/ads/drafts', agencyAuth, async (req, res) => {
    try {
        const drafts = await agencyAdsHubService.listClientAdDrafts({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
        });
        return res.json({ success: true, data: drafts });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message });
    }
});

router.post('/clients/:clientId/ads/draft', agencyAuth, async (req, res) => {
    try {
        const draft = await agencyAdsHubService.createClientAdDraft({
            ...(req.body || {}),
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            createdByUserId: req.user?.id || null,
        });
        return res.status(201).json({ success: true, data: draft });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, code: error.code, error: error.message });
    }
});

router.post('/clients/:clientId/ads/publish', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsHubService.publishClientAdDraft({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            draftId: String(req.body?.draftId || '').trim(),
            userId: req.user?.id || null,
        });
        return res.json(result);
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, code: error.code, error: error.message });
    }
});

router.post('/clients/:clientId/ads/action', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsHubService.executeClientAdAction({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            platform: req.body?.platform || 'meta',
            actionType: req.body?.actionType,
            campaignId: req.body?.campaignId,
            currentDailyBudget: req.body?.currentDailyBudget,
            newDailyBudget: req.body?.newDailyBudget,
            confirmedByAdmin: Boolean(req.body?.confirmedByAdmin),
            userId: req.user?.id || null,
        });
        return res.json(result);
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, code: error.code, error: error.message });
    }
});

// Agency Layered Blueprints (Playbooks), Live Sync, Workspace Provisioning & Day-1 Onboarding Audit
router.get('/blueprints', agencyAuth, agencyBlueprintController.listBlueprints);
router.post('/blueprints', agencyAuth, agencyBlueprintController.createBlueprint);
router.put('/blueprints/:blueprintId', agencyAuth, agencyBlueprintController.updateBlueprint);
router.delete('/blueprints/:blueprintId', agencyAuth, agencyBlueprintController.deleteBlueprint);
router.post('/blueprints/:blueprintId/push-update', agencyAuth, agencyBlueprintController.pushBlueprintUpdate);
router.post('/clients/:clientId/provision-workspace', agencyAuth, agencyBlueprintController.provisionClientWorkspace);
router.post('/clients/:clientId/apply-blueprint', agencyAuth, agencyBlueprintController.applyBlueprintToClient);
router.post('/clients/:clientId/onboarding-audit', agencyAuth, agencyBlueprintController.runDay1OnboardingAudit);

// Agency Partnerships (Client-Approved Multi-Module Company Management)
const agencyPartnershipService = require('../services/agencyPartnershipService');

router.get('/partnerships', agencyAuth, async (req, res) => {
    try {
        const list = await agencyPartnershipService.listAgencyPartnerships({
            agencyCompanyId: req.user.companyId,
        });
        return res.json({ success: true, data: list, moduleCatalog: Object.values(agencyPartnershipService.MODULE_DEFS) });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/partnerships', agencyAuth, async (req, res) => {
    try {
        const roleUpper = String(req.user?.role || '').toUpperCase();
        const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
        const askingUserId = roleUpper === 'AI_SERVICE' ? headerAsker : (req.user?.id || null);
        const created = await agencyPartnershipService.createPartnershipRequest({
            agencyCompanyId: req.user.companyId,
            askingUserId,
            userRole: req.user.role,
            targetCompanyIdentifier: req.body?.targetCompanyIdentifier || req.body?.targetCompanyId || null,
            clientId: req.body?.clientId || null,
            requestedModules: req.body?.requestedModules || {},
            note: req.body?.note || '',
            operatorUserIds: req.body?.operatorUserIds || null,
        });
        return res.status(201).json({ success: true, message: 'تم إنشاء طلب الشراكة بنجاح', data: created });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
});

router.post('/partnerships/:partnershipId/revoke', agencyAuth, async (req, res) => {
    try {
        const roleUpper = String(req.user?.role || '').toUpperCase();
        const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
        const actorUserId = roleUpper === 'AI_SERVICE' ? (headerAsker || req.user?.id || null) : (req.user?.id || null);
        const revoked = await agencyPartnershipService.revokePartnership({
            partnershipId: req.params.partnershipId,
            agencyCompanyIdHint: req.user.companyId,
            actorUserId,
            actorRole: req.user?.role,
            actorCompanyId: req.user.companyId,
            reason: req.body?.reason || '',
        });
        return res.json({ success: true, message: 'تم إنهاء الشراكة بنجاح', data: revoked });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
});

router.post('/clients/:clientId/link-partnership', agencyAuth, async (req, res) => {
    try {
        const roleUpper = String(req.user?.role || '').toUpperCase();
        const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
        const actorUserId = roleUpper === 'AI_SERVICE' ? (headerAsker || req.user?.id || null) : (req.user?.id || null);
        const result = await agencyPartnershipService.linkClientToPartnership({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            partnershipId: req.body?.partnershipId || null,
            adAccountId: req.body?.adAccountId || null,
            actorUserId,
            actorRole: req.user?.role,
        });
        return res.json({ success: true, message: 'تم ربط العميل بالشراكة النشطة بنجاح', data: result });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, code: error.code || null, message: error.message });
    }
});

router.get('/clients/:clientId/orders-summary', agencyAuth, async (req, res) => {
    try {
        const roleUpper = String(req.user?.role || '').toUpperCase();
        const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
        const actorUserId = roleUpper === 'AI_SERVICE' ? (headerAsker || req.user?.id || null) : (req.user?.id || null);
        const summary = await agencyPartnershipService.getPartnerClientOrdersSummary({
            agencyCompanyId: req.user.companyId,
            clientId: req.params.clientId,
            month: req.query?.month || null,
            from: req.query?.from || null,
            to: req.query?.to || null,
            actorUserId,
        });
        return res.json({ success: true, data: summary });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, code: error.code || null, message: error.message });
    }
});

router.get('/partnerships/:partnershipId/audit', agencyAuth, async (req, res) => {
    try {
        const logs = await agencyPartnershipService.getPartnershipAuditLog({
            partnershipId: req.params.partnershipId,
            requesterCompanyId: req.user.companyId,
            limit: req.query?.limit,
        });
        return res.json({ success: true, data: logs });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
});

router.post('/partnerships/authorize-agent-access', agencyAuth, async (req, res) => {
    try {
        const roleUpper = String(req.user?.role || '').toUpperCase();
        const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
        const askingUserId = roleUpper === 'AI_SERVICE' ? headerAsker : (req.user?.id || null);
        const result = await agencyPartnershipService.authorizePartnerAgentAccess({
            agencyCompanyId: req.user.companyId,
            client: req.body?.client || null,
            partnershipId: req.body?.partnershipId || null,
            clientId: req.body?.clientId || null,
            clientCompanyId: req.body?.clientCompanyId || null,
            action: req.body?.action || 'LIST_AGENTS',
            targetRole: req.body?.targetRole || null,
            agentId: req.body?.agentId || null,
            agentName: req.body?.agentName || null,
            summary: req.body?.summary || null,
            askingUserId,
        });
        return res.json({ success: true, data: result });
    } catch (error) {
        return res.status(error.statusCode || 400).json({
            success: false,
            code: error.code || null,
            message: error.message,
            availablePartners: error.availablePartners || undefined,
        });
    }
});

// Cross-Client Agency Ads Copilot (Portfolio Digest + Quick-Reply Pending Actions + Spend-Guarded Execution)
router.get('/copilot/digest', agencyAuth, async (req, res) => {
    try {
        const digest = await agencyAdsCopilotService.buildPortfolioAdsDigest({
            agencyCompanyId: req.user.companyId,
            userId: req.user.id,
            days: Number(req.query.days) || 7,
        });
        res.json({ success: true, data: digest });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/copilot/digest-deliver', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsCopilotService.deliverPortfolioDigestToAdmins({
            agencyCompanyId: req.user.companyId,
            userId: req.user.id,
            days: Number(req.body?.days) || 7,
        });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.get('/copilot/pending', agencyAuth, async (req, res) => {
    try {
        const pending = await agencyAdsCopilotService.getPendingCopilotActions({
            agencyCompanyId: req.user.companyId,
        });
        res.json({ success: true, data: pending });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/copilot/execute-pending', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsCopilotService.executePendingActions({
            agencyCompanyId: req.user.companyId,
            userId: req.user.id,
            userRole: req.user.role,
            indices: req.body?.indices,
            runAll: Boolean(req.body?.runAll),
            campaignOverrides: req.body?.campaignOverrides || {},
            confirmedByAdmin: Boolean(req.body?.confirmedByAdmin),
        });
        res.json({ success: result.success !== false, data: result });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/copilot/execute', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsCopilotService.executeClientAdAction({
            agencyCompanyId: req.user.companyId,
            userId: req.user.id,
            userRole: req.user.role,
            ...req.body,
        });
        res.json({ success: result.success !== false, data: result });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/copilot/digest-schedule', agencyAuth, async (req, res) => {
    try {
        const result = await agencyAdsCopilotService.toggleAgencyDigestSchedule({
            agencyCompanyId: req.user.companyId,
            ...req.body,
        });
        res.json({ success: true, data: result });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

// ── Agency Credentials Vault (خزنة الاعتمادات المشفّرة — مقنّعة دائمًا، بدون كشف النص الصريح) ──
router.get('/vault', agencyAuth, async (req, res) => {
    try {
        const companyId = req.user.companyId;
        const includeRevoked = req.query.includeRevoked !== 'false';
        const [credentials, requests, canReveal] = await Promise.all([
            agencyVaultService.listVaultEntries(companyId, {
                clientId: req.query.clientId || null,
                credentialType: req.query.credentialType || null,
                includeRevoked,
            }),
            agencyVaultService.listVaultRequests(companyId, {
                status: req.query.requestStatus || 'PENDING',
            }),
            isAdminInPerson(req.user, companyId),
        ]);
        res.json({
            success: true,
            data: {
                credentials,
                requests,
                credentialTypes: agencyVaultService.CREDENTIAL_TYPE_LABELS,
                canReveal,
            },
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
});

router.post('/vault', agencyAuth, requirePermission('settings.manage'), async (req, res) => {
    try {
        const actorName = [req.user.firstName, req.user.lastName].filter(Boolean).join(' ').trim() || req.user.email || null;
        const entry = await agencyVaultService.createVaultEntry(req.user.companyId, {
            label: req.body?.label,
            credentialType: req.body?.credentialType,
            secret: req.body?.secret,
            clientId: req.body?.clientId || null,
            clientName: req.body?.clientName || null,
            username: req.body?.username || null,
            targetUrl: req.body?.targetUrl || null,
            expiresAt: req.body?.expiresAt || null,
            requestId: req.body?.requestId || null,
            actorUserId: req.user.id || null,
            actorName,
        });
        res.status(201).json({ success: true, data: entry });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'VAULT_CREATE_FAILED',
            message: error.message,
        });
    }
});

// Owner or admin in person only: no agent, API key or stand-in session ever gets a password.
router.post('/vault/:credentialId/reveal', agencyAuth, async (req, res) => {
    try {
        if (!(await isAdminInPerson(req.user, req.user.companyId))) {
            return res.status(403).json({
                success: false,
                code: 'ADMIN_ONLY',
                message: 'إظهار كلمات السر متاح لمالك الشركة أو مديرها العام بس',
            });
        }
        const actorName = [req.user.firstName, req.user.lastName].filter(Boolean).join(' ').trim() || req.user.email || null;
        const password = await agencyVaultService.revealPassword(req.user.companyId, req.params.credentialId, {
            accountPassword: req.body?.accountPassword,
            actorUserId: req.user.id,
            actorName,
        });
        res.set('Cache-Control', 'no-store');
        res.json({ success: true, data: { password } });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'VAULT_REVEAL_FAILED',
            message: error.statusCode ? error.message : 'تعذر إظهار كلمة السر',
        });
    }
});

router.post('/vault/:credentialId/revoke', agencyAuth, requirePermission('settings.manage'), async (req, res) => {
    try {
        const actorName = [req.user.firstName, req.user.lastName].filter(Boolean).join(' ').trim() || req.user.email || null;
        const entry = await agencyVaultService.revokeVaultEntry(
            req.user.companyId,
            req.params.credentialId,
            {
                actorUserId: req.user.id || null,
                actorName,
                reason: req.body?.reason || null,
            },
        );
        res.json({ success: true, data: entry });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'VAULT_REVOKE_FAILED',
            message: error.message,
        });
    }
});

router.post('/vault/requests', agencyAuth, async (req, res) => {
    try {
        const actorName = [req.user.firstName, req.user.lastName].filter(Boolean).join(' ').trim() || req.user.email || null;
        const request = await agencyVaultService.createVaultRequest(req.user.companyId, {
            label: req.body?.label,
            credentialType: req.body?.credentialType,
            clientId: req.body?.clientId || null,
            clientName: req.body?.clientName || null,
            reason: req.body?.reason || null,
            agentName: req.body?.agentName || actorName || 'وكيل الوكالة',
            userId: req.user.id || null,
        });
        res.status(201).json({ success: true, data: request });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'VAULT_REQUEST_FAILED',
            message: error.message,
        });
    }
});

router.delete('/vault/requests/:requestId', agencyAuth, requirePermission('settings.manage'), async (req, res) => {
    try {
        const cancelled = await agencyVaultService.cancelVaultRequest(
            req.user.companyId,
            req.params.requestId,
        );
        res.json({ success: true, data: cancelled });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'VAULT_REQUEST_CANCEL_FAILED',
            message: error.message,
        });
    }
});

module.exports = router;
