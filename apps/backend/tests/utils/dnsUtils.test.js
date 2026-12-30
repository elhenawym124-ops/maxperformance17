const dns = require('dns').promises;
const { verifyDomainDNS } = require('../../utils/dnsUtils');

const SERVER = '153.92.223.119';
let ipv4;
let ipv6;

beforeEach(() => {
  ipv4 = [SERVER];
  ipv6 = [];
  jest.spyOn(dns, 'resolve4').mockImplementation(async () => ipv4);
  jest.spyOn(dns, 'resolve6').mockImplementation(async () => ipv6);
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('certificate'));
});
afterEach(() => jest.restoreAllMocks());

test('connected when the domain opens the platform over https', async () => {
  global.fetch.mockResolvedValue({ json: async () => ({ build: { gitSha: 'x' } }) });
  ipv4 = ['104.16.0.1'];
  expect(await verifyDomainDNS('shop.com')).toMatchObject({ success: true, secure: true });
});

test('connected and secure when it points here and opens', async () => {
  global.fetch.mockResolvedValue({ json: async () => ({ build: { gitSha: 'x' } }) });
  expect(await verifyDomainDNS('shop.com')).toMatchObject({ success: true, secure: true });
});

test('a second record elsewhere loses visitors even when the site opens from here', async () => {
  global.fetch.mockResolvedValue({ json: async () => ({ build: { gitSha: 'x' } }) });
  ipv6 = ['2001:db8::1'];
  expect((await verifyDomainDNS('shop.com')).success).toBe(false);
});

test('another site that answers https is not the platform', async () => {
  global.fetch.mockResolvedValue({ json: async () => ({ status: 'ok' }) });
  ipv4 = ['203.0.113.5'];
  expect((await verifyDomainDNS('shop.com')).success).toBe(false);
});

test('points here without a certificate yet', async () => {
  expect(await verifyDomainDNS('shop.com')).toMatchObject({ success: true, secure: false, record: SERVER });
});

test.each([
  ['a CNAME to maxp.online, which ends at Cloudflare', ['104.21.52.106', '172.67.198.46'], []],
  ['a second A record elsewhere', [SERVER, '203.0.113.5'], []],
  ['an AAAA record', [SERVER], ['2001:db8::1']],
  ['no record', [], []],
])('not connected: %s', async (_, a, aaaa) => {
  ipv4 = a;
  ipv6 = aaaa;
  expect((await verifyDomainDNS('shop.com')).success).toBe(false);
});
