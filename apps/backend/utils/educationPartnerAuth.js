/**
 * Sign-in tokens for education partners (marketers and schools).
 *
 * They are signed with a key derived from the platform secret, not the secret
 * itself: a partner is an outsider, and this way no staff endpoint can accept
 * the token even by mistake.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { getJwtSecret, isMissingAuthSecretError } = require('./jwtSecret');

const TOKEN_TTL = '30d';
const SESSION_OVER = { success: false, code: 'PARTNER_SESSION_OVER', message: 'انتهت الجلسة، سجّل الدخول من جديد' };

const partnerKey = () => crypto.createHmac('sha256', getJwtSecret()).update('education-partner-portal').digest('hex');

const signPartnerToken = (login) =>
  jwt.sign(
    { loginId: login.id, companyId: login.companyId, partnerId: login.partnerId, v: login.sessionVersion },
    partnerKey(),
    { expiresIn: TOKEN_TTL }
  );

/** Requires a live partner session; `req.partnerLogin` then names the partner and company. */
const authenticatePartner = async (req, res, next) => {
  const token = String(req.headers?.authorization || '').match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return res.status(401).json(SESSION_OVER);
  try {
    const claims = jwt.verify(token, partnerKey(), { algorithms: ['HS256'] });
    const login = await getSharedPrismaClient().educationPartnerLogin.findUnique({ where: { id: String(claims.loginId) } });
    const live =
      login && login.isActive && login.sessionVersion === claims.v &&
      login.companyId === claims.companyId && login.partnerId === claims.partnerId;
    if (!live) return res.status(401).json(SESSION_OVER);
    if (req.company?.id && req.company.id !== login.companyId) return res.status(401).json(SESSION_OVER);
    req.partnerLogin = login;
    const tenantContext = require('../services/tenantContext');
    return tenantContext.run(login.companyId, () => next());
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return res.status(401).json(SESSION_OVER);
    console.error('[EDU-PARTNER-AUTH] check failed:', error.message);
    const message = isMissingAuthSecretError(error) ? 'إعدادات المصادقة غير مكتملة' : 'حدث خطأ، حاول مرة أخرى';
    return res.status(500).json({ success: false, message });
  }
};

module.exports = { signPartnerToken, authenticatePartner };
