const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { syncCustomDomains, MARKER } = require('../../services/customDomainCertificateService');

const HOUR = 60 * 60 * 1000;
let root;
let paths;
let reachable;
let refuse;
let commands;

// Stands in for nginx, systemctl, curl and certbot; the files and the certificates are real.
const exec = async (file, args) => {
  if (file === 'curl') {
    const { hostname, pathname } = new URL(args.at(-1));
    return { stdout: reachable.includes(hostname) ? fs.readFileSync(path.join(paths.webroot, pathname), 'utf8') : '<html>' };
  }
  commands.push([file, ...args].join(' '));
  if (refuse === file) throw Object.assign(new Error('failed'), { stderr: `${file} said no` });
  if (file === 'certbot') {
    const names = args.filter((_, index) => args[index - 1] === '-d');
    const folder = path.join(paths.certificates, args[args.indexOf('--cert-name') + 1]);
    fs.mkdirSync(folder, { recursive: true });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1',
      '-subj', '/O=test', '-addext', `subjectAltName=${names.map((name) => `DNS:${name}`).join(',')}`,
      '-keyout', path.join(folder, 'privkey.pem'), '-out', path.join(folder, 'fullchain.pem')], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  }
  return { stdout: '' };
};

const sync = (domains, now = 0, stores = []) => syncCustomDomains({
  prisma: {
    company: { findMany: async () => domains.map((customDomain) => ({ customDomain })) },
    store: { findMany: async () => stores.map((customDomain) => ({ customDomain })) },
  },
  paths, exec, now,
});
const site = (domain) => fs.readFileSync(path.join(paths.available, `${domain}.conf`), 'utf8');
const issued = () => commands.filter((command) => command.startsWith('certbot')).map((command) => command.match(/-d \S+/g).join(' '));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'custom-domain-'));
  paths = Object.fromEntries(['available', 'enabled', 'certificates', 'webroot'].map((name) => [name, path.join(root, name)]));
  Object.values(paths).forEach((folder) => fs.mkdirSync(folder));
  paths.state = path.join(root, 'lib/state.json');
  fs.writeFileSync(path.join(paths.enabled, 'maxp.online.conf'), 'server {\n    server_name maxp.online *.maxp.online;\n}\n');
  // Windows needs a special right for links.
  jest.spyOn(fs, 'symlinkSync').mockImplementation((from, to) => fs.copyFileSync(from, to));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  reachable = [];
  refuse = null;
  commands = [];
});

afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

test('a saved domain that points here gets its site and its certificate, once', async () => {
  reachable = ['shop.com', 'www.shop.com'];
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'issued' });
  expect(issued()).toEqual(['-d shop.com -d www.shop.com']);
  expect(site('shop.com')).toContain('server_name shop.com www.shop.com;');
  expect(site('shop.com')).toContain(`ssl_certificate ${paths.certificates}/shop.com/fullchain.pem;`);
  expect(site('shop.com')).not.toContain('__');
  expect(fs.existsSync(path.join(paths.enabled, 'shop.com.conf'))).toBe(true);
  expect(fs.readdirSync(path.join(paths.webroot, '.well-known/acme-challenge'))).toEqual([]);

  commands = [];
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'active' });
  expect(commands).toEqual([]);
});

test('a domain that does not point here yet waits, without asking for a certificate', async () => {
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'waiting-for-dns' });
  expect(issued()).toEqual([]);
  expect(site('shop.com')).toContain(`${paths.certificates}/maxp.online-0001/fullchain.pem`);
  reachable = ['shop.com'];
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'issued' });
});

test('www is added when it starts to point here', async () => {
  reachable = ['shop.com'];
  await sync(['shop.com']);
  reachable.push('www.shop.com');
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'issued' });
  expect(issued()).toEqual(['-d shop.com', '-d shop.com -d www.shop.com']);
});

test('the platform and the sites set up by hand are left alone', async () => {
  const byHand = 'server {\n    server_name hand.com www.hand.com;\n}\n';
  fs.writeFileSync(path.join(paths.available, 'hand.com.conf'), byHand);
  fs.writeFileSync(path.join(paths.enabled, 'hand.com.conf'), byHand);
  reachable = ['hand.com', 'maxp.online', 'swan.maxp.online'];
  expect(await sync(['hand.com', 'maxp.online', 'swan.maxp.online'])).toEqual({
    'hand.com': 'not-managed', 'maxp.online': 'not-managed', 'swan.maxp.online': 'not-managed',
  });
  expect(commands).toEqual([]);
  expect(site('hand.com')).toBe(byHand);
  expect(fs.readdirSync(paths.available)).toEqual(['hand.com.conf']);
});

test('a site nginx refuses is taken out and not loaded', async () => {
  reachable = ['shop.com'];
  refuse = 'nginx';
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'failed' });
  expect(commands).toEqual(['nginx -t']);
  expect(fs.readdirSync(paths.available)).toEqual([]);
  expect(fs.readdirSync(paths.enabled)).toEqual(['maxp.online.conf']);
});

test('a site nginx did not load goes back to what it was, and is loaded by the next run', async () => {
  reachable = ['shop.com'];
  await sync(['shop.com']);
  const old = site('shop.com').replace('client_max_body_size 100M', 'client_max_body_size 50M');
  fs.writeFileSync(path.join(paths.available, 'shop.com.conf'), old);
  refuse = 'systemctl';
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'failed' });
  expect(site('shop.com')).toBe(old);
  refuse = null;
  expect(await sync(['shop.com'], HOUR)).toEqual({ 'shop.com': 'active' });
  expect(site('shop.com')).toContain('client_max_body_size 100M');
});

test.each(['.shop.com', '*.shop.com', 'Shop.com'])('a name that another file writes as %s is taken', async (name) => {
  fs.writeFileSync(path.join(paths.enabled, 'other.conf'), `server { listen 80; server_name ${name}; }`);
  reachable = ['shop.com'];
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'not-managed' });
});

test('a refused certificate is asked for again later, and later still after a second refusal', async () => {
  reachable = ['shop.com', 'other.com'];
  refuse = 'certbot';
  expect(await sync(['shop.com'])).toEqual({ 'shop.com': 'failed' });
  refuse = null;
  expect(await sync(['shop.com', 'other.com'], HOUR - 1)).toEqual({ 'other.com': 'issued' });
  refuse = 'certbot';
  expect(await sync(['shop.com'], HOUR)).toEqual({ 'shop.com': 'failed' });
  refuse = null;
  expect(await sync(['shop.com'], 3 * HOUR - 1)).toEqual({});
  expect(await sync(['shop.com'], 3 * HOUR)).toEqual({ 'shop.com': 'issued' });
  expect(JSON.parse(fs.readFileSync(paths.state, 'utf8'))).toEqual({});
});

test('only real domain names reach nginx, and a store domain counts too', async () => {
  reachable = ['store.com'];
  expect(await sync(['a.com; } server {', '../../etc', '', '-d.com', `${'a'.repeat(60)}.${'b'.repeat(60)}.com`, 'store.com'], 0, ['www.www.store.com']))
    .toEqual({ 'store.com': 'issued' });
  expect(site('store.com').startsWith(MARKER)).toBe(true);
});
