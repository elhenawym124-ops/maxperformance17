jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../../services/googleIdentity', () => ({ verifyGoogleIdToken: jest.fn() }));
jest.mock('../../services/agentConnectionsService', () => ({ replaceMailbox: jest.fn() }));

const jwt = require('jsonwebtoken');
const axios = require('axios');
const { verifyGoogleIdToken } = require('../../services/googleIdentity');
const { replaceMailbox } = require('../../services/agentConnectionsService');
const { start, handleCallback } = require('../../controller/gmailConnectController');

const SEND = 'https://www.googleapis.com/auth/gmail.send';
const TEST_COMPANY = 'cmvgsn2wg01mfjux20yv27uqv';
const originalEnv = process.env;

function buildRes() {
  const res = { cookies: {}, statusCode: 200 };
  res.cookie = (name, value) => { res.cookies[name] = value; };
  res.clearCookie = () => {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.redirect = (_code, url) => { res.redirectUrl = url; return res; };
  return res;
}

function begin(companyId = TEST_COMPANY) {
  const res = buildRes();
  start({ user: { id: 'u1' } }, res, companyId);
  return { url: new URL(res.body.url), cookies: res.cookies };
}

async function finish({ state, cookies, query = { code: 'x' } }) {
  const res = buildRes();
  const next = jest.fn();
  await handleCallback({ query: { state, ...query }, cookies, headers: {} }, res, next);
  return { status: res.redirectUrl && new URL(res.redirectUrl).searchParams.get('status'), next };
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env = {
    ...originalEnv,
    JWT_SECRET: 'test-jwt-secret',
    DATA_ENCRYPTION_KEY: 'unit-test-key',
    GOOGLE_SIGNIN_CLIENT_ID: 'cid',
    GOOGLE_SIGNIN_CLIENT_SECRET: 'secret',
  };
  axios.post.mockResolvedValue({ data: { id_token: 'id', refresh_token: 'r1', scope: `openid ${SEND}` } });
  verifyGoogleIdToken.mockResolvedValue({ email: 'shop@example.com' });
});
afterAll(() => { process.env = originalEnv; });

it('asks Google for sending only, never for reading', () => {
  const { url } = begin();
  expect(url.host).toBe('accounts.google.com');
  expect(url.searchParams.get('scope')).toBe(`openid email ${SEND}`);
  expect(url.searchParams.get('access_type')).toBe('offline');
});

it('is closed to every other company until Google approves the permission', () => {
  const res = buildRes();
  start({ user: { id: 'u1' } }, res, 'another-company');
  expect(res.statusCode).toBe(403);
  expect(res.body.url).toBeUndefined();
  expect(res.cookies).toEqual({});
});

it('links the chosen account to the company that started', async () => {
  const { url, cookies } = begin();
  const { status } = await finish({ state: url.searchParams.get('state'), cookies });
  expect(status).toBe('connected');
  expect(replaceMailbox).toHaveBeenCalledWith(TEST_COMPANY, expect.objectContaining({
    createdBy: 'u1',
    config: { user: 'shop@example.com', refreshTokenEncrypted: expect.stringMatching(/^enc:v1:/) },
  }));
});

it.each([['no cookie', {}], ['the cookie of another attempt', { gmail_connect_nonce: 'other' }]])(
  'links nothing when the browser has %s',
  async (_name, cookies) => {
    const { url } = begin();
    const { status } = await finish({ state: url.searchParams.get('state'), cookies });
    expect(status).toBe('failed');
    expect(axios.post).not.toHaveBeenCalled();
    expect(replaceMailbox).not.toHaveBeenCalled();
  },
);

it('says so when the person cancels or unticks the permission', async () => {
  const first = begin();
  expect((await finish({ state: first.url.searchParams.get('state'), cookies: first.cookies, query: { error: 'access_denied' } })).status).toBe('cancelled');
  axios.post.mockResolvedValue({ data: { id_token: 'id', refresh_token: 'r1', scope: 'openid' } });
  const second = begin();
  expect((await finish({ state: second.url.searchParams.get('state'), cookies: second.cookies })).status).toBe('permission');
  expect(replaceMailbox).not.toHaveBeenCalled();
});

it('leaves sign-in and Google Ads answers to their own handlers', async () => {
  for (const state of [jwt.sign({ purpose: 'google_signin' }, 'test-jwt-secret'), 'not-a-state', undefined]) {
    const { next, status } = await finish({ state, cookies: {} });
    expect(next).toHaveBeenCalled();
    expect(status).toBeFalsy();
  }
});
