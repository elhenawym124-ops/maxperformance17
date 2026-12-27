'use strict';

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

/**
 * Who a file belongs to: staff of `companies`, and `people` for their own files.
 * Only platform admins open a file that has no owner here.
 * nginx sends these folders to the backend: keep the list equal to the ones in nginx_configs/.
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
};

const relativeUpload = (filePath) => UPLOADS_PATH.exec(String(filePath || ''))?.[1].replace(/\\/g, '/') || '';

const isPrivateUpload = (filePath) => Object.hasOwn(OWNERS, relativeUpload(filePath).split('/')[0]);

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

/** Whether the person who sent this request may open this private file. */
const mayOpenPrivateUpload = async (req, filePath) => {
  const session = signedInAs(req);
  if (!session) return false;

  // The file decides the company, not the company the request was made in.
  return require('../services/tenantContext').bypass(() => executeWithRetry(async () => {
    const db = getSharedPrismaClient();
    const user = await db.user.findUnique({
      where: { id: session.userId },
      select: { id: true, role: true, companyId: true, isActive: true, sessionsValidAfter: true },
    });
    if (!user?.isActive || isSessionRevoked(session.iat, user.sessionsValidAfter)) return false;
    if (user.role === 'SUPER_ADMIN') return true;

    const relative = relativeUpload(filePath);
    const { companies = [], people = [] } = await OWNERS[relative.split('/')[0]](db, relative);
    if (people.includes(user.id)) return true;
    const owners = companies.filter(Boolean);
    if (owners.length && (await staffCompanies(db, user)).some((companyId) => owners.includes(companyId))) return true;
    return (await getPlatformAdminRoles()).includes(user.role);
  }));
};

/** Answers "not found" to everybody else, so the answer does not tell that the file exists. */
const sendPrivateUpload = async (req, res, filePath) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!(await mayOpenPrivateUpload(req, filePath))) {
    return res.status(404).json({ success: false, error: 'Asset Not Found', message: 'الملف المطلوب غير موجود' });
  }
  setDownloadHeaders(res, filePath);
  return res.sendFile(filePath);
};

module.exports = { isPrivateUpload, sendPrivateUpload };
