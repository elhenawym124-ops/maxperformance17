const { getSharedPrismaClient } = require("../services/sharedDatabase");

function formatUserDisplayName(user) {
  if (!user) return null;
  const fullName = [user.firstName, user.lastName]
    .filter((part) => typeof part === "string" && part.trim())
    .join(" ")
    .trim();
  return fullName || user.email || user.id || null;
}

async function fetchUsersLookupMap(prisma, userIds = []) {
  const uniqueIds = Array.from(
    new Set(
      (userIds || [])
        .filter((id) => typeof id === "string" && id.trim())
        .map((id) => id.trim()),
    ),
  );

  if (uniqueIds.length === 0 || typeof prisma?.user?.findMany !== "function") {
    return new Map();
  }

  try {
    const users = await prisma.user.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
      },
    });

    const map = new Map();
    for (const user of users || []) {
      map.set(user.id, {
        id: user.id,
        name: formatUserDisplayName(user),
        email: user.email || null,
        role: user.role || null,
      });
    }
    return map;
  } catch (error) {
    console.warn("⚠️ [FACEBOOK-AUDIT] Failed to resolve user names:", error.message);
    return new Map();
  }
}

async function resolveActorUser(prisma, userId) {
  if (!userId) return null;
  const map = await fetchUsersLookupMap(prisma, [userId]);
  return map.get(userId) || { id: userId, name: null, email: null, role: null };
}

async function recordFacebookAuditEvent({
  companyId,
  userId = null,
  action,
  description,
  targetType = "FACEBOOK_ACCOUNT",
  targetId = null,
  targetName = null,
  metadata = {},
  severity = "MEDIUM",
  isSuccess = true,
  errorMessage = null,
}) {
  if (!companyId || !action || !description) return null;

  try {
    const prisma = getSharedPrismaClient();
    if (typeof prisma?.activityLog?.create !== "function") {
      return null;
    }

    const actor = userId ? await resolveActorUser(prisma, userId) : null;
    const enrichedMetadata = {
      ...metadata,
      actorName: actor?.name || metadata?.actorName || null,
      actorEmail: actor?.email || metadata?.actorEmail || null,
    };

    return await prisma.activityLog.create({
      data: {
        companyId,
        userId: userId || null,
        category: "FACEBOOK",
        action,
        description,
        targetType,
        targetId: targetId || null,
        targetName: targetName || null,
        metadata: JSON.stringify(enrichedMetadata),
        severity,
        isSuccess,
        errorMessage,
      },
    });
  } catch (error) {
    console.warn("⚠️ [FACEBOOK-AUDIT] Failed to write audit log:", error.message);
    return null;
  }
}

function safeParseJson(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * يبني شرط Prisma لسجل أحداث فيسبوك.
 * scope محفوظ داخل metadata كنص JSON، فبنفلتر عليه بـ contains.
 */
function buildFacebookAuditWhere({
  companyId,
  scope = "all",
  action,
  severity,
  userId,
  accountId,
  search,
  startDate,
  endDate,
}) {
  const and = [{ companyId, category: "FACEBOOK" }];
  const normalizedScope = String(scope || "all").trim().toLowerCase();

  if (normalizedScope !== "all") {
    and.push({ metadata: { contains: `"scope":"${normalizedScope}"` } });
  }
  if (action) and.push({ action });
  if (severity) and.push({ severity: String(severity).trim().toUpperCase() });
  if (userId) and.push({ userId });

  if (accountId) {
    and.push({
      OR: [
        { targetId: accountId },
        { metadata: { contains: `"accountConnectionId":"${accountId}"` } },
        { metadata: { contains: `"id":"${accountId}"` } },
      ],
    });
  }

  const term = typeof search === "string" ? search.trim() : "";
  if (term) {
    and.push({
      OR: [
        { description: { contains: term, mode: "insensitive" } },
        { targetName: { contains: term, mode: "insensitive" } },
        { action: { contains: term, mode: "insensitive" } },
        { metadata: { contains: term, mode: "insensitive" } },
      ],
    });
  }

  const createdAt = {};
  if (startDate) {
    const gte = new Date(startDate);
    if (!Number.isNaN(gte.getTime())) createdAt.gte = gte;
  }
  if (endDate) {
    const lte = new Date(endDate);
    if (!Number.isNaN(lte.getTime())) createdAt.lte = lte;
  }
  if (Object.keys(createdAt).length > 0) and.push({ createdAt });

  return { AND: and };
}

async function getFacebookAuditLogs(
  prisma,
  {
    companyId,
    scope = "all",
    action = null,
    severity = null,
    userId = null,
    accountId = null,
    search = null,
    startDate = null,
    endDate = null,
    limit = 50,
    page = 1,
  } = {},
) {
  if (!companyId || typeof prisma?.activityLog?.findMany !== "function") {
    return { logs: [], total: 0, page: 1, limit: 50 };
  }

  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);

  const where = buildFacebookAuditWhere({
    companyId,
    scope,
    action,
    severity,
    userId,
    accountId,
    search,
    startDate,
    endDate,
  });

  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: parsedLimit,
      skip: (parsedPage - 1) * parsedLimit,
    }),
    typeof prisma.activityLog.count === "function"
      ? prisma.activityLog.count({ where })
      : Promise.resolve(0),
  ]);

  const paginatedRows = (rows || []).map((row) => ({
    ...row,
    parsedMetadata: safeParseJson(row.metadata),
  }));

  const userMap = await fetchUsersLookupMap(
    prisma,
    paginatedRows.map((row) => row.userId),
  );

  const logs = paginatedRows.map((row) => {
    const lookedUpUser = row.userId ? userMap.get(row.userId) : null;
    const fallbackName = row.parsedMetadata?.actorName || null;
    const fallbackEmail = row.parsedMetadata?.actorEmail || null;

    return {
      id: row.id,
      action: row.action,
      description: row.description,
      targetType: row.targetType,
      targetId: row.targetId,
      targetName: row.targetName,
      severity: row.severity,
      isSuccess: row.isSuccess,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt,
      metadata: row.parsedMetadata,
      user: lookedUpUser || {
        id: row.userId || null,
        name: fallbackName,
        email: fallbackEmail,
        role: null,
      },
    };
  });

  return {
    logs,
    total,
    page: parsedPage,
    limit: parsedLimit,
  };
}

module.exports = {
  buildFacebookAuditWhere,
  fetchUsersLookupMap,
  formatUserDisplayName,
  getFacebookAuditLogs,
  recordFacebookAuditEvent,
  resolveActorUser,
};
