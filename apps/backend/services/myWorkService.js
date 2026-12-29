/**
 * "My work in all companies": what waits for one person in every company they work in.
 * Each company is judged by the role the person holds there, never by the open company's role.
 * Orders are not here: the app reads them from GET /my-companies/orders, which follows the same rule.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const tenantContext = require('./tenantContext');
const { getUserPermissions, hasPermission } = require('./permissionService');
const { normalizeDateForDb, getEndOfDayInEgypt } = require('../utils/dateUtils');
const { outsideRole } = require('../middleware/staffOnly');

const ITEMS = 8;
/** Older unanswered chats are history, not work: Meta stops free replies long before that. */
const MESSAGE_DAYS = 7;

const INBOX_PERMISSIONS = ['inbox.view', 'inbox.view.own', 'inbox.view.team', 'inbox.view.all'];
const APPROVAL_PERMISSIONS = ['ai.agents', 'ai.config', 'ai.operator.view', 'marketing.campaigns', 'education.demoday.manage'];
const APPROVER_ROLES = ['OWNER', 'COMPANY_ADMIN', 'MANAGER'];

/** The active companies the person is staff in, with the role and permissions held in each. */
const membershipsOf = async (userId) => {
  const rows = await getSharedPrismaClient().userCompany.findMany({
    where: { userId, isActive: true, company: { isActive: true } },
    select: { companyId: true, role: true, roleRef: { select: { key: true } }, company: { select: { name: true } } },
  });
  const all = await Promise.all(rows.map(async (row) => ({
    id: row.companyId,
    name: row.company.name,
    role: row.roleRef?.key || row.role,
    permissions: await getUserPermissions(userId, row.companyId),
  })));
  return all.filter((company) => !outsideRole(company));
};

const may = (company, permission) => company.role === 'OWNER' || hasPermission(company.permissions, permission);

const newestFirst = (a, b) => new Date(b.at || 0) - new Date(a.at || 0);

const messagesOf = async ({ id: companyId }) => {
  const prisma = getSharedPrismaClient();
  const since = new Date(Date.now() - MESSAGE_DAYS * 24 * 60 * 60 * 1000);
  const chats = {
    companyId,
    channel: { in: ['FACEBOOK', 'INSTAGRAM', 'TELEGRAM'] },
    status: { in: ['ACTIVE', 'PENDING'] },
    lastMessageIsFromCustomer: true,
    lastMessageAt: { gte: since },
  };
  const sessions = await prisma.whatsAppSession.findMany({ where: { companyId }, select: { id: true } });
  const contacts = {
    sessionId: { in: sessions.map(({ id }) => id) },
    isArchived: false,
    isGroup: false,
    totalMessages: { gt: 0 },
    lastMessageIsFromMe: false,
    lastMessageAt: { gte: since },
  };
  const newest = { orderBy: { lastMessageAt: 'desc' }, take: ITEMS };
  const [chatCount, contactCount, chatRows, contactRows] = await Promise.all([
    prisma.conversation.count({ where: chats }),
    prisma.whatsAppContact.count({ where: contacts }),
    prisma.conversation.findMany({
      where: chats,
      ...newest,
      select: {
        id: true, channel: true, lastMessageAt: true, lastMessagePreview: true,
        customer: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.whatsAppContact.findMany({
      where: contacts,
      ...newest,
      select: { id: true, name: true, pushName: true, phoneNumber: true, lastMessageAt: true, lastMessagePreview: true },
    }),
  ]);
  return {
    count: chatCount + contactCount,
    items: [
      ...chatRows.map((row) => ({
        id: row.id,
        title: [row.customer?.firstName, row.customer?.lastName].filter(Boolean).join(' ') || null,
        detail: row.lastMessagePreview,
        channel: row.channel,
        at: row.lastMessageAt,
      })),
      // The inbox names a WhatsApp chat this way.
      ...contactRows.map((row) => ({
        id: `wa_${row.id}`,
        title: row.name || row.pushName || row.phoneNumber,
        detail: String(row.lastMessagePreview || '').startsWith('{"from"') ? null : row.lastMessagePreview,
        channel: 'WHATSAPP',
        at: row.lastMessageAt,
      })),
    ],
  };
};

/** The person's own tasks that are late or due today. */
const tasksOf = async ({ id: companyId }, userId) => {
  const prisma = getSharedPrismaClient();
  const where = {
    companyId,
    assignedTo: userId,
    status: { notIn: ['COMPLETED', 'CANCELLED'] },
    dueDate: { lte: getEndOfDayInEgypt() },
  };
  const [count, rows] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      orderBy: { dueDate: 'asc' },
      take: ITEMS,
      select: { id: true, title: true, dueDate: true },
    }),
  ]);
  const now = new Date();
  // A date-only due date is kept at 00:00 UTC, so the one of today is not late yet (as in taskController).
  const today = normalizeDateForDb(now).getTime();
  return {
    count,
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      at: row.dueDate,
      late: row.dueDate < now && row.dueDate.getTime() !== today,
    })),
  };
};

/** Agent requests this person may decide in that company. */
const approvalsOf = async (company) => {
  // Loaded here: the route file starts the whole agent stack.
  const { listCompanyApprovals, mayApprove } = require('../routes/agentApprovalRoutes');
  const user = { role: company.role, userPermissions: company.permissions };
  const mine = (await listCompanyApprovals(company.id, 'pending')).filter((row) =>
    mayApprove(user, String(row.action_type || row.toolName || '').toLowerCase().replace(/\./g, '_')));
  return {
    count: mine.length,
    items: mine.map((row) => ({
      id: String(row.draft_id || row.id),
      title: row.action_type || row.toolName,
      detail: row.reasoning || null,
      at: row.created_at || row.createdAt || null,
    })).sort(newestFirst).slice(0, ITEMS),
  };
};

const SECTIONS = {
  messages: { allowed: (company) => may(company, INBOX_PERMISSIONS), read: messagesOf, sort: newestFirst },
  // Their own tasks need no permission.
  tasks: { allowed: () => true, read: tasksOf, sort: (a, b) => newestFirst(b, a) },
  approvals: {
    allowed: (company) => APPROVER_ROLES.includes(company.role) || may(company, APPROVAL_PERMISSIONS),
    read: approvalsOf,
    sort: newestFirst,
  },
};

/** One section over all companies. A company that fails is named in `missing`, so its zero is not taken for "nothing waits". */
const readSection = (userId, section) => tenantContext.bypass(async () => {
  const { allowed, read, sort } = SECTIONS[section];
  const companies = (await membershipsOf(userId)).filter(allowed);
  const answers = await Promise.allSettled(companies.map((company) => read(company, userId)));
  const result = { allowed: companies.length > 0, total: 0, companies: [], items: [], missing: [] };
  answers.forEach((answer, index) => {
    const { id, name } = companies[index];
    if (answer.status === 'rejected') {
      console.error(`[MY-WORK] ${section} failed for company ${id}:`, answer.reason?.message);
      result.missing.push(name);
      return;
    }
    result.total += answer.value.count;
    result.companies.push({ id, name, count: answer.value.count });
    result.items.push(...answer.value.items.map((item) => ({ ...item, companyId: id, companyName: name })));
  });
  result.items = result.items.sort(sort).slice(0, ITEMS);
  return result;
});

module.exports = { readSection, SECTIONS: Object.keys(SECTIONS) };
