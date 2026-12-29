jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn() }));
jest.mock('../../services/systemIncidentAlertService', () => ({
  INCIDENT_TYPES: { FACEBOOK_PAGE_DISCONNECTED: 'FACEBOOK_PAGE_DISCONNECTED' },
  SEVERITIES: { CRITICAL: 'CRITICAL' },
  dispatchIncident: jest.fn(async () => ({ sent: true })),
}));
jest.mock('../../utils/facebookPageTokenUtils', () => ({
  validateFacebookPageAccessToken: jest.fn(),
}));
jest.mock('../../services/facebookSystemUserTokenService', () => ({
  resolveSystemUserPageToken: jest.fn(async () => null),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { dispatchIncident } = require('../../services/systemIncidentAlertService');
const tokenUtils = require('../../utils/facebookPageTokenUtils');
const { resolveSystemUserPageToken } = require('../../services/facebookSystemUserTokenService');
const tenantContext = require('../../services/tenantContext');
const service = require('../../services/facebookPageAccessService');

const OK = { isValid: true };
const graph = (code, message = '') => ({
  isValid: false,
  reason: code === 190 ? 'INVALID_PAGE_ACCESS_TOKEN' : 'FACEBOOK_API_ERROR',
  error: { code, message },
});
const REFUSED = graph(190, 'Error validating access token: The user has not authorized application 1.');
const TIMEOUT = graph('ECONNABORTED', 'timeout of 8000ms exceeded');

let pages;
let answers;
let baseline;
let prisma;

const page = (pageId, companyId, extra = {}) => ({
  id: `row-${pageId}`, pageId, pageName: `Page ${pageId}`, pageAccessToken: `token-${pageId}`,
  companyId, status: 'connected', disconnectedAt: null, updatedAt: new Date('2026-01-01'),
  facebookUserId: 'person-1', ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  baseline = true;
  answers = {};
  pages = [page('1', 'A'), page('2', 'B')];
  tokenUtils.validateFacebookPageAccessToken.mockImplementation(async ({ pageId }) => answers[pageId] || OK);
  resolveSystemUserPageToken.mockResolvedValue(null);
  prisma = {
    $queryRaw: jest.fn(async () => []),
    systemSettings: {
      findUnique: jest.fn(async () => (baseline ? { id: 's' } : null)),
      upsert: jest.fn(async () => { baseline = true; }),
    },
    facebookPage: {
      findMany: jest.fn(async ({ where }) => {
        expect(tenantContext.isBypassed()).toBe(true);
        return pages
          .filter((p) => p.status === where.status)
          .filter((p) => !where.facebookAccount?.facebookUserId || p.facebookUserId === where.facebookAccount.facebookUserId)
          .filter((p) => !where.pageId || !where.pageId.notIn.includes(p.pageId))
          .filter((p) => where.disconnectedAt !== null || !p.disconnectedAt)
          .map((p) => ({ ...p }));
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        const row = pages.find((p) => p.id === where.id && p.status === where.status
          && p.pageAccessToken === where.pageAccessToken
          && (where.disconnectedAt === null ? !p.disconnectedAt : Boolean(p.disconnectedAt)));
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
});

describe('classifyPageAccess', () => {
  test.each([
    ['valid token', OK, 'ok'],
    ['error 190', REFUSED, 'lost'],
    ['not authorized without 190', graph(200, 'The user has not authorized application 1'), 'lost'],
    ['missing page permission', graph(200, 'Requires pages_read_engagement permission'), 'lost'],
    ['missing page permission, code 10', graph(10, 'This requires the pages_messaging permission'), 'lost'],
    ['timeout', TIMEOUT, 'temporary'],
    ['Meta outage', graph(2, 'Service temporarily unavailable'), 'temporary'],
    ['app rate limit', graph(4, 'Application request limit reached'), 'rate_limited'],
    ['page rate limit', graph(80001, 'too many calls to this Page account'), 'rate_limited'],
    ['another error', graph(100, 'Unsupported get request'), 'other'],
  ])('%s', (_name, validation, expected) => {
    expect(service.classifyPageAccess(validation)).toBe(expected);
  });
});

describe('scheduled check', () => {
  test('first run marks dead pages silently, a later loss alerts', async () => {
    baseline = false;
    answers = { 1: REFUSED };
    expect(await service.runPageAccessCheck()).toMatchObject({ silent: true, lost: 1, alerted: 0 });
    expect(pages[0].disconnectedAt).toBeInstanceOf(Date);
    expect(pages[0].updatedAt).toEqual(new Date('2026-01-01'));
    expect(dispatchIncident).not.toHaveBeenCalled();
    expect(baseline).toBe(true);

    answers = { 1: REFUSED, 2: REFUSED };
    await service.runPageAccessCheck();
    expect(dispatchIncident).toHaveBeenCalledTimes(1);
    expect(dispatchIncident.mock.calls[0][0]).toMatchObject({
      companyId: 'B', skipWhatsApp: true, url: '/settings/facebook-oauth',
    });
  });

  test('the first run stays open while a page gave no answer', async () => {
    baseline = false;
    answers = { 1: TIMEOUT };
    await service.runPageAccessCheck();
    expect(baseline).toBe(false);
    answers = { 1: REFUSED };
    await service.runPageAccessCheck();
    expect(dispatchIncident).not.toHaveBeenCalled();
    expect(baseline).toBe(true);
  });

  test('one alert per loss, and again after a relink', async () => {
    answers = { 1: REFUSED };
    await service.runPageAccessCheck();
    await service.runPageAccessCheck();
    expect(dispatchIncident).toHaveBeenCalledTimes(1);

    pages[0].disconnectedAt = null;
    pages[0].pageAccessToken = 'new-token';
    await service.runPageAccessCheck();
    expect(dispatchIncident).toHaveBeenCalledTimes(2);
  });

  test('two processes at the same moment raise one alert', async () => {
    answers = { 1: REFUSED };
    await Promise.all([service.runPageAccessCheck(), service.runPageAccessCheck()]);
    expect(dispatchIncident).toHaveBeenCalledTimes(1);
  });

  test('several pages of one company share one alert', async () => {
    pages = [page('1', 'A'), page('2', 'A')];
    answers = { 1: REFUSED, 2: REFUSED };
    await service.runPageAccessCheck();
    expect(dispatchIncident).toHaveBeenCalledTimes(1);
    expect(dispatchIncident.mock.calls[0][0].message).toContain('«Page 1»، «Page 2»');
  });

  test('timeouts and rate limits change nothing', async () => {
    answers = { 1: TIMEOUT, 2: graph(4, 'Application request limit reached') };
    await service.runPageAccessCheck();
    expect(prisma.facebookPage.updateMany).not.toHaveBeenCalled();
    expect(dispatchIncident).not.toHaveBeenCalled();
  });

  test('a page relinked while it was being checked is left alone', async () => {
    tokenUtils.validateFacebookPageAccessToken.mockImplementation(async ({ pageId }) => {
      if (pageId !== '1') return OK;
      pages[0].pageAccessToken = 'relinked';
      return REFUSED;
    });
    await service.runPageAccessCheck();
    expect(pages[0].disconnectedAt).toBeNull();
    expect(dispatchIncident).not.toHaveBeenCalled();
  });

  test('a page that runs on a system user token is not lost', async () => {
    answers = { 1: REFUSED };
    resolveSystemUserPageToken.mockResolvedValue('system-token');
    await service.runPageAccessCheck();
    expect(pages[0].disconnectedAt).toBeNull();
    expect(dispatchIncident).not.toHaveBeenCalled();
  });

  test('a lost page that answers again loses its mark', async () => {
    pages[0].disconnectedAt = new Date();
    await service.runPageAccessCheck();
    expect(pages[0].disconnectedAt).toBeNull();
  });

  test('pages with recent messages go first', async () => {
    prisma.$queryRaw.mockResolvedValue([{ pageId: '2', lastAt: new Date() }]);
    await service.runPageAccessCheck();
    expect(tokenUtils.validateFacebookPageAccessToken.mock.calls[0][0].pageId).toBe('2');
  });
});

describe('after a login', () => {
  test('checks the other pages of the same person only', async () => {
    pages = [page('1', 'A'), page('2', 'B'), page('3', 'C', { facebookUserId: 'person-2' })];
    answers = { 2: REFUSED, 3: REFUSED };
    await tenantContext.run('A', () =>
      service.checkPagesOfFacebookUser('person-1', { exceptPageIds: ['1'] }));
    expect(tokenUtils.validateFacebookPageAccessToken).toHaveBeenCalledTimes(1);
    expect(dispatchIncident).toHaveBeenCalledTimes(1);
    expect(dispatchIncident.mock.calls[0][0].companyId).toBe('B');
  });

  test('never throws into the login', async () => {
    prisma.facebookPage.findMany.mockRejectedValue(new Error('db down'));
    await expect(service.checkPagesOfFacebookUser('person-1')).resolves.toBeNull();
  });
});

describe('listCompaniesSharingLogin', () => {
  const rows = [
    { pageName: 'P1', companyId: 'B', company: { name: 'Company B' } },
    { pageName: 'P2', companyId: 'B', company: { name: 'Company B' } },
  ];

  test('names the other companies from inside a tenant request', async () => {
    prisma.facebookAccountConnection = { findMany: jest.fn(async () => [{ facebookUserId: 'person-1' }]) };
    prisma.facebookAdsConnectionSource = { findMany: jest.fn(async () => [{ facebookUserId: 'person-2' }]) };
    prisma.facebookPage.findMany = jest.fn(async () => {
      expect(tenantContext.isBypassed()).toBe(true);
      return rows;
    });
    const list = await tenantContext.run('A', () =>
      service.listCompaniesSharingLogin({ companyId: 'A', userId: 'u1' }));
    expect(list).toEqual([{ companyName: 'Company B', pages: ['P1', 'P2'] }]);
    expect(prisma.facebookAccountConnection.findMany.mock.calls[0][0].where.OR)
      .toEqual([{ companyId: 'A', status: 'connected' }, { connectedByUserId: 'u1' }]);
    expect(prisma.facebookPage.findMany.mock.calls[0][0].where.facebookAccount)
      .toEqual({ facebookUserId: { in: ['person-1', 'person-2'] } });
    expect(prisma.facebookPage.findMany.mock.calls[0][0].where.companyId).toEqual({ not: 'A' });
  });

  test('a full revoke also names companies linked for ads only', async () => {
    prisma.facebookPage.findMany = jest.fn(async () => rows);
    prisma.facebookAdsConnectionSource = {
      findMany: jest.fn(async () => [{ companyId: 'C', company: { name: 'Company C' } }]),
    };
    const list = await service.listCompaniesSharingLogin({
      companyId: 'A', facebookUserId: 'person-1', includeAds: true,
    });
    expect(list.map((c) => c.companyName)).toEqual(['Company B', 'Company C']);
  });
});
