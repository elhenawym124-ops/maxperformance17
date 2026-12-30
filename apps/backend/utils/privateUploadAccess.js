'use strict';

const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { getSharedPrismaClient, executeWithRetry } = require('../services/sharedDatabase');
const { getJwtSecret, getJwtRefreshSecret } = require('./jwtSecret');
const { isSessionRevoked } = require('./sessionRevocation');
const { roleInCompany } = require('./merchantAccountScope');
const { outsideRole } = require('../middleware/staffOnly');
const { getPlatformAdminRoles } = require('../middleware/superAdminMiddleware');
const { setDownloadHeaders } = require('./taskUploadHeaders');

// The folder under uploads/, whatever way the address was written.
const UPLOADS_PATH = /[\\/]uploads[\\/](.+)$/;

/** Stored addresses of the same file: with a leading slash, without it, and in full. */
const storedAs = (relative) => ({
  in: [`/uploads/${relative}`, `uploads/${relative}`, `https://maxp.online/uploads/${relative}`],
});

// A form or an API can store any address. The first record is the one made with the upload.
const FIRST = { createdAt: 'asc' };
const older = (a, b) => (a && b ? (a.createdAt <= b.createdAt ? a : b) : a || b);

const DAY_MS = 24 * 60 * 60 * 1000;

/** The records that can own a task file. Theirs follow the upload; a later one only points at somebody's file. */
const ownRecords = (relative, filePath) => ({
  file: storedAs(relative),
  createdAt: { lte: new Date(fs.statSync(filePath).mtimeMs + DAY_MS) },
});

/**
 * Who a file belongs to: staff of `companies`, and `people` for their own files.
 * Only platform admins open a file that has no owner here. Null: the file is not private.
 * nginx sends these folders to the backend: keep the list equal to the ones in nginx_configs/ and config/customDomain.nginx.conf.
 */
const OWNERS = {
  hr: async (db, relative) => {
    const file = storedAs(relative);
    const [answer, applicant, document] = await Promise.all([
      db.recruitmentFormAnswer.findFirst({
        where: { answerFile: file },
        orderBy: FIRST,
        select: { createdAt: true, response: { select: { form: { select: { companyId: true } } } } },
      }),
      db.applicant.findFirst({ where: { resumeUrl: file }, orderBy: FIRST, select: { createdAt: true, companyId: true } }),
      db.employeeDocument.findFirst({ where: { fileUrl: file }, orderBy: FIRST, select: { createdAt: true, companyId: true } }),
    ]);
    const first = older(older(answer, applicant), document);
    return { companies: [first?.companyId || first?.response?.form?.companyId] };
  },
  'payment-receipts': async (db, relative) => {
    const receipt = await db.paymentReceipt.findFirst({
      where: { receiptImage: storedAs(relative) },
      orderBy: FIRST,
      select: { invoice: { select: { companyId: true } } },
    });
    return { companies: [receipt?.invoice?.companyId] };
  },
  'affiliate-documents': async (db, relative) => {
    const owner = { select: { companyId: true, userId: true } };
    const version = await db.affiliateIdentityDocumentVersion.findFirst({
      where: { fileUrl: storedAs(relative) },
      orderBy: { uploadedAt: 'asc' },
      select: { affiliate: owner },
    });
    const affiliate = version?.affiliate
      || await db.affiliate.findFirst({ where: { identityDocumentUrl: storedAs(relative) }, orderBy: FIRST, ...owner });
    return { companies: [affiliate?.companyId], people: [affiliate?.userId] };
  },
  'affiliate-payouts': async (db, relative) => {
    const payout = await db.affiliatePayout.findFirst({
      where: { proofFileUrl: storedAs(relative) },
      orderBy: FIRST,
      select: { affiliate: { select: { companyId: true, userId: true, user: { select: { companyId: true } } } } },
    });
    const affiliate = payout?.affiliate;
    // A company that markets for another one is paid through one of its own users.
    return { companies: [affiliate?.companyId, affiliate?.user?.companyId], people: [affiliate?.userId] };
  },
  'courier-documents': async (db, relative) => {
    const document = await db.courierDocument.findFirst({
      where: { fileUrl: storedAs(relative) },
      orderBy: FIRST,
      select: { companyId: true },
    });
    return { companies: [document?.companyId] };
  },
  support: async (db, relative) => {
    const ticket = { select: { companyId: true, userId: true, assignedUserId: true } };
    const attachment = await db.supportAttachment.findFirst({
      where: { url: storedAs(relative) },
      orderBy: FIRST,
      select: { SupportTicket: ticket, SupportMessage: { select: { isInternal: true, SupportTicket: ticket } } },
    });
    const owner = attachment?.SupportTicket || attachment?.SupportMessage?.SupportTicket;
    if (attachment?.SupportMessage?.isInternal) return { people: [owner?.assignedUserId] };
    return { companies: [owner?.companyId], people: [owner?.userId, owner?.assignedUserId] };
  },
  // shipping-proof/<companyId>/<file>
  'shipping-proof': async (db, relative) => ({ companies: [relative.split('/')[1]] }),
  // Its screens open files through /api/v1/dental-lab/files/:name, which checks the company.
  'dental-lab': async () => ({}),
  // Stores and old chats show pictures from this folder too. Private: the files of tasks and employees,
  // and what lies in its subfolders (resized copies, deleted attachments).
  tasks: async (db, relative, filePath) => {
    if (relative.split('/').length > 2) return {};
    const { file, createdAt } = ownRecords(relative, filePath);
    const select = { createdAt: true, companyId: true };
    const [attachment, document] = await Promise.all([
      db.taskAttachment.findFirst({ where: { filePath: file, createdAt }, orderBy: FIRST, select }),
      db.employeeDocument.findFirst({ where: { fileUrl: file, createdAt }, orderBy: FIRST, select }),
    ]);
    const first = older(attachment, document);
    return first ? { companies: [first.companyId] } : null;
  },
  'dev-tasks': async () => ({}),
};

const relativeUpload = (filePath) => UPLOADS_PATH.exec(String(filePath || ''))?.[1].replace(/\\/g, '/') || '';

/** The page sends its session cookie with pictures and links; the desktop app sends a token. */
const signedInAs = (req) => {
  const bearer = /^Bearer (.+)$/i.exec(req.headers?.authorization || '')?.[1];
  for (const [token, secret] of [[bearer, getJwtSecret], [req.cookies?.refreshToken, getJwtRefreshSecret]]) {
    if (!token) continue;
    try {
      const session = jwt.verify(token, secret());
      if (session.userId && session.tokenType !== 'THEME_DEVELOPER_CLI') return session;
    } catch { /* expired or made up */ }
  }
  return null;
};

/** The companies this person works in. Outside roles get none: they open their own files only. */
const staffCompanies = async (db, user) => {
  if (user.role === 'SHIPPING_CLIENT') return [];
  const memberships = await db.userCompany.findMany({
    where: { userId: user.id, isActive: true },
    select: { companyId: true, role: true, roleRef: { select: { key: true } } },
  });
  // Old accounts have no membership in their own company.
  if (!memberships.length) return user.companyId && !outsideRole(user) ? [user.companyId] : [];
  return memberships
    .filter(({ companyId, role, roleRef }) => !outsideRole({ role: roleInCompany(user, companyId, roleRef?.key || role) }))
    .map(({ companyId }) => companyId);
};

const mayOpen = async (db, req, { companies = [], people = [] }) => {
  const session = signedInAs(req);
  if (!session) return false;
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, companyId: true, isActive: true, sessionsValidAfter: true },
  });
  if (!user?.isActive || isSessionRevoked(session.iat, user.sessionsValidAfter)) return false;
  if (user.role === 'SUPER_ADMIN' || people.includes(user.id)) return true;

  const owners = companies.filter(Boolean);
  if (owners.length && (await staffCompanies(db, user)).some((companyId) => owners.includes(companyId))) return true;
  return (await getPlatformAdminRoles()).includes(user.role);
};

/**
 * 'public', 'allowed' (private, and the person who sent this request may open it) or 'refused'.
 * Answer a refusal as if the file did not exist.
 */
const uploadAccess = async (req, filePath) => {
  const relative = relativeUpload(filePath);
  const folder = relative.split('/')[0];
  if (!Object.hasOwn(OWNERS, folder)) return 'public';

  // The file decides the company, not the company the request was made in.
  return require('../services/tenantContext').bypass(() => executeWithRetry(async () => {
    const db = getSharedPrismaClient();
    const owner = await OWNERS[folder](db, relative, filePath);
    if (!owner) return 'public';
    return (await mayOpen(db, req, owner)) ? 'allowed' : 'refused';
  }));
};

const sendPrivateUpload = (res, filePath) => {
  res.setHeader('Cache-Control', 'private, no-store');
  setDownloadHeaders(res, filePath);
  return res.sendFile(filePath);
};

const TASK_FILES = path.resolve(__dirname, '../uploads/tasks');

/**
 * Without its record a task file would open for anybody. Call this before deleting attachments, and
 * the function it returns once they are gone: it moves their files to a subfolder nobody opens.
 */
const closeTaskFiles = async (attachments) => {
  const files = new Set();
  await require('../services/tenantContext').bypass(async () => {
    const db = getSharedPrismaClient();
    for (const { id, filePath } of attachments) {
      const name = path.basename(filePath);
      const onDisk = path.join(TASK_FILES, name);
      if (!relativeUpload(`/${filePath}`).startsWith('tasks/') || !fs.existsSync(onDisk)) continue;
      const { file, createdAt } = ownRecords(`tasks/${name}`, onDisk);
      const [own, others] = await Promise.all([
        db.taskAttachment.count({ where: { id, filePath: file, createdAt } }),
        db.taskAttachment.count({ where: { id: { notIn: attachments.map((one) => one.id) }, filePath: file } }),
      ]);
      if (own && !others) files.add(name);
    }
  });
  return () => {
    try {
      if (files.size) fs.mkdirSync(path.join(TASK_FILES, '.deleted'), { recursive: true });
      for (const name of files) fs.renameSync(path.join(TASK_FILES, name), path.join(TASK_FILES, '.deleted', name));
    } catch (error) {
      console.error('[UPLOADS] a deleted attachment kept its file:', error.message);
    }
  };
};

module.exports = { uploadAccess, sendPrivateUpload, closeTaskFiles };
