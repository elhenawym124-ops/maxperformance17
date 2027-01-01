const { getSharedPrismaClient } = require('./sharedDatabase');
const { MERCHANT_ROLE, isPlatformRole, roleInCompany } = require('../utils/merchantAccountScope');

// ── In-Memory Permission Cache (60s TTL) with Instant Invalidation ──
const PERMISSION_CACHE_TTL_MS = 60 * 1000;
const _userPermissionCache = new Map();

const clearUserPermissionCache = (userId, companyId) => {
  if (userId && companyId) {
    _userPermissionCache.delete(`${userId}:${companyId}`);
  } else if (userId) {
    for (const key of _userPermissionCache.keys()) {
      if (key.startsWith(`${userId}:`)) _userPermissionCache.delete(key);
    }
  } else if (companyId) {
    for (const key of _userPermissionCache.keys()) {
      if (key.endsWith(`:${companyId}`)) _userPermissionCache.delete(key);
    }
  } else {
    _userPermissionCache.clear();
  }
};

const PERMISSION_ALIASES = {
  // Bulk orders aliases
  'orders.bulk.view': ['bulkOrders.view', 'orders.view'],
  'orders.bulk.create': ['bulkOrders.create', 'orders.create'],
  'orders.bulk.edit': ['bulkOrders.edit', 'orders.edit'],
  'orders.bulk.delete': ['bulkOrders.delete', 'orders.delete'],
  'orders.bulk.export': ['bulkOrders.export', 'orders.export'],
  'bulkOrders.view': ['orders.bulk.view', 'orders.view'],
  'bulkOrders.create': ['orders.bulk.create', 'orders.create'],
  'bulkOrders.edit': ['orders.bulk.edit', 'orders.edit'],
  'bulkOrders.delete': ['orders.bulk.delete', 'orders.delete'],
  'bulkOrders.export': ['orders.bulk.export', 'orders.export'],
  // Settings aliases
  'settings.view': ['settings.read'],
  'settings.read': ['settings.view'],
  'settings.whatsapp': ['settings.whatsapp.manage', 'whatsapp.settings'],
  'settings.whatsapp.manage': ['settings.whatsapp', 'whatsapp.settings'],
  'whatsapp.settings': ['settings.whatsapp.manage', 'settings.whatsapp'],
  // Broadcast aliases
  'whatsapp.broadcast': ['marketing.broadcast'],
  'marketing.broadcast': ['whatsapp.broadcast'],
  // Export aliases
  'orders.export': ['orders.bulk.export', 'bulkOrders.export'],
  // Education financials: manage implies collect and view (existing tenants keep access before reseeding)
  'education.financials.collect': ['education.financials.manage'],
  'education.financials.view': ['education.financials.manage'],
  'education.exams.manage': ['education.sessions.manage'],
  // Agent automation: existing roles predate the permission key, so agent-management grants cover it.
  'ai.automation.manage': ['ai.agents', 'ai.operator.manage'],
};

const logAction = async (action, actorId, companyId, details) => {
  try {
    await getSharedPrismaClient().activityLog.create({
      data: {
        userId: actorId,
        companyId,
        category: 'permissions',
        action,
        description: details.description || action,
        metadata: JSON.stringify(details.metadata || {}),
        severity: details.severity || 'INFO',
        targetType: details.targetType || 'role',
        targetId: details.targetId || null,
        targetName: details.targetName || null,
      },
    });
  } catch (e) {
    console.warn('[AUDIT] Failed to log permission action:', e.message);
  }
};

const getPermissions = async (domain) => {
  const where = { isActive: true };
  if (domain) where.domain = domain;
  return getSharedPrismaClient().permission.findMany({
    where,
    orderBy: [{ domain: 'asc' }, { key: 'asc' }],
  });
};

const getCompanyRoles = async (companyId) => {
  return getSharedPrismaClient().role.findMany({
    where: {
      OR: [
        { companyId: '__system__', isBuiltIn: true },
        { companyId: null, isBuiltIn: true },
        { companyId },
      ],
      isActive: true,
    },
    include: {
      permissions: {
        include: { permission: true },
      },
    },
    orderBy: { priority: 'desc' },
  });
};

const getCompanyRoleByKey = async (companyId, key) => {
  const role = await getSharedPrismaClient().role.findFirst({
    where: {
      key,
      OR: [
        { companyId: '__system__', isBuiltIn: true },
        { companyId: null, isBuiltIn: true },
        { companyId },
      ],
    },
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  });
  return role;
};

const createCustomRole = async (companyId, { key, name, description, permissionKeys, isActive }, actorId) => {
  // The key is what the access checks read: a company's own role may not carry a built-in or platform one.
  const wanted = String(key || '').trim().toUpperCase();
  if (isPlatformRole(wanted) || VALID_ROLE_ENUMS.includes(wanted)) {
    throw Object.assign(new Error('هذا الاسم محجوز للأدوار الأساسية'), { statusCode: 400 });
  }
  const existing = await getSharedPrismaClient().role.findUnique({
    where: { key_companyId: { key, companyId } },
  });
  if (existing) throw new Error(`Role "${key}" already exists in this company`);

  const permissions = await getSharedPrismaClient().permission.findMany({
    where: { key: { in: permissionKeys }, isActive: true },
  });

  const role = await getSharedPrismaClient().role.create({
    data: {
      key,
      name,
      description,
      companyId,
      isBuiltIn: false,
      isSystem: false,
      isActive: isActive !== false,
      permissions: {
        create: permissions.map(p => ({ permissionId: p.id })),
      },
    },
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  });

  await logAction('role.create', actorId, companyId, {
    description: `إنشاء دور جديد: ${name}`,
    targetType: 'role',
    targetId: role.id,
    targetName: name,
    metadata: { key, permissionKeys, permissionCount: permissions.length },
  });

  return role;
};

const updateCustomRole = async (companyId, roleId, { name, description, permissionKeys, isActive }, actorId, { platform = false } = {}) => {
  const role = await getSharedPrismaClient().role.findFirst({
    where: {
      id: roleId,
      OR: [
        { companyId },
        { companyId: '__system__', isBuiltIn: true },
        { companyId: null, isBuiltIn: true },
      ],
    },
  });
  if (!role) throw new Error('Role not found');
  // Built-in roles are one row for every company on the platform.
  if (role.companyId !== companyId && !platform) {
    throw Object.assign(new Error('الأدوار الأساسية مشتركة بين كل الشركات ولا تُعدّل. أنشئ دورًا خاصًا بشركتك.'), { statusCode: 403 });
  }

  const permissions = await getSharedPrismaClient().permission.findMany({
    where: { key: { in: permissionKeys }, isActive: true },
  });

  await getSharedPrismaClient().rolePermission.deleteMany({
    where: { roleId },
  });

  const updated = await getSharedPrismaClient().role.update({
    where: { id: roleId },
    data: {
      ...(name && { name }),
      ...(description !== undefined && { description }),
      ...(isActive !== undefined && { isActive }),
      permissions: {
        create: permissions.map(p => ({ permissionId: p.id })),
      },
    },
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  });

  await logAction('role.update', actorId, companyId, {
    description: `تحديث دور: ${name || role.name}`,
    targetType: 'role',
    targetId: roleId,
    targetName: name || role.name,
    metadata: { oldName: role.name, newName: name, permissionKeys, permissionCount: permissions.length },
  });

  clearUserPermissionCache(null, companyId);

  return updated;
};

const deleteCustomRole = async (companyId, roleId, actorId) => {
  const role = await getSharedPrismaClient().role.findFirst({
    where: { id: roleId, companyId, isBuiltIn: false },
  });
  if (!role) throw new Error('Custom role not found');

  const roleName = role.name;
  await getSharedPrismaClient().role.delete({ where: { id: roleId } });

  clearUserPermissionCache(null, companyId);

  await logAction('role.delete', actorId, companyId, {
    description: `حذف دور: ${roleName}`,
    targetType: 'role',
    targetId: roleId,
    targetName: roleName,
    severity: 'WARNING',
  });
};

const VALID_ROLE_ENUMS = ['OWNER', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'MANAGER', 'AGENT', 'AFFILIATE'];

const isRoleAccessibleInCompany = (role, companyId) => {
  if (!role) return false;
  const isSystemRole = !role.companyId || role.companyId === '__system__';
  return isSystemRole || role.companyId === companyId;
};

/**
 * Resolve an array of role IDs or role keys belonging to a company (or built-in system roles).
 */
const resolveCompanyRoles = async (companyId, identifiers = []) => {
  if (!Array.isArray(identifiers) || identifiers.length === 0) return [];
  const clean = [...new Set(identifiers.map((v) => String(v || '').trim()).filter(Boolean))];
  if (clean.length === 0) return [];

  const prisma = getSharedPrismaClient();
  if (typeof prisma.role?.findMany !== 'function') return [];

  const candidates = await prisma.role.findMany({
    where: {
      isActive: true,
      OR: [
        { companyId: '__system__', isBuiltIn: true },
        { companyId: null, isBuiltIn: true },
        { companyId },
      ],
      AND: [
        {
          OR: [
            { id: { in: clean } },
            { key: { in: clean } },
          ],
        },
      ],
    },
    include: {
      permissions: {
        include: { permission: true },
      },
    },
  });

  const byIdentifier = new Map();
  for (const r of candidates) {
    byIdentifier.set(r.id, r);
    if (!byIdentifier.has(r.key) || r.companyId === companyId) {
      byIdentifier.set(r.key, r);
    }
  }

  const resolved = [];
  const seenIds = new Set();
  for (const token of clean) {
    const match = byIdentifier.get(token);
    if (match && !seenIds.has(match.id)) {
      seenIds.add(match.id);
      resolved.push(match);
    }
  }
  return resolved;
};

const getAdditionalRoleRecords = async (prisma, userCompany) => {
  if (!userCompany) return [];
  if (Array.isArray(userCompany.additionalRoles)) {
    return userCompany.additionalRoles
      .map((ar) => ar?.role)
      .filter((r) => r && r.isActive !== false);
  }
  if (!userCompany.id || typeof prisma.userCompanyRole?.findMany !== 'function') {
    return [];
  }
  try {
    const rows = await prisma.userCompanyRole.findMany({
      where: { userCompanyId: userCompany.id },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });
    return rows
      .map((row) => row?.role)
      .filter((r) => r && r.isActive !== false);
  } catch {
    return [];
  }
};

const getAdditionalRoleKeys = async (userCompanyId, prismaOverride = null) => {
  if (!userCompanyId) return [];
  try {
    const prisma = prismaOverride || getSharedPrismaClient();
    if (typeof prisma?.userCompanyRole?.findMany !== 'function') return [];
    const rows = await prisma.userCompanyRole.findMany({
      where: { userCompanyId },
      select: { role: { select: { key: true, isActive: true } } },
    });
    return rows
      .filter((row) => row?.role?.isActive !== false && row?.role?.key)
      .map((row) => row.role.key);
  } catch {
    return [];
  }
};

/**
 * Sync additional roles (many-to-many) for a UserCompany membership.
 * Preserves primaryRoleId on UserCompany and stores extra roles in user_company_roles.
 */
const syncAdditionalUserRoles = async ({
  userCompanyId,
  userId,
  companyId,
  primaryRoleId = null,
  additionalIdentifiers = [],
  actorId = null,
}) => {
  const prisma = getSharedPrismaClient();
  if (!userCompanyId || typeof prisma.userCompanyRole?.deleteMany !== 'function') {
    return { additionalRoles: [], securityNotice: null };
  }

  const resolved = await resolveCompanyRoles(companyId, additionalIdentifiers);
  const additionalRoles = resolved.filter((r) => r.id !== primaryRoleId);

  await prisma.userCompanyRole.deleteMany({
    where: { userCompanyId },
  });

  if (additionalRoles.length > 0 && typeof prisma.userCompanyRole?.createMany === 'function') {
    await prisma.userCompanyRole.createMany({
      data: additionalRoles.map((r) => ({
        userCompanyId,
        roleId: r.id,
      })),
      skipDuplicates: true,
    });
  }

  clearUserPermissionCache(userId, companyId);

  // Detect HR + Finance combination for transparent security notice
  let allPermKeys = [];
  if (primaryRoleId && typeof prisma.role?.findUnique === 'function') {
    const primaryRole = await prisma.role.findUnique({
      where: { id: primaryRoleId },
      include: { permissions: { include: { permission: true } } },
    }).catch(() => null);
    if (primaryRole?.permissions) {
      allPermKeys.push(...primaryRole.permissions.map((rp) => rp.permission?.key).filter(Boolean));
    }
  }
  for (const r of additionalRoles) {
    if (Array.isArray(r.permissions)) {
      allPermKeys.push(...r.permissions.map((rp) => rp.permission?.key).filter(Boolean));
    }
  }
  const hasHrPerms = allPermKeys.some((k) => k.startsWith('hr.'));
  const hasFinancePerms = allPermKeys.some(
    (k) => k.startsWith('accounting.') || k.startsWith('treasury.') || k === 'analytics.financial.view'
  );
  const securityNotice = hasHrPerms && hasFinancePerms
    ? 'تنبيه أمني: يجمع هذا العضو بين صلاحيات الموارد البشرية والصلاحيات المالية في نفس الشركة — يُنصح بمراجعة الصلاحيات دوريًا.'
    : null;

  if (actorId && additionalRoles.length > 0) {
    await logAction('role.assign_multiple', actorId, companyId, {
      description: `تعيين أدوار إضافية للمستخدم (${additionalRoles.map((r) => r.name).join('، ')})`,
      targetType: 'user',
      targetId: userId,
      targetName: additionalRoles.map((r) => r.name).join(' + '),
      metadata: {
        userId,
        primaryRoleId,
        additionalRoleIds: additionalRoles.map((r) => r.id),
        additionalRoleKeys: additionalRoles.map((r) => r.key),
        securityNotice,
      },
    });
  }

  return { additionalRoles, securityNotice };
};

const setUserRole = async (userId, companyId, roleId, actorId) => {
  const role = await getSharedPrismaClient().role.findUnique({
    where: { id: roleId },
  });
  if (!role) throw new Error('Role not found');
  // الأدوار المدمجة (OWNER/COMPANY_ADMIN/MANAGER/AGENT/AFFILIATE) مخزّنة بصلاحية
  // نظامية (companyId = '__system__' أو null) ومشتركة بين كل الشركات — كانت
  // المقارنة بترفضها فكان مستحيل إسناد أي دور مدمج لأي مستخدم.
  if (!isRoleAccessibleInCompany(role, companyId)) throw new Error('Role does not belong to this company');

  const userCompany = await getSharedPrismaClient().userCompany.findUnique({
    where: { userId_companyId: { userId, companyId } },
  });
  if (!userCompany) throw new Error('User not found in company');

  const oldRoleId = userCompany.roleId;
  const oldRole = oldRoleId ? await getSharedPrismaClient().role.findUnique({ where: { id: oldRoleId } }) : null;

  const ucData = { roleId };
  if (VALID_ROLE_ENUMS.includes(role.key)) {
    ucData.role = role.key;
  }

  await getSharedPrismaClient().userCompany.update({
    where: { userId_companyId: { userId, companyId } },
    data: ucData,
  });

  if (userCompany.id && typeof getSharedPrismaClient().userCompanyRole?.deleteMany === 'function') {
    await getSharedPrismaClient().userCompanyRole.deleteMany({
      where: { userCompanyId: userCompany.id, roleId },
    });
  }

  clearUserPermissionCache(userId, companyId);

  await logAction('role.assign', actorId, companyId, {
    description: `تعيين دور "${role.name}" لمستخدم`,
    targetType: 'user',
    targetId: userId,
    targetName: role.name,
    metadata: { userId, oldRole: oldRole?.name || null, newRole: role.name },
  });
};

const setUserRoles = async (userId, companyId, { primaryRoleId, additionalRoleIds = [] }, actorId) => {
  const prisma = getSharedPrismaClient();
  const primaryRole = await prisma.role.findUnique({ where: { id: primaryRoleId } });
  if (!primaryRole) throw new Error('Primary role not found');
  if (!isRoleAccessibleInCompany(primaryRole, companyId)) {
    throw new Error('Role does not belong to this company');
  }

  const userCompany = await prisma.userCompany.findUnique({
    where: { userId_companyId: { userId, companyId } },
  });
  if (!userCompany) throw new Error('User not found in company');

  const ucData = { roleId: primaryRole.id };
  if (VALID_ROLE_ENUMS.includes(primaryRole.key)) {
    ucData.role = primaryRole.key;
  } else if (!userCompany.role || !VALID_ROLE_ENUMS.includes(userCompany.role)) {
    ucData.role = 'AGENT';
  }

  await prisma.userCompany.update({
    where: { userId_companyId: { userId, companyId } },
    data: ucData,
  });

  const { additionalRoles, securityNotice } = await syncAdditionalUserRoles({
    userCompanyId: userCompany.id,
    userId,
    companyId,
    primaryRoleId: primaryRole.id,
    additionalIdentifiers: additionalRoleIds,
    actorId,
  });

  await logAction('role.assign', actorId, companyId, {
    description: `تحديث أدوار المستخدم (${[primaryRole.name, ...additionalRoles.map((r) => r.name)].join(' + ')})`,
    targetType: 'user',
    targetId: userId,
    targetName: primaryRole.name,
    metadata: {
      userId,
      primaryRoleId: primaryRole.id,
      additionalRoleIds: additionalRoles.map((r) => r.id),
      securityNotice,
    },
  });

  return { primaryRole, additionalRoles, securityNotice };
};

const getUserPermissions = async (userId, companyId) => {
  if (!userId) return [];

  // Check cache first (disabled in test environment so mock state changes are immediate)
  const isTestEnv = process.env.NODE_ENV === 'test';
  const cacheKey = `${userId}:${companyId || '__all__'}`;
  if (!isTestEnv) {
    const cached = _userPermissionCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.permissions;
    }
  }

  const cacheAndReturn = (perms) => {
    if (!isTestEnv && Array.isArray(perms)) {
      _userPermissionCache.set(cacheKey, {
        permissions: perms,
        expiresAt: Date.now() + PERMISSION_CACHE_TTL_MS,
      });
    }
    return perms;
  };
  const prisma = getSharedPrismaClient();

  // If no companyId is provided (e.g. platform SUPER_ADMIN), resolve platform permissions safely
  if (!companyId) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (user?.role === 'SUPER_ADMIN') {
        const allPermissions = await prisma.permission.findMany({ select: { key: true } });
        return cacheAndReturn(allPermissions.map(p => p.key));
      }
    } catch {}
    return [];
  }

  // Fast-path: dedicated client / external portal roles are not internal company staff members
  let userRoleRecord = null;
  try {
    userRoleRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, companyId: true },
    });
    if (userRoleRecord?.role === 'SHIPPING_CLIENT') {
      return cacheAndReturn(['client-portal.view', 'shipping-client.access']);
    }
  } catch {}

  const userCompany = await prisma.userCompany.findUnique({
    where: { userId_companyId: { userId, companyId } },
    include: {
      roleRef: {
        include: {
          permissions: {
            include: { permission: true },
          },
        },
      },
    },
  });

  // A merchant sees only their own products and is not staff: no AGENT membership, no AGENT permissions.
  const membershipRole = userCompany ? userCompany.roleRef?.key || userCompany.role : 'AGENT';
  if (roleInCompany(userRoleRecord, companyId, membershipRole) === MERCHANT_ROLE) {
    return cacheAndReturn(['products.view']);
  }

  if (!userCompany) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, companyId: true },
      });
      if (user && user.companyId === companyId) {
        if (user.role === 'SHIPPING_CLIENT') {
          return cacheAndReturn(['client-portal.view', 'shipping-client.access']);
        }
        const roleKey = user.role === 'OWNER' ? 'OWNER' : (user.role || 'AGENT');
        const dbRole = await prisma.role.findFirst({
          where: { key: roleKey, isBuiltIn: true, OR: [{ companyId: '__system__' }, { companyId: null }] },
          include: { permissions: { include: { permission: true } } },
        });
        const VALID_ROLE_ENUMS = ['OWNER', 'SUPER_ADMIN', 'COMPANY_ADMIN', 'MANAGER', 'AGENT', 'AFFILIATE'];
        userCompany = await prisma.userCompany.create({
          data: {
            userId,
            companyId,
            role: VALID_ROLE_ENUMS.includes(roleKey) ? roleKey : 'AGENT',
            roleId: dbRole?.id || null,
            isActive: true,
            isDefault: true,
          },
          include: {
            roleRef: {
              include: {
                permissions: {
                  include: { permission: true }
                }
              }
            }
          }
        }).catch(() => null);

        if (dbRole?.permissions?.length) {
          return cacheAndReturn(dbRole.permissions.map(rp => rp.permission.key));
        }
      }
    } catch (e) {
      console.warn('[PERMISSIONS] Auto-heal userCompany failed:', e.message);
    }
    return [];
  }

  const extraRoles = await getAdditionalRoleRecords(prisma, userCompany);
  const extraPerms = [];
  for (const extraRole of extraRoles) {
    if (Array.isArray(extraRole.permissions)) {
      for (const rp of extraRole.permissions) {
        if (rp?.permission?.key) extraPerms.push(rp.permission.key);
      }
    }
  }

  if (userCompany.roleRef) {
    const perms = userCompany.roleRef.permissions.map(rp => rp.permission.key);
    if (perms.length > 0 || extraPerms.length > 0) {
      return cacheAndReturn([...new Set([...perms, ...extraPerms])]);
    }
    // ponytail: roleRef exists but is empty (auto-created without permissions).
    // Fall through to lazy fix below so we attempt to resolve from role enum.
  }

  // ponytail: auto-fix missing roleId — lazy resolution
  if (userCompany.roleId || userCompany.role) {
    try {
      let resolvedRole;

      // Priority 1: try finding by roleId (handles custom + built-in roles)
      if (userCompany.roleId) {
        resolvedRole = await prisma.role.findUnique({
          where: { id: userCompany.roleId },
          include: { permissions: { include: { permission: true } } },
        });
      }

      // Priority 2: try built-in role by legacy role enum
      if (!resolvedRole && userCompany.role) {
        resolvedRole = await prisma.role.findFirst({
          where: {
            key: userCompany.role,
            isBuiltIn: true,
            OR: [
              { companyId: '__system__' },
              { companyId: null },
            ],
          },
          include: { permissions: { include: { permission: true } } },
        });
      }

      // Priority 3: try custom role by key + companyId
      if (!resolvedRole && userCompany.role) {
        resolvedRole = await prisma.role.findFirst({
          where: { key: userCompany.role, companyId, isBuiltIn: false },
          include: { permissions: { include: { permission: true } } },
        });
      }

      if (resolvedRole) {
        await prisma.userCompany.update({
          where: { userId_companyId: { userId, companyId } },
          data: { roleId: resolvedRole.id },
        });
        return cacheAndReturn([
          ...new Set([
            ...resolvedRole.permissions.map(rp => rp.permission.key),
            ...extraPerms,
          ]),
        ]);
      }
    } catch (e) {
      console.warn('[PERMISSIONS] Auto-fix roleId failed:', e.message);
    }
  }

  if (extraPerms.length > 0) {
    return cacheAndReturn([...new Set(extraPerms)]);
  }

  return [];
};

const hasPermission = (permissions, permissionKey) => {
  if (!Array.isArray(permissions)) return false;
  if (Array.isArray(permissionKey)) {
    return permissionKey.some(k => hasPermission(permissions, k));
  }
  if (permissions.includes(permissionKey)) return true;
  const aliases = PERMISSION_ALIASES[permissionKey] || [];
  return aliases.some(alias => permissions.includes(alias));
};

/**
 * Companies where the user is an active member holding permissionKey (an OWNER
 * holds all). Pass companyIds to check only those. Runs outside the tenant scope,
 * which would look every role up in the caller's current company.
 */
const getCompanyIdsWithPermission = (userId, permissionKey, companyIds = null) =>
  require('./tenantContext').bypass(async () => {
    const memberships = await getSharedPrismaClient().userCompany.findMany({
      where: { userId, isActive: true, ...(companyIds ? { companyId: { in: companyIds } } : {}) },
      select: { companyId: true, role: true, roleRef: { select: { key: true } } },
    });
    const allowed = await Promise.all(memberships.map(async (m) =>
      (m.roleRef?.key || m.role) === 'OWNER' ||
      hasPermission(await getUserPermissions(userId, m.companyId), permissionKey)
    ));
    return memberships.filter((_, i) => allowed[i]).map((m) => m.companyId);
  });

const FINANCIAL_VIEW_ROLES = ['OWNER', 'COMPANY_ADMIN', 'MANAGER'];

/** Company revenue and profit: management, or a role granted the financial reports. */
const canViewCompanyFinancials = async (user, companyId) => {
  if (!user?.id || !companyId) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  const membership = await getSharedPrismaClient().userCompany.findUnique({
    where: { userId_companyId: { userId: user.id, companyId } },
    select: { id: true, isActive: true, role: true, roleRef: { select: { key: true } } },
  });
  if (membership && !membership.isActive) return false;
  // A custom role keeps the old enum value in `role`, so its own key decides. Accounts
  // from before memberships have no row yet and carry the role on the user.
  const roleKey = membership ? membership.roleRef?.key || membership.role : user.role;
  if (FINANCIAL_VIEW_ROLES.includes(roleKey)) return true;
  if (membership?.id) {
    const extraKeys = await getAdditionalRoleKeys(membership.id);
    if (extraKeys.some((k) => FINANCIAL_VIEW_ROLES.includes(k))) return true;
  }
  return hasPermission(
    await getUserPermissions(user.id, companyId),
    ['analytics.financial.view', 'accounting.reports.view']
  );
};

module.exports = {
  getPermissions,
  getCompanyIdsWithPermission,
  getCompanyRoles,
  getCompanyRoleByKey,
  createCustomRole,
  updateCustomRole,
  deleteCustomRole,
  setUserRole,
  setUserRoles,
  syncAdditionalUserRoles,
  resolveCompanyRoles,
  getAdditionalRoleKeys,
  isRoleAccessibleInCompany,
  getUserPermissions,
  hasPermission,
  canViewCompanyFinancials,
  clearUserPermissionCache,
  PERMISSION_ALIASES,
};
