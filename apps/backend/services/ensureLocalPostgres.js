const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawnSync } = require('child_process');

try {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });
} catch (_) {}

const LOG_PREFIX = '[ensureLocalPostgres]';
const PROBE_RETRY_MS = 5000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(1000);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function isLocalHost(hostname) {
  return ['localhost', '127.0.0.1', '::1'].includes(hostname);
}

function getLocalPostgresCandidates() {
  const baseDir = path.join('C:\\', 'Program Files', 'PostgreSQL');
  if (!fs.existsSync(baseDir)) return [];

  return fs
    .readdirSync(baseDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => Number(b) - Number(a))
    .map((version) => {
      const installDir = path.join(baseDir, version);
      return {
        version,
        installDir,
        pgCtlPath: path.join(installDir, 'bin', 'pg_ctl.exe'),
        dataDir: path.join(installDir, 'data')
      };
    })
    .filter((candidate) => fs.existsSync(candidate.pgCtlPath) && fs.existsSync(candidate.dataDir));
}

async function waitForPort(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await canConnect(host, port)) return true;
    await sleep(500);
  }
  return false;
}

// `postgres -C` only reads the configuration (includes and postgresql.auto.conf
// too); it does not touch the data directory's lock file.
function getConfiguredPort({ installDir, dataDir }) {
  const result = spawnSync(path.join(installDir, 'bin', 'postgres.exe'), ['-C', 'port', '-D', dataDir], {
    encoding: 'utf8',
    windowsHide: true
  });
  return result.status === 0 ? Number(result.stdout) : null;
}

// Looks the PID up by name rather than asking `pg_ctl status`: that relies on
// signalling the server, which can fail when it runs under another Windows
// account (the service). Anything unclear counts as running.
function mayBeRunning({ dataDir }) {
  let pid;
  try {
    pid = fs.readFileSync(path.join(dataDir, 'postmaster.pid'), 'utf8').split('\n')[0].trim();
  } catch (error) {
    return error.code !== 'ENOENT';
  }
  const result = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
    encoding: 'utf8',
    windowsHide: true
  });
  return result.status !== 0 || /"postgres\.exe"/i.test(result.stdout);
}

function buildManualStartHints(candidates) {
  const latest = candidates[0];
  if (!latest) {
    return [
      'Start-Service postgresql-x64-17',
      '"C:\\Program Files\\PostgreSQL\\17\\bin\\pg_ctl.exe" start -D "C:\\Program Files\\PostgreSQL\\17\\data"'
    ];
  }

  return [
    `Start-Service postgresql-x64-${latest.version}`,
    `"${latest.pgCtlPath}" start -D "${latest.dataDir}"`
  ];
}

function prefixed(message) {
  return `${LOG_PREFIX} ${message}`;
}

async function ensureLocalPostgres(options = {}) {
  const logger = options.logger || console;
  const databaseUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL/POSTGRES_URL is not set.');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch (error) {
    throw new Error(`Invalid database URL: ${error.message}`);
  }

  const protocol = parsedUrl.protocol.replace(':', '');
  const host = parsedUrl.hostname || 'localhost';
  const port = Number(parsedUrl.port || 5432);

  // Prefer IPv4 loopback for the reachability probe: `localhost` can resolve to
  // ::1 where PostgreSQL is not listening (Windows IPv6 stack flakiness), which
  // made the 1s probe fail even though the server was up on 127.0.0.1.
  const probeHost = host === 'localhost' ? '127.0.0.1' : host;

  if (!['postgresql', 'postgres'].includes(protocol)) {
    logger.log(prefixed(`Skipping auto-start for ${protocol} database.`));
    return { status: 'skipped', reason: 'protocol', protocol, host, port };
  }

  if (!isLocalHost(host)) {
    logger.log(prefixed(`Skipping auto-start for remote host ${host}:${port}.`));
    return { status: 'skipped', reason: 'remote-host', protocol, host, port };
  }

  if (await canConnect(probeHost, port)) {
    logger.log(prefixed(`PostgreSQL is already reachable at ${host}:${port}.`));
    return { status: 'ready', protocol, host, port };
  }

  if (process.platform !== 'win32') {
    throw new Error(`PostgreSQL is not reachable at ${host}:${port}. Start it manually and retry.`);
  }

  const candidates = getLocalPostgresCandidates();
  if (candidates.length === 0) {
    throw new Error('No local PostgreSQL installation was found under C:\\Program Files\\PostgreSQL.');
  }

  // One missed probe also happens when the machine is busy.
  if (await waitForPort(probeHost, port, PROBE_RETRY_MS)) {
    logger.log(prefixed(`PostgreSQL is already reachable at ${host}:${port}.`));
    return { status: 'ready', protocol, host, port };
  }

  // A second start on a data directory in use makes the running server shut
  // itself down, so only start an install that serves this port and is stopped.
  const ports = candidates.map(getConfiguredPort);
  const matching = candidates.filter((_, index) => ports[index] === port);
  if (matching.length === 0) {
    throw new Error(
      [
        `PostgreSQL is not reachable at ${host}:${port}.`,
        ...candidates.map(
          ({ version }, index) => `Not starting PostgreSQL ${version}: it serves port ${ports[index] || '(unknown)'}.`
        ),
        `Start the server for port ${port} yourself and retry.`
      ].join('\n')
    );
  }

  const inUse = matching.find(mayBeRunning);
  if (inUse) {
    throw new Error(
      [
        `PostgreSQL is not reachable at ${host}:${port}.`,
        `Not starting PostgreSQL ${inUse.version}: a server may already be running on ${inUse.dataDir}.`,
        'Check with: Get-Process postgres',
        'Only if it is really stopped, start it with one of:',
        ...buildManualStartHints([inUse]).map((hint) => `  ${hint}`)
      ].join('\n')
    );
  }

  const logDir = path.resolve(__dirname, '..', 'logs');
  const logPath = path.join(logDir, 'postgres-start.log');
  fs.mkdirSync(logDir, { recursive: true });

  for (const candidate of matching) {
    logger.log(prefixed(`Attempting pg_ctl start using PostgreSQL ${candidate.version}...`));

    // No pipes: the server inherits them, and spawnSync would then wait until it stops.
    const result = spawnSync(
      candidate.pgCtlPath,
      ['start', '-D', candidate.dataDir, '-l', logPath],
      { stdio: 'ignore', windowsHide: true }
    );

    if (result.error) {
      logger.warn(prefixed(`pg_ctl failed for ${candidate.version}: ${result.error.message}`));
      continue;
    }

    if (await waitForPort(probeHost, port, 10000)) {
      logger.log(prefixed(`PostgreSQL is now reachable at ${host}:${port}.`));
      return { status: 'started', protocol, host, port, version: candidate.version };
    }

    logger.warn(prefixed(`PostgreSQL ${candidate.version} did not come up. Log: ${logPath}`));
  }

  const hints = buildManualStartHints(matching);
  throw new Error(
    [
      `PostgreSQL is still not reachable at ${host}:${port}.`,
      'Try one of the following commands:',
      ...hints.map((hint) => `  ${hint}`)
    ].join('\n')
  );
}

async function main() {
  try {
    await ensureLocalPostgres();
  } catch (error) {
    const lines = String(error.message || error).split('\n');
    for (const line of lines) {
      console.error(prefixed(line));
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(prefixed(`Unexpected failure: ${error.message}`));
    process.exit(1);
  });
}

module.exports = {
  canConnect,
  ensureLocalPostgres,
  getLocalPostgresCandidates,
  main
};
