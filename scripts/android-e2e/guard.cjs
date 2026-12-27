// Loaded before the real server (node -r): a throwaway local database, no scheduled work, and no way out of this machine.
const crypto = require('crypto');
const net = require('net');

const db = process.env.E2E_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/app';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(db)) throw new Error('The check only runs on a local database.');
Object.assign(process.env, {
  NODE_ENV: 'development', // 'test' makes the server refuse phones without a live socket
  PORT: '4794',
  POSTGRES_URL: db,
  DATABASE_URL: db,
  DIRECT_URL: db,
  JWT_SECRET: crypto.randomBytes(24).toString('hex'),
  JWT_REFRESH_SECRET: crypto.randomBytes(24).toString('hex'),
  NODE_APP_INSTANCE: '1',
});

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guarded(...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = options && typeof options === 'object' ? options.host : args[1];
  if (host && !/^(127\.0\.0\.1|localhost|::1)$/.test(host)) {
    process.nextTick(() => this.destroy(new Error(`blocked call to ${host}`)));
    return this;
  }
  return connect.apply(this, args);
};
