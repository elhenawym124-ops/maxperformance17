// ==================== MIDDLEWARE ====================
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const {
  getSharedPrismaClientAsync,
  executeWithRetry,
} = require('../services/sharedDatabase');
const { getJwtSecret, isMissingAuthSecretError } = require('./jwtSecret');
const permissionService = require('../services/permissionService');
const { outsidersOnTheirRoutes } = require('../middleware/staffOnly');
const { roleInCompany } = require('./merchantAccountScope');

/**
 * Load user permissions from the new Role-based permission system
 * Uses permissionService with built-in caching and auto-healing
 */
const loadUserPermissions = async (userId, companyId) => {
  if (!userId || !companyId) return [];
  try {
    return await permissionService.getUserPermissions(userId, companyId);
  } catch (e) {
    // Table might not exist yet (pre-migration)
    if (process.env.NODE_ENV === 'development') {
      console.debug('[PERMISSIONS] Permission table not available, skipping:', e.message?.substring(0, 100));
    }
    return [];
  }
};

const isDatabaseAvailabilityError = (error) => {
  const message = String(error?.message || '');
  return (
    message.includes('Engine is not yet connected') ||
    message.includes('Response from the Engine was empty') ||
    message.includes('Query Timeout') ||
    message.includes('Database in cooldown') ||
    message.includes('PRISMA_NOT_INITIALIZED') ||
    error?.code === 'P1001' ||
    error?.code === 'P1008' ||
    error?.code === 'P1017'
  );
};

const hasLegacyPrimaryCompanyAccess = async (prisma, userId, targetCompanyId, primaryCompanyId) => {
  if (!targetCompanyId || targetCompanyId !== primaryCompanyId) return false;

  const activeMembershipCount = await prisma.userCompany.count({
    where: {
      userId,
      isActive: true
    }
  });

  return activeMembershipCount === 0;
};

const runWithoutTenantContext = (operation) =>
  require('../services/tenantContext').run(null, operation);

function getAiServiceToken() {
  return process.env.AI_SERVICE_TOKEN || process.env.MAXP_SERVICE_TOKEN || '';
}

function getManagerApiToken() {
  return process.env.MANAGER_API_TOKEN || process.env.MAXP_MANAGER_TOKEN || '';
}

// SHA-256 hash of permanent Manager API Token for max-p company (cmopgxu3a07i4jujj6f1oh32h)
const MANAGER_TOKEN_HASH = 'e32fc847dc0842f5eef0e8204230f38cb333edc8febef7f8c7c9846bfd5be4bb';

// A company id is always text.
const companyIdText = (value) => (typeof value === 'string' && value.trim() ? value : null);

function resolveRequestCompanyId(req) {
  return (
    companyIdText(req.headers['x-company-id']) ||
    companyIdText(req.headers['X-Company-Id']) ||
    companyIdText(req.query?.companyId) ||
    companyIdText(req.body?.companyId)
  );
}

// Finds out who the token belongs to. authenticateToken below adds what they may reach.
const identifyToken = async (req, res, next) => {
  console.log('🔐 [VERIFY-TOKEN] authenticateToken called for:', req.method, req.path);
  console.log('🔐 [VERIFY-TOKEN] Headers:', req.headers.authorization ? 'Token present' : 'No token');

  if (req.user && req.user.service && req.user.id === 'manager-service') {
    return next();
  }

  if (req.user && req.user.authType === 'USER_API_KEY' && req.user.id && req.user.companyId) {
    return require('../services/tenantContext').run(req.user.companyId, () => next());
  }

  const authHeader = req.headers.authorization;
  const token =
    (authHeader && (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.split(' ')[1] || authHeader.trim())) ||
    req.headers['x-api-key'] ||
    req.headers['X-Api-Key'] ||
    req.query?.token;

  if (!token) {
    console.log('❌ [VERIFY-TOKEN] No token found in request');
    return res.status(401).json({
      success: false,
      message: 'رمز المصادقة مطلوب',
      code: 'TOKEN_REQUIRED'
    });
  }

  // 🛡️ [MANAGER-API] Fast-path authentication for MaxP Management / Service Token
  const envManagerToken = getManagerApiToken();
  const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');
  const isManagerToken =
    (envManagerToken && token === envManagerToken) ||
    (MANAGER_TOKEN_HASH && tokenHash === MANAGER_TOKEN_HASH);

  if (isManagerToken) {
    const companyId = resolveRequestCompanyId(req) || 'cmopgxu3a07i4jujj6f1oh32h';

    req.user = {
      id: 'manager-service',
      firstName: 'MaxP',
      lastName: 'Manager',
      email: 'manager@maxp.online',
      role: 'SUPER_ADMIN',
      companyId,
      effectiveCompanyId: companyId,
      service: true,
      userPermissions: []
    };

    return require('../services/tenantContext').run(companyId, () => next());
  }

  const serviceToken = getAiServiceToken();
  if (serviceToken && token === serviceToken) {
    const companyId = resolveRequestCompanyId(req);
    if (!companyId || typeof companyId !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'companyId is required for service access',
        code: 'SERVICE_COMPANY_ID_REQUIRED'
      });
    }

    req.user = {
      id: 'ai-service',
      firstName: 'AI',
      lastName: 'Service',
      email: 'ai-service@maxp.local',
      role: 'AI_SERVICE',
      companyId,
      effectiveCompanyId: companyId,
      service: true
    };

    return require('../services/tenantContext').run(companyId, () => next());
  }

  // 🔑 [USER-API-KEY] Personal employee API keys (mxp_usr_*) — inherit all live RBAC permissions
  const userApiKeyService = require('../services/userApiKeyService');
  if (userApiKeyService.isUserApiKey(token)) {
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const resolved = await userApiKeyService.resolveAuthenticatedUserFromApiKey(token, { ip: clientIp });
    if (!resolved.ok) {
      return res.status(resolved.status || 401).json({
        success: false,
        message: resolved.message,
        code: resolved.code,
      });
    }
    req.user = resolved.user;
    req.companyId = resolved.user.companyId;
    return require('../services/tenantContext').run(resolved.user.companyId, () => next());
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());

    // 🎓 [STUDENT] Academy student portal tokens resolve by phone/enrollment, not platform User table
    if (decoded.role === 'STUDENT') {
      const studentPhone = decoded.studentPhone || decoded.phone;
      if (!studentPhone) {
        return res.status(401).json({
          success: false,
          message: 'رمز مصادقة الطالب غير صالح',
          code: 'INVALID_TOKEN_PAYLOAD',
        });
      }

      const studentId = decoded.id || decoded.userId || `student_${studentPhone}`;
      const studentCompanyId = decoded.companyId || 'cmopgxu3a07i4jujj6f1oh32h';
      if (req.company?.id && studentCompanyId !== req.company.id) {
        return res.status(403).json({
          success: false,
          code: 'TENANT_MISMATCH',
          message: 'الجلسة تخص أكاديمية أخرى',
        });
      }

      req.user = {
        ...decoded,
        id: studentId,
        userId: studentId,
        studentPhone,
        name: decoded.studentName || 'طالب ماكس بي',
        role: 'STUDENT',
        companyId: studentCompanyId,
        effectiveCompanyId: studentCompanyId,
        userPermissions: ['academy.student.access'],
      };
      req.companyId = studentCompanyId;

      return require('../services/tenantContext').run(studentCompanyId, () => next());
    }

    // Map userId to id for compatibility with code that expects req.user.id
    const userId = decoded.userId || decoded.id || decoded.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'رمز المصادقة غير صحيح',
        code: 'INVALID_TOKEN_PAYLOAD'
      });
    }

    // 👤 [CUSTOMER] Customer portal tokens resolve against the Customer table,
    // not the platform User table (customers are not platform users). The token
    // is scoped to a single company — we never allow company override for customers.
    if (decoded.role === 'CUSTOMER') {
      const customerId = decoded.customerId || decoded.userId || decoded.id;
      const customerCompanyId = decoded.companyId;

      if (!customerId || !customerCompanyId) {
        return res.status(401).json({
          success: false,
          message: 'رمز المصادقة غير صحيح',
          code: 'INVALID_TOKEN_PAYLOAD'
        });
      }

      if (req.company?.id && customerCompanyId !== req.company.id) {
        return res.status(403).json({
          success: false,
          code: 'TENANT_MISMATCH',
          message: 'الجلسة تخص متجر آخر'
        });
      }

      const prisma = await getSharedPrismaClientAsync();
      const customer = await executeWithRetry(async () =>
        prisma.customer.findFirst({
          where: { id: customerId, companyId: customerCompanyId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            phoneNormalized: true,
            companyId: true,
            status: true,
            tags: true
          }
        })
      );

      if (!customer) {
        return res.status(401).json({
          success: false,
          message: 'العميل غير موجود',
          code: 'USER_NOT_FOUND'
        });
      }

      req.user = {
        ...decoded,
        id: customer.id,
        customerId: customer.id,
        userId: customer.id,
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        phone: customer.phone || decoded.phone,
        role: 'CUSTOMER',
        companyId: customerCompanyId,
        effectiveCompanyId: customerCompanyId,
        userPermissions: []
      };
      req.companyId = customerCompanyId;

      return require('../services/tenantContext').run(customerCompanyId, () => next());
    }

    // 🚚 [COURIER] Dedicated mobile run link tokens for field couriers
    if (decoded.role === 'COURIER') {
      const courierId = decoded.courierId || decoded.userId || decoded.id;
      const courierCompanyId = decoded.companyId;

      if (!courierId || !courierCompanyId) {
        return res.status(401).json({
          success: false,
          message: 'رمز مصادقة المندوب غير صالح',
          code: 'INVALID_TOKEN_PAYLOAD'
        });
      }

      if (req.company?.id && courierCompanyId !== req.company.id) {
        return res.status(403).json({
          success: false,
          code: 'TENANT_MISMATCH',
          message: 'الجلسة تخص شركة أخرى'
        });
      }

      const prisma = await getSharedPrismaClientAsync();
      const courier = await executeWithRetry(async () =>
        prisma.courier.findFirst({
          where: { id: courierId, companyId: courierCompanyId },
          select: {
            id: true,
            name: true,
            phone: true,
            pinHash: true,
            companyId: true,
            status: true,
            isActive: true
          }
        })
      );

      if (!courier || !courier.isActive) {
        return res.status(401).json({
          success: false,
          message: 'المندوب غير مسجل أو حسابه معطل',
          code: 'COURIER_NOT_FOUND'
        });
      }

      if (decoded.runId) {
        const run = await executeWithRetry(async () =>
          prisma.deliveryRun.findFirst({
            where: { id: decoded.runId, companyId: courierCompanyId },
            select: { id: true, mobileTokenVersion: true }
          })
        );

        if (!run) {
          return res.status(401).json({
            success: false,
            message: 'مأمورية التوصيل غير موجودة',
            code: 'RUN_NOT_FOUND'
          });
        }

        if (decoded.mobileTokenVersion !== undefined && Number(decoded.mobileTokenVersion) < Number(run.mobileTokenVersion || 0)) {
          return res.status(401).json({
            success: false,
            message: 'تم إلغاء صلاحية هذا الرابط',
            code: 'LINK_REVOKED'
          });
        }

        if (decoded.linkToken || !decoded.pinVerified) {
          const isVerifyPinRoute = req.originalUrl?.includes('/verify-link-pin');
          if (!isVerifyPinRoute && courier.pinHash) {
            const policy = await executeWithRetry(async () =>
              prisma.shippingPolicySettings.findUnique({
                where: { companyId: courierCompanyId },
                select: { requireCourierPinOnLink: true, requirePinOnShareLink: true }
              })
            );
            const pinRequired = policy
              ? (policy.requireCourierPinOnLink ?? policy.requirePinOnShareLink ?? true)
              : true;

            if (pinRequired && !decoded.pinVerified) {
              return res.status(401).json({
                success: false,
                message: 'يرجى إدخال رمز PIN للمتابعة إلى مأمورية التوصيل',
                code: 'COURIER_PIN_REQUIRED'
              });
            }
          }
        }
      }

      req.user = {
        ...decoded,
        id: courier.id,
        courierId: courier.id,
        userId: courier.id,
        name: courier.name,
        role: 'COURIER',
        companyId: courierCompanyId,
        effectiveCompanyId: courierCompanyId,
        userPermissions: ['orders.shipping.view', 'courier.runs.view', 'courier.runs.manage']
      };
      req.companyId = courierCompanyId;

      return require('../services/tenantContext').run(courierCompanyId, () => next());
    }

    // 🛡️ [SAAS] Secure Company Context Resolution
    let companyId = decoded.companyId;
    const headerCompanyId = req.headers['x-company-id'] || req.headers['X-Company-Id'];

    console.log(`🔐 [VERIFY-TOKEN] Resolution - TokenCompanyId: ${decoded.companyId}, HeaderCompanyId: ${headerCompanyId}`);

    // Allow header override (validated by membership checks below)
    if (headerCompanyId) {
      if (companyId && headerCompanyId !== companyId) {
        console.log(`🔄 [VERIFY-TOKEN] Company context override: ${companyId} -> ${headerCompanyId}`);
      }
      companyId = headerCompanyId;
    }

    // Routes that authenticate again after requireCompanyAccess stay in the company it checked,
    // or the permission would be checked in one company and the handler would work in another.
    if (req.checkedCompanyId) companyId = req.checkedCompanyId;

    // Fallback: If token has no companyId (e.g. fresh register or system user), use previous logic
    if (!companyId) {
      companyId = headerCompanyId || req.query?.companyId || req.body?.companyId;

      // Secondary Fallback: Fetch from database
      if (!companyId && userId) {
        try {
          const prisma = await getSharedPrismaClientAsync();
          const user = await executeWithRetry(async () =>
            prisma.user.findUnique({
              where: { id: userId },
              select: { companyId: true }
            })
          );
          if (user?.companyId) {
            companyId = user.companyId;
          }
        } catch (dbError) {
          // Silent fail
        }
      }
    }

    const isThemeCliToken = decoded.tokenType === 'THEME_DEVELOPER_CLI';
    if (isThemeCliToken) {
      const { isAllowedThemeDeveloperCliPath } = require('./themeDeveloperTokenScope');
      if (!isAllowedThemeDeveloperCliPath(req.originalUrl || req.path)) {
        return res.status(403).json({
          success: false,
          message: 'رمز المطور (CLI Token) مخصص لإدارة ورفع القوالب فقط',
          code: 'CLI_TOKEN_SCOPE_DENIED',
        });
      }
    }

    const prisma = await getSharedPrismaClientAsync();
    const user = await executeWithRetry(async () =>
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          merchantId: true,
          companyId: true,
          isActive: true,
          sessionsValidAfter: true,
          ...(isThemeCliToken ? { settings: true } : {}),
        }
      })
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'المستخدم غير موجود',
        code: 'USER_NOT_FOUND'
      });
    }

    if (user.isActive === false) {
      console.error(`🚫 [VERIFY-TOKEN] 403 USER_INACTIVE | userId=${userId} | email=${user.email} | path=${req.path}`);
      return res.status(403).json({
        success: false,
        message: 'الحساب غير نشط',
        code: 'USER_INACTIVE'
      });
    }

    // 🔐 [SESSION-REVOCATION] A cut-off newer than this token's `iat` means the account
    // signed out everywhere (or changed its password) after this token was minted.
    const { isSessionRevoked } = require('./sessionRevocation');
    if (isSessionRevoked(decoded.iat, user.sessionsValidAfter)) {
      return res.status(401).json({
        success: false,
        message: 'انتهت صلاحية هذه الجلسة. سجّل الدخول مرة أخرى.',
        code: 'SESSION_REVOKED'
      });
    }

    if (isThemeCliToken) {
      const { isThemeDeveloperCliTokenActive } = require('./themeDeveloperTokenScope');
      if (!isThemeDeveloperCliTokenActive(decoded, user.settings)) {
        return res.status(401).json({
          success: false,
          message: 'رمز المطور (CLI Token) غير صالح أو تم إلغاؤه',
          code: 'CLI_TOKEN_REVOKED'
        });
      }
    }

    let effectiveCompanyId = companyId || user.companyId || null;
    let effectiveRole = user.role || decoded.role;
    let effectiveRoles = effectiveRole ? [effectiveRole] : [];

    if (user.role === 'SHIPPING_CLIENT') {
      effectiveRole = 'SHIPPING_CLIENT';
      // Works for one company and has no membership to check another one against.
      effectiveCompanyId = user.companyId;
    } else if (user.role === 'SUPER_ADMIN' && !effectiveCompanyId) {
      // Fallback for SUPER_ADMIN when no header is supplied (desktop clients, internal services).
      // Points to the platform company (max-p) — the super admin's single bound company.
      effectiveCompanyId = process.env.PLATFORM_COMPANY_ID || 'cmopgxu3a07i4jujj6f1oh32h';
    }

    // ?companyId[]=x or a JSON body can carry a list or an object, which no membership can match.
    if (effectiveCompanyId && !companyIdText(effectiveCompanyId)) {
      return res.status(403).json({
        success: false,
        message: 'ليس لديك صلاحية للوصول لهذه الشركة',
        code: 'ACCESS_REVOKED'
      });
    }

    if (user.role !== 'SUPER_ADMIN' && user.role !== 'SHIPPING_CLIENT' && effectiveCompanyId) {
      const membership = await executeWithRetry(async () =>
        prisma.userCompany.findUnique({
          where: {
            userId_companyId: {
              userId: user.id,
              companyId: effectiveCompanyId
            }
          },
          select: {
            id: true,
            role: true,
            isActive: true,
            roleId: true,
            roleRef: { select: { key: true } }
          }
        })
      );

      if (!membership || !membership.isActive) {
        const allowLegacyPrimary = await hasLegacyPrimaryCompanyAccess(
          prisma,
          user.id,
          effectiveCompanyId,
          user.companyId
        );

        if (!allowLegacyPrimary) {
          console.error(`🚫 [VERIFY-TOKEN] 403 ACCESS_REVOKED | userId=${user.id} | companyId=${effectiveCompanyId} | path=${req.path}`);
          return res.status(403).json({
            success: false,
            message: 'ليس لديك صلاحية للوصول لهذه الشركة',
            code: 'ACCESS_REVOKED'
          });
        }
      } else {
        effectiveRole = membership.roleRef?.key || membership.role || effectiveRole;

        // If roleRef didn't populate but roleId is set, resolve from Role table directly
        if (!membership.roleRef?.key && membership.roleId) {
          try {
            const resolvedRole = await executeWithRetry(() =>
              prisma.role.findUnique({
                where: { id: membership.roleId },
                select: { key: true }
              })
            );
            if (resolvedRole?.key) {
              effectiveRole = resolvedRole.key;
            }
          } catch (e) {
            console.warn('[VERIFY-TOKEN] Failed to resolve role by roleId:', e.message?.substring(0, 100));
          }
        }
        effectiveRole = roleInCompany(user, effectiveCompanyId, effectiveRole);
        const extraKeys = membership.id && typeof permissionService.getAdditionalRoleKeys === 'function'
          ? await permissionService.getAdditionalRoleKeys(membership.id, prisma)
          : [];
        effectiveRoles = [...new Set([effectiveRole, ...extraKeys.map((k) => roleInCompany(user, effectiveCompanyId, k))].filter(Boolean))];
      }
    }

    // Load DB-based permissions
    let userPermissions = [];
    if (effectiveCompanyId && user.role !== 'SUPER_ADMIN') {
      userPermissions = await loadUserPermissions(user.id, effectiveCompanyId);
    }

    // 🖥️ [DEVICE-ISOLATION] Resolve device type (OFFICE vs PERSONAL) via hardware fingerprint
    const deviceFingerprint = req.headers['x-device-fingerprint'] || req.headers['X-Device-Fingerprint'];
    let deviceType = 'PERSONAL';
    let deviceId = null;
    let isDeviceApproved = true;

    if (deviceFingerprint && effectiveCompanyId) {
      try {
        const device = await executeWithRetry(async () =>
          prisma.userDevice.findUnique({
            where: {
              companyId_fingerprint: {
                companyId: effectiveCompanyId,
                fingerprint: String(deviceFingerprint).trim(),
              },
            },
            select: { id: true, deviceType: true, isApproved: true },
          })
        );
        if (device) {
          deviceType = device.deviceType || 'PERSONAL';
          deviceId = device.id;
          isDeviceApproved = device.isApproved !== false;
        }
      } catch (deviceLookupError) {
        // Fallback default: PERSONAL
      }
    }

    // Block deactivated devices
    if (!isDeviceApproved && user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'تم حظر أو إيقاف هذا الجهاز من قبل إدارة الشركة',
        code: 'DEVICE_BLOCKED',
      });
    }

    // Restrict high-risk operational permissions on personal devices (skip for internal AI_BRIDGE service identity)
    const isAiBridgeIdentity = decoded?.scope === 'ai-bridge' || effectiveRole === 'AI_BRIDGE';
    if (deviceType === 'PERSONAL' && user.role !== 'SUPER_ADMIN' && !isAiBridgeIdentity) {
      const RESTRICTED_PERSONAL_PERMS = [
        'bulkOrders.export',
        'bulkOrders.delete',
        'customers.delete',
        'settings.manage',
        'settings.roles.manage',
        'settings.whatsapp.manage',
        'users.manage',
        'teams.manage',
      ];
      userPermissions = userPermissions.filter(p => !RESTRICTED_PERSONAL_PERMS.includes(p));
    }

    req.user = {
      ...decoded,
      id: user.id,
      userId: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: effectiveRole,
      roles: effectiveRoles,
      merchantId: user.merchantId || decoded.merchantId || null,
      companyId: effectiveCompanyId,
      userPermissions,
      deviceType,
      deviceId,
      deviceFingerprint: deviceFingerprint ? String(deviceFingerprint).trim() : null,
      isDeviceApproved,
    };

    const proceed = () => {
      if (String(effectiveRole || '').toUpperCase().startsWith('AGENCY_PARTNER_')) {
        const { enforceAndAuditPartnerRequest } = require('../services/agencyPartnershipService');
        return enforceAndAuditPartnerRequest(req, res, next);
      }
      return next();
    };

    // 🛡️ [SAAS] propagate companyId to tenantContext for RLS
    const tenantContext = require('../services/tenantContext');
    if (effectiveCompanyId) {
      return tenantContext.run(effectiveCompanyId, () => {
        if (process.env.NODE_ENV === 'development') {
          console.debug(`✅ [VERIFY-TOKEN] Context set for company: ${effectiveCompanyId}`);
        }
        return proceed();
      });
    }

    // Minimal logging
    if (process.env.NODE_ENV === 'development') {
      console.debug(`✅ [VERIFY-TOKEN] Verified user: ${userId} (Role: ${req.user.role})`);
    }
    return proceed();
  } catch (error) {
    console.log('❌ [VERIFY-TOKEN] Token verification failed:', error.message);
    if (isMissingAuthSecretError(error)) {
      return res.status(500).json({
        success: false,
        message: 'إعدادات المصادقة غير مكتملة',
        code: 'AUTH_CONFIGURATION_ERROR'
      });
    }

    if (isDatabaseAvailabilityError(error)) {
      return res.status(503).json({
        success: false,
        message: 'قاعدة البيانات غير متاحة حالياً',
        code: 'DB_UNAVAILABLE'
      });
    }
    return res.status(401).json({
      success: false,
      message: 'رمز المصادقة غير صحيح',
      code: 'INVALID_TOKEN',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

const authenticateToken = (req, res, next) =>
  identifyToken(req, res, (error) => (error ? next(error) : outsidersOnTheirRoutes(req, res, next)));

// Company access middleware
const requireCompanyAccess = async (req, res, next) => {
  if (process.env.NODE_ENV === 'development') {
    console.debug(`🔐 [COMPANY-ACCESS] URL: ${req.originalUrl}, User: ${req.user?.id}, Role: ${req.user?.role}`);
  }

  try {
    const { companyId: paramCompanyId } = req.params;
    const user = req.user;

    if (!user) {
      return res.status(401).json({ success: false, message: 'المستخدم غير موجود' });
    }

    // 👑 [SUPER-ADMIN] Bypasses membership checks
    if (user.role === 'SUPER_ADMIN') {
      req.user.effectiveCompanyId = paramCompanyId || user.companyId;
      return next();
    }

    // Determine the target company ID to validate
    // Priority: URL param > Request body > Query param > User's current context
    // 🏪 Multi-store: a comma-separated companyId/companyIds list is not a single
    // tenant context — fall back to the user's own company here; the route itself
    // intersects the list with the user's memberships and scopes every query.
    const rawQueryCompanyId = req.query?.companyIds || req.query?.companyId;
    const queryCompanyId =
      typeof rawQueryCompanyId === 'string' && rawQueryCompanyId.includes(',')
        ? null
        : rawQueryCompanyId;
    const targetCompanyId = paramCompanyId || req.body?.companyId || queryCompanyId || user.companyId;

    if (!companyIdText(targetCompanyId)) {
      return res.status(400).json({ success: false, message: 'معرف الشركة مطلوب' });
    }

    if (user.authType === 'USER_API_KEY' && user.apiKeyCompanyId && targetCompanyId !== user.apiKeyCompanyId) {
      return res.status(403).json({
        success: false,
        message: 'مفتاح API مرتبط بشركة أخرى ولا يمكن استخدامه هنا',
        code: 'ACCESS_REVOKED',
      });
    }

    const isShippingClient = user.role === 'SHIPPING_CLIENT';
    if (isShippingClient && targetCompanyId !== user.companyId) {
      return res.status(403).json({
        success: false,
        message: 'ليس لديك صلاحية للوصول لهذه الشركة',
        code: 'ACCESS_REVOKED',
      });
    }

    // authenticateToken already gave these two their final role and permissions. The membership row would
    // replace them with everything the key's owner has, or turn the client into staff.
    const keepsOwnRights = isShippingClient ||
      (user.authType === 'USER_API_KEY' && user.permissionMode === 'SCOPED');

    const prisma = await getSharedPrismaClientAsync();
    const membership = await runWithoutTenantContext(() =>
      executeWithRetry(async () =>
        prisma.userCompany.findUnique({
          where: {
            userId_companyId: {
              userId: user.id,
              companyId: targetCompanyId
            }
          },
          select: {
            id: true,
            role: true,
            isActive: true,
            roleId: true,
            roleRef: { select: { key: true } }
          }
        })
      )
    );

    if (!membership || !membership.isActive) {
      const allowLegacyPrimary = await runWithoutTenantContext(() =>
        hasLegacyPrimaryCompanyAccess(
          prisma,
          user.id,
          targetCompanyId,
          user.companyId
        )
      );

      if (!allowLegacyPrimary) {
        console.warn(`❌ [COMPANY-ACCESS] Denied: User ${user.id} attempting to access company ${targetCompanyId}`);
        return res.status(403).json({
          success: false,
          message: 'ليس لديك صلاحية للوصول لهذه الشركة',
          code: 'ACCESS_REVOKED'
        });
      }
    } else if (!keepsOwnRights && (membership.role || membership.roleRef?.key)) {
      // 🔐 الدور الفعّال من جدول الأدوار (roleRef) هو المصدر الأول — نفس منطق
      // authenticateToken (سطر 542). الاعتماد على العمود المنسوخ userCompany.role
      // وحده كان بيخفّض مالك الشركة لـ AGENT بمجرد ما أي عملية مزامنة تكتب فيه،
      // فيفقد صلاحيات الإدارة رغم أن roleId بيشاور على دور المالك.
      const primaryKey = roleInCompany(user, targetCompanyId, membership.roleRef?.key || membership.role);
      req.user.role = primaryKey;
      const extraKeys = membership.id && typeof permissionService.getAdditionalRoleKeys === 'function'
        ? await runWithoutTenantContext(() => permissionService.getAdditionalRoleKeys(membership.id, prisma))
        : [];
      req.user.roles = [...new Set([primaryKey, ...extraKeys.map((k) => roleInCompany(user, targetCompanyId, k))].filter(Boolean))];
    }

    // Load DB-based permissions for this company context
    if (!keepsOwnRights && targetCompanyId && user.role !== 'SUPER_ADMIN') {
      req.user.userPermissions = await loadUserPermissions(user.id, targetCompanyId);
    }

    // Success: Set effective IDs for controllers
    req.user.effectiveCompanyId = targetCompanyId;
    req.user.companyId = targetCompanyId;
    req.checkedCompanyId = targetCompanyId;

    // Update tenant context to match the validated company scope.
    const tenantContext = require('../services/tenantContext');
    return tenantContext.run(targetCompanyId, () => outsidersOnTheirRoutes(req, res, next));
  } catch (error) {
    console.error('❌ [COMPANY-ACCESS] Error:', error);
    if (isDatabaseAvailabilityError(error)) {
      return res.status(503).json({
        success: false,
        message: 'قاعدة البيانات غير متاحة حالياً',
        code: 'DB_UNAVAILABLE'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'خطأ في التحقق من صلاحية الوصول'
    });
  }
};

// Role-based access control with custom role permission fallback
const requireRole = (allowedRoles, fallbackPermission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'غير مصرح بالوصول'
      });
    }

    // 👑 SUPER_ADMIN bypasses role checks
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    // 1. Direct role match (primary or any additional role assigned to member)
    if (
      Array.isArray(allowedRoles) &&
      (allowedRoles.includes(req.user.role) ||
        (Array.isArray(req.user.roles) && req.user.roles.some((r) => allowedRoles.includes(r))))
    ) {
      return next();
    }

    // 2. Custom role permission fallback (allows custom roles with explicit permissions to pass)
    if (fallbackPermission) {
      const userPerms = req.user.userPermissions || [];
      if (permissionService.hasPermission(userPerms, fallbackPermission)) {
        return next();
      }
    }

    // 2.b تصريح HR الصريح: hrPermissionGate تحقق من الصلاحية الدقيقة (hr.employees /
    // hr.attendance / hr.payroll) قبل الوصول للمسار، والأدوار المخصّصة لا تعرفها القائمة أعلاه.
    if (req.hrGrantedPermission && Array.isArray(allowedRoles) && allowedRoles.includes('MANAGER')) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: 'ليس لديك صلاحية لهذا الإجراء',
      code: 'INSUFFICIENT_PERMISSIONS'
    });
  };
};

const requireRoleOrPermission = requireRole;

// Super Admin access control middleware
const requireSuperAdmin = (req, res, next) => {
  console.log('👑 [VERIFY-TOKEN] requireSuperAdmin called, user role:', req.user?.role);
  if (!req.user) {
    console.log('❌ [VERIFY-TOKEN] No user found in request');
    return res.status(401).json({
      success: false,
      message: 'غير مصرح بالوصول'
    });
  }

  if (req.user.role !== 'SUPER_ADMIN') {
    console.log('❌ [VERIFY-TOKEN] Access denied: User is not SUPER_ADMIN, role is:', req.user.role);
    return res.status(403).json({
      success: false,
      message: 'هذا المورد متاح لمدير النظام فقط'
    });
  }

  console.log('✅ [VERIFY-TOKEN] Super Admin access granted');

  // 🛡️ CRITICAL: Auto-Tenant Isolation must never constrain super admin operations to a caller's accidental token company.
  // If a specific target company is provided in params or query, scope the context to that company.
  // Otherwise, bypass tenant isolation so platform-wide queries execute cleanly without tenant hijacking.
  const tenantContext = require('../services/tenantContext');
  const targetCompanyId = req.params.companyId || req.query.companyId;
  if (targetCompanyId) {
    return tenantContext.run(targetCompanyId, () => next());
  }
  return tenantContext.bypass(() => next());
};


// Optional authentication - doesn't throw if no token, just continues
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      (authHeader && (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.split(' ')[1])) ||
      req.headers['x-api-key'] ||
      req.headers['X-Api-Key'];
    if (token) {
      return identifyToken(req, res, next); // the route is open to everyone
    }
    next();
  } catch {
    next();
  }
};

// For pages anyone may read: an expired, broken or other academy's sign-in counts as no sign-in, so the page
// still opens. A wrong API key is still refused.
const optionalAuthIgnoreInvalid = (req, res, next) => {
  if (!req.headers.authorization) return optionalAuth(req, res, next);
  const asVisitor = () => {
    req.user = undefined;
    next();
  };
  const refusal = { status: () => refusal, setHeader: () => refusal, json: asVisitor };
  return identifyToken(req, refusal, next);
};

// Require Office Device middleware
const requireOfficeDevice = (req, res, next) => {
  if (req.user?.role === 'SUPER_ADMIN') {
    return next();
  }
  if (req.user?.deviceType !== 'OFFICE') {
    return res.status(403).json({
      success: false,
      code: 'OFFICE_DEVICE_REQUIRED',
      message: 'هذا الإجراء متاح حصرياً من أجهزة المكتب المعتمدة',
    });
  }
  next();
};

// Support both callable middleware usage and named property destructuring
authenticateToken.authenticateToken = authenticateToken;
authenticateToken.verifyToken = authenticateToken;
authenticateToken.requireSuperAdmin = requireSuperAdmin;
authenticateToken.requireRole = requireRole;
authenticateToken.requireRoleOrPermission = requireRoleOrPermission;
authenticateToken.requireCompanyAccess = requireCompanyAccess;
authenticateToken.optionalAuth = optionalAuth;
authenticateToken.optionalAuthIgnoreInvalid = optionalAuthIgnoreInvalid;
authenticateToken.requireOfficeDevice = requireOfficeDevice;

module.exports = authenticateToken;

