jest.mock('axios');
const axios = require('axios');
const mockPage = { id: 'r1', pageId: 'p1', instagramAccountId: 'ig1', instagramAccountName: 'Display Name', pageAccessToken: 'page-token' };
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => ({ facebookPage: { findFirst: async () => mockPage } }),
}));
jest.mock('../../services/facebookSystemUserTokenService', () => ({ resolvePageAccessTokenWithSystemUser: async (page) => page.pageAccessToken }));

const { publish } = require('../../services/social/adapters/instagramAdapter');

const graph = (permalink) => axios.request.mockImplementation(async ({ method, url }) => {
  if (url.endsWith('/ig1/media')) return { data: { id: 'container-1' } };
  if (url.endsWith('/ig1/media_publish')) return { data: { id: 'media-1' } };
  if (url.endsWith('/container-1')) return { data: { id: 'container-1', status_code: 'FINISHED' } };
  if (url.endsWith('/media-1') && permalink) return { data: { permalink } };
  throw new Error(`unexpected ${method} ${url}`);
});
const run = () => publish({ companyId: 'c1', target: { targetRef: 'ig1' }, post: { body: 'Hi', mediaUrls: ['https://cdn.example.com/a.jpg'] } });

test('a published Instagram post links to the post itself', async () => {
  graph('https://www.instagram.com/p/abc/');
  expect(await run()).toEqual({ externalId: 'media-1', permalink: 'https://www.instagram.com/p/abc/' });
});

test('a post stays published when its link cannot be read', async () => {
  graph(null);
  expect(await run()).toEqual({ externalId: 'media-1', permalink: null });
});
