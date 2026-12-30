'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const TEMPLATE = path.join(__dirname, '../config/customDomain.nginx.conf');
const PATHS = {
  available: '/etc/nginx/sites-available',
  enabled: '/etc/nginx/sites-enabled',
  certificates: '/etc/letsencrypt/live',
  webroot: '/var/www/frontend2/dist',
  state: '/var/lib/maxp/custom-domains.json',
};
// Shown until the domain has its own, so the site is there for a domain that sits behind its owner's proxy.
const PLATFORM_CERTIFICATE = 'maxp.online-0001';
// Files without this first line were set up by hand and are left alone.
const MARKER = '# Managed by MaxP (customDomainCertificateService.js)';
// nginx is set to names of up to about 120 characters; a longer one would stop it from loading.
const DOMAIN = /^(?=.{4,100}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const HOUR_MS = 60 * 60 * 1000;

const execute = (file, args) => promisify(execFile)(file, args, { timeout: 150000 });

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

const readState = (file) => {
  try {
    return JSON.parse(read(file)) || {};
  } catch {
    return {};
  }
};

const writeState = (file, state) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
};

/** In one step, so a full disk or a deploy never leaves half a file for nginx to read. */
const replaceFile = (file, content) => {
  fs.writeFileSync(`${file}.new`, content);
  fs.renameSync(`${file}.new`, file);
};

/** Is the name answered by another nginx file: the platform itself, or a site set up by hand? */
function servedByAnotherFile(name, domain, paths) {
  return fs.readdirSync(paths.enabled).filter((file) => file.endsWith('.conf')).some((file) => {
    const content = read(path.join(paths.enabled, file)) || '';
    if (file === `${domain}.conf` && content.startsWith(MARKER)) return false;
    const names = [...content.matchAll(/\bserver_name\s+([^;]+);/g)].flatMap(([, list]) => list.toLowerCase().trim().split(/\s+/));
    return names.some((other) => {
      const base = other.replace(/^\*?\./, '');
      return name === base || (base !== other && name.endsWith(`.${base}`));
    });
  });
}

function certificateNames(domain, paths) {
  const pem = read(path.join(paths.certificates, domain, 'fullchain.pem'));
  if (!pem) return [];
  return [...(new crypto.X509Certificate(pem).subjectAltName || '').matchAll(/DNS:([^,\s]+)/g)].map(([, name]) => name);
}

/** Put the site file in place and load it. If that fails, the previous state comes back and the next run starts over. */
async function applySite(domain, names, certificate, { paths, exec }) {
  const available = path.join(paths.available, `${domain}.conf`);
  const enabled = path.join(paths.enabled, `${domain}.conf`);
  const content = `${MARKER}\n${read(TEMPLATE)
    .replaceAll('__NAMES__', names.join(' '))
    .replaceAll('__CERT_DIR__', `${paths.certificates}/${certificate}`)}`;
  const before = read(available);
  const wasEnabled = fs.existsSync(enabled);
  if (before === content && wasEnabled) return;

  try {
    replaceFile(available, content);
    if (!wasEnabled) {
      fs.rmSync(enabled, { force: true });
      fs.symlinkSync(available, enabled);
    }
    await exec('nginx', ['-t']);
    await exec('systemctl', ['reload', 'nginx']);
  } catch (error) {
    if (!wasEnabled) fs.rmSync(enabled, { force: true });
    if (before === null) fs.rmSync(available, { force: true });
    else replaceFile(available, before);
    throw error;
  }
}

/** Does the name reach this server from the internet? Asked the way Let's Encrypt asks. */
async function reachesThisServer(name, { paths, exec }) {
  const token = crypto.randomUUID();
  const folder = path.join(paths.webroot, '.well-known/acme-challenge');
  const file = path.join(folder, `maxp-${token}`);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, token);
  try {
    for (const scheme of ['http', 'https']) {
      const url = `${scheme}://${name}/.well-known/acme-challenge/maxp-${token}`;
      const { stdout } = await exec('curl', ['-sk', '--max-time', '10', '--max-filesize', '1000', url]).catch(() => ({ stdout: '' }));
      if (stdout === token) return true;
    }
    return false;
  } finally {
    fs.rmSync(file, { force: true });
  }
}

async function syncDomain(domain, context) {
  const { paths, exec } = context;
  const byHand = read(path.join(paths.available, `${domain}.conf`));
  if ((byHand !== null && !byHand.startsWith(MARKER)) || servedByAnotherFile(domain, domain, paths)) return 'not-managed';

  const names = [domain, `www.${domain}`].filter((name) => !servedByAnotherFile(name, domain, paths));
  const covered = certificateNames(domain, paths);
  await applySite(domain, names, covered.length ? domain : PLATFORM_CERTIFICATE, context);

  const ready = [];
  for (const name of names) {
    if (!covered.includes(name) && (await reachesThisServer(name, context))) ready.push(name);
  }
  if (!ready.length) return covered.length ? 'active' : 'waiting-for-dns';

  await exec('certbot', [
    'certonly', '--webroot', '-w', paths.webroot, '--cert-name', domain,
    ...names.filter((name) => covered.includes(name) || ready.includes(name)).flatMap((name) => ['-d', name]),
    '--expand', '--non-interactive', '--agree-tos', '--deploy-hook', 'systemctl reload nginx',
  ]);
  await applySite(domain, names, domain, context);
  return 'issued';
}

/**
 * Give every saved custom domain its nginx site and its certificate. Safe to repeat: a finished domain
 * changes nothing. Renewal is certbot's own timer.
 */
async function syncCustomDomains({ prisma, paths = PATHS, exec = execute, now = Date.now() }) {
  const where = { customDomain: { not: null }, isActive: true };
  const select = { customDomain: true };
  const rows = [
    ...(await prisma.company.findMany({ where, select })),
    ...(await prisma.store.findMany({ where, select })),
  ];
  const domains = [...new Set(rows.map((row) => row.customDomain.trim().toLowerCase().replace(/^(?:www\.)+/, '')))];

  const state = readState(paths.state);
  const results = {};
  for (const domain of domains.filter((name) => DOMAIN.test(name))) {
    if (state[domain]?.retryAt > now) continue;
    try {
      results[domain] = await syncDomain(domain, { paths, exec });
      if (!state[domain] || results[domain] === 'waiting-for-dns') continue;
      delete state[domain];
    } catch (error) {
      // Let's Encrypt stops answering after five failures an hour, so each failure waits longer.
      const failures = (state[domain]?.failures || 0) + 1;
      const reason = String(error.stderr || error.message).trim().slice(-500);
      state[domain] = { failures, retryAt: now + Math.min(24, 2 ** (failures - 1)) * HOUR_MS, reason };
      results[domain] = 'failed';
      console.error(`❌ [CUSTOM-DOMAIN] ${domain}: ${reason}`);
    }
    writeState(paths.state, state);
  }
  return results;
}

module.exports = { syncCustomDomains, MARKER, TEMPLATE };
