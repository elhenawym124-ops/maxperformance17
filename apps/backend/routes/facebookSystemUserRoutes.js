/**
 * facebookSystemUserRoutes.js
 * واجهات إدارة توكن System User الدائم (مصدر الحقيقة الوحيد لتوكنات System User).
 *
 * المصادقة: verifyToken.authenticateToken على كل المسارات
 * التفويض:
 *  - النطاق المركزي (CENTRAL): يمر إجباريًا عبر requireSuperAdmin
 *  - كتابة/حذف/مزامنة نطاق الشركة (TENANT): OWNER | MANAGER | COMPANY_ADMIN | SUPER_ADMIN
 *
 * ⚠️ كتابة TENANT مقيدة بـ req.user.companyId دائمًا (منع كتابة عابرة للشركات).
 * ⚠️ لا يُرجِع أي مسار قيمة التوكن الخام في الاستجابة أبدًا.
 */

const express = require("express");
const router = express.Router();
const verifyToken = require("../utils/verifyToken");
const { requireSuperAdmin } = require("../middleware/superAdminMiddleware");
const {
  saveSystemUserToken,
  clearSystemUserToken,
  getSystemUserTokenStatus,
  resolveEffectiveSystemUserToken,
  listPagesForSystemUserToken,
  listAdAccountsForSystemUserToken,
  syncAdAccountsForSystemUserToken,
  validateSystemUserTokenWithGraph,
} = require("../services/facebookSystemUserTokenService");

const TENANT_MANAGE_ROLES = new Set([
  "OWNER",
  "MANAGER",
  "COMPANY_ADMIN",
  "SUPER_ADMIN",
]);

const normalizeScope = (value) =>
  String(value || "").trim().toUpperCase() === "CENTRAL" ? "CENTRAL" : "TENANT";

const clearAdsAccountsMemoryCache = (companyId) => {
  if (!companyId) return;
  try {
    const { adAccountsMemoryCache } = require("../controller/facebookAds/_shared/constants");
    if (adAccountsMemoryCache?.delete) adAccountsMemoryCache.delete(companyId);
  } catch (_) {}
};

// بوابة التفويض: CENTRAL للسوبر أدمن، وTENANT لمدراء/مالكي الشركة
const authorizeSystemUserMutation = (req, res, next) => {
  const scope = normalizeScope(req.body?.scope || req.query?.scope);
  if (scope === "CENTRAL") {
    return requireSuperAdmin(req, res, next);
  }
  const role = req.user?.role ? String(req.user.role).trim().toUpperCase() : null;
  if (role && !TENANT_MANAGE_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      error: "INSUFFICIENT_ROLE",
      message: "غير مصرح لك بتعديل توكن السيستم يوزر",
    });
  }
  return next();
};

const authorizeTenantAdsManage = (req, res, next) => {
  const role = req.user?.role ? String(req.user.role).trim().toUpperCase() : null;
  if (role && !TENANT_MANAGE_ROLES.has(role)) {
    return res.status(403).json({
      success: false,
      error: "INSUFFICIENT_ROLE",
      message: "غير مصرح لك بمزامنة الحسابات الإعلانية",
    });
  }
  return next();
};

const sanitizeTokenMeta = (token) => {
  if (!token || typeof token !== "object") return null;
  return {
    id: token.id || null,
    scope: token.scope || null,
    mode: token.mode || null,
    appKey: token.appKey || null,
    appId: token.appId || null,
    label: token.label || null,
    tokenLast4: token.tokenLast4 || null,
  };
};

// حالة الإعداد: التوكنات النشطة للشركة + المركزي + التوكن الفعّال + حالة التطبيقين (بدون كشف التوكن)
router.get("/status", verifyToken.authenticateToken, async (req, res) => {
  try {
    const companyId = req.user?.companyId || null;
    const status = await getSystemUserTokenStatus(companyId);
    return res.json({ success: true, ...status });
  } catch (error) {
    console.error("❌ [FB-SYSTEM-USER] status error:", error.message);
    return res.status(500).json({ success: false, error: "FAILED_TO_LOAD_STATUS" });
  }
});

// حفظ توكن: TENANT للشركة الحالية، أو CENTRAL للسوبر أدمن، مع دعم appKey (primary | growth | standalone)
router.post(
  "/token",
  verifyToken.authenticateToken,
  authorizeSystemUserMutation,
  async (req, res) => {
    try {
      const scope = normalizeScope(req.body?.scope);
      const targetCompanyId = scope === "CENTRAL" ? null : req.user?.companyId;

      if (scope === "TENANT" && !targetCompanyId) {
        return res.status(400).json({ success: false, error: "COMPANY_ID_REQUIRED" });
      }

      const saved = await saveSystemUserToken({
        companyId: targetCompanyId,
        scope,
        token: req.body?.token,
        mode: req.body?.mode,
        label: req.body?.label || null,
        businessId: req.body?.businessId || null,
        appId: req.body?.appId || null,
        appKey: req.body?.appKey || null,
        priority: req.body?.priority,
        keepExisting: req.body?.keepExisting === true,
        replaceTokenId: req.body?.replaceTokenId || null,
        createdBy: req.user?.id || req.user?.sub || null,
        validate: true,
      });

      const callerCompanyId = req.user?.companyId || null;
      clearAdsAccountsMemoryCache(callerCompanyId);

      let adAccountsSync = null;
      if (req.body?.syncAdAccounts === true && callerCompanyId) {
        adAccountsSync = await syncAdAccountsForSystemUserToken(callerCompanyId, {
          tokenId: saved?.id || null,
          appKey: saved?.appKey || req.body?.appKey || null,
          userId: req.user?.id || req.user?.sub || null,
        }).catch((syncErr) => ({
          syncedCount: 0,
          adAccounts: [],
          reason: "SYNC_FAILED",
          error: { message: syncErr.message },
        }));
      }

      const status = await getSystemUserTokenStatus(callerCompanyId);
      return res.json({
        success: true,
        saved,
        ...(adAccountsSync ? { adAccountsSync } : {}),
        ...status,
      });
    } catch (error) {
      const knownFailures = new Set([
        "INVALID_TOKEN_FORMAT",
        "INVALID_TOKEN",
        "GRAPH_VALIDATION_FAILED",
        "TENANT_SCOPE_REQUIRES_COMPANY",
        "CENTRAL_SCOPE_MUST_BE_PLATFORM_WIDE",
      ]);
      if (knownFailures.has(error.message)) {
        return res.status(400).json({
          success: false,
          error: error.message,
          detail: error.detail || undefined,
        });
      }
      console.error("❌ [FB-SYSTEM-USER] save error:", error.message);
      return res.status(500).json({ success: false, error: "FAILED_TO_SAVE_TOKEN" });
    }
  },
);

// إلغاء التوكن النشط: لنطاق محدد (أو لخانة appKey / صف محدد بالـ id)
router.delete(
  "/token",
  verifyToken.authenticateToken,
  authorizeSystemUserMutation,
  async (req, res) => {
    try {
      // Same order as authorizeSystemUserMutation: the scope that was checked is the one that is cleared.
      const scope = normalizeScope(req.body?.scope || req.query?.scope);
      const targetCompanyId = scope === "CENTRAL" ? null : req.user?.companyId;

      if (scope === "TENANT" && !targetCompanyId) {
        return res.status(400).json({ success: false, error: "COMPANY_ID_REQUIRED" });
      }

      const result = await clearSystemUserToken({
        companyId: targetCompanyId,
        scope,
        appKey: req.query?.appKey || req.body?.appKey || null,
        id: req.query?.id || req.body?.id || null,
      });

      const callerCompanyId = req.user?.companyId || null;
      clearAdsAccountsMemoryCache(callerCompanyId);

      const status = await getSystemUserTokenStatus(callerCompanyId);
      return res.json({ success: true, ...result, ...status });
    } catch (error) {
      console.error("❌ [FB-SYSTEM-USER] clear error:", error.message);
      return res.status(500).json({ success: false, error: "FAILED_TO_CLEAR_TOKEN" });
    }
  },
);

// اختبار: توكن مُرسل للتجربة أو التوكن الفعّال للشركة — هوية السيستم يوزر + صلاحياته + التطبيق
router.post("/test", verifyToken.authenticateToken, async (req, res) => {
  try {
    const providedToken = typeof req.body?.token === "string" ? req.body.token.trim() : null;

    if (providedToken) {
      const validation = await validateSystemUserTokenWithGraph(providedToken);
      return res.json({ success: validation.valid, source: "PROVIDED", ...validation });
    }

    const effective = await resolveEffectiveSystemUserToken(req.user?.companyId, {
      tokenId: req.body?.tokenId || null,
      appKey: req.body?.appKey || null,
    });
    if (!effective) {
      return res.json({
        success: false,
        source: "EFFECTIVE",
        valid: false,
        reason: "NO_ACTIVE_SYSTEM_USER_TOKEN",
      });
    }

    const validation = await validateSystemUserTokenWithGraph(effective.token);
    return res.json({
      success: validation.valid,
      source: effective.scope,
      mode: effective.mode,
      appKey: effective.appKey || "standalone",
      ...validation,
    });
  } catch (error) {
    console.error("❌ [FB-SYSTEM-USER] test error:", error.message);
    return res.status(500).json({ success: false, error: "TEST_FAILED" });
  }
});

// الصفحات المتاحة للتوكن الفعّال (بدون تسريب قيمة التوكن الخام)
router.get("/pages", verifyToken.authenticateToken, async (req, res) => {
  try {
    const companyId = req.user?.companyId || null;
    const result = await listPagesForSystemUserToken(companyId, {
      appKey: req.query?.appKey || null,
    });
    const { token, ...safeResult } = result || {};
    return res.json({
      success: true,
      ...safeResult,
      token: sanitizeTokenMeta(token),
    });
  } catch (error) {
    console.error("❌ [FB-SYSTEM-USER] pages error:", error.message);
    return res.status(500).json({ success: false, error: "FAILED_TO_LIST_PAGES" });
  }
});

// الحسابات الإعلانية المتاحة للتوكن الفعّال مباشرة من Graph API (يعمل حتى بدون أي Meta App)
router.get("/ad-accounts", verifyToken.authenticateToken, async (req, res) => {
  try {
    const companyId = req.user?.companyId || null;
    const result = await listAdAccountsForSystemUserToken(companyId, {
      tokenId: req.query?.tokenId || null,
      appKey: req.query?.appKey || null,
    });
    const { token, ...safeResult } = result || {};
    return res.json({
      success: true,
      ...safeResult,
      token: sanitizeTokenMeta(token),
    });
  } catch (error) {
    console.error("❌ [FB-SYSTEM-USER] ad-accounts error:", error.message);
    return res.status(500).json({ success: false, error: "FAILED_TO_LIST_AD_ACCOUNTS" });
  }
});

// مزامنة الحسابات الإعلانية من توكن السيستم يوزر إلى قاعدة بيانات الشركة
router.post(
  "/sync-ad-accounts",
  verifyToken.authenticateToken,
  authorizeTenantAdsManage,
  async (req, res) => {
    try {
      const companyId = req.user?.companyId || null;
      if (!companyId) {
        return res.status(400).json({ success: false, error: "COMPANY_ID_REQUIRED" });
      }
      const result = await syncAdAccountsForSystemUserToken(companyId, {
        tokenId: req.body?.tokenId || null,
        appKey: req.body?.appKey || null,
        userId: req.user?.id || req.user?.sub || null,
      });
      const { token, ...safeResult } = result || {};
      return res.json({
        success: safeResult.reason !== "GRAPH_ERROR",
        ...safeResult,
        token: sanitizeTokenMeta(token),
      });
    } catch (error) {
      console.error("❌ [FB-SYSTEM-USER] sync-ad-accounts error:", error.message);
      return res.status(500).json({ success: false, error: "FAILED_TO_SYNC_AD_ACCOUNTS" });
    }
  },
);

module.exports = router;
