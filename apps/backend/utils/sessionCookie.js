'use strict';

const jwt = require('jsonwebtoken');
const { getJwtRefreshSecret } = require('./jwtSecret');

const DAYS = 7;

/** Keeps a person who has just signed up signed in, like the login page does. Returns the refresh token. */
const startSession = (res, user, companyId) => {
  const refreshToken = jwt.sign(
    { userId: user.id, role: user.role, merchantId: user.merchantId || null, companyId: companyId || null },
    getJwtRefreshSecret(),
    { expiresIn: `${DAYS}d` },
  );
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
  return refreshToken;
};

module.exports = { startSession };
