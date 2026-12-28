/**
 * @module assistantWhatsAppLinkService
 * @description Links a person to the WhatsApp number they write from, so the assistant can answer them for all of
 * their companies. Both sides are proven: a signed-in owner asks for a code, and the code arrives from the phone.
 */
const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const tenantContext = require('./tenantContext');
const { getEffectiveAiAutoReplySetting } = require('./aiSettingsResolver');

const CODE_MINUTES = 15;
// No look-alikes (0/O, 1/I): someone may type it by hand.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LINK_TEXT = 'ربط المساعد';
const LINK_MESSAGE = new RegExp(`^${LINK_TEXT}\\s+([A-Z0-9]{10})$`, 'i');
/** What the company inbox keeps in place of a reply: its staff may not see the person's other companies. */
const PRIVATE_REPLY_TEXT = '🔒 رد خاص من المساعد';

const hash = (code) => crypto.createHash('sha256').update(String(code).toUpperCase()).digest('hex');
const newCode = () => Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const refuse = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const isLinkMessage = (text) => LINK_MESSAGE.test(String(text || '').trim());

/** An official number only: on a QR number the replies also show on the company's phone. */
const officialNumber = (companyId, prisma) =>
  prisma.whatsAppSession.findFirst({
    where: { companyId, provider: 'META_CLOUD', status: 'CONNECTED', phoneNumber: { not: null }, aiEnabled: true, autoReply: true },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    select: { id: true, phoneNumber: true },
  });

async function status({ userId, companyId }) {
  const link = await getSharedPrismaClient().assistantWhatsAppLink.findUnique({ where: { userId } });
  return { linked: Boolean(link?.phone && link.companyId === companyId), phone: link?.companyId === companyId ? link.phone : null };
}

async function start({ userId, companyId }) {
  const prisma = getSharedPrismaClient();
  const session = await officialNumber(companyId, prisma);
  if (!session) throw refuse(409, 'محتاج رقم واتساب رسمي (Cloud API) مربوط بالشركة والرد الآلي شغال عليه.');
  const setting = await getEffectiveAiAutoReplySetting(companyId, prisma);
  if (!setting?.autoReplyEnabled) throw refuse(409, 'شغّل الرد الآلي للشركة الأول.');

  const code = newCode();
  const pending = {
    companyId, sessionId: session.id, codeHash: hash(code), phone: null, linkedAt: null,
    codeExpiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000),
  };
  await prisma.assistantWhatsAppLink.upsert({ where: { userId }, update: pending, create: { userId, ...pending } });
  const number = String(session.phoneNumber).replace(/\D/g, '');
  return { url: `https://wa.me/${number}?text=${encodeURIComponent(`${LINK_TEXT} ${code}`)}` };
}

const unlink = ({ userId }) => getSharedPrismaClient().assistantWhatsAppLink.deleteMany({ where: { userId } });

/** The code arrived from a phone: true when it linked. `phone` must be the number WhatsApp verified. */
async function confirm({ companyId, sessionId, phone, text, prisma = getSharedPrismaClient() }) {
  const code = LINK_MESSAGE.exec(String(text || '').trim())?.[1];
  if (!code || !phone) return false;
  const link = await prisma.assistantWhatsAppLink.findFirst({
    where: { codeHash: hash(code), companyId, sessionId, codeExpiresAt: { gt: new Date() } },
    select: { userId: true },
  });
  if (!link) return false;
  // One phone, one person: the newest proof wins. The code works once.
  const [, linked] = await prisma.$transaction([
    prisma.assistantWhatsAppLink.deleteMany({ where: { phone, userId: { not: link.userId } } }),
    prisma.assistantWhatsAppLink.updateMany({
      where: { userId: link.userId, codeHash: hash(code) },
      data: { phone, linkedAt: new Date(), codeHash: null, codeExpiresAt: null },
    }),
  ]);
  return linked.count === 1;
}

/** Who writes from this phone to this number, while they still own the company. */
async function linkedOwner({ companyId, sessionId, phone, prisma = getSharedPrismaClient() }) {
  if (!phone || !prisma?.assistantWhatsAppLink) return null;
  const link = await prisma.assistantWhatsAppLink.findFirst({ where: { phone, companyId, sessionId }, select: { userId: true } });
  if (!link) return null;
  const owner = await prisma.userCompany.findFirst({
    where: { userId: link.userId, companyId, isActive: true, role: 'OWNER', user: { isActive: true } },
    select: { userId: true },
  });
  return owner?.userId || null;
}

// A person has one link, whichever company is open: the automatic company filter would hide the others.
const everyCompany = (work) => (args) => tenantContext.bypass(() => work(args));

module.exports = {
  PRIVATE_REPLY_TEXT,
  isLinkMessage,
  status: everyCompany(status),
  start: everyCompany(start),
  unlink: everyCompany(unlink),
  confirm: everyCompany(confirm),
  linkedOwner: everyCompany(linkedOwner),
};
