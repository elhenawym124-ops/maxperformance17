#!/usr/bin/env node
// `npm run dev` starts tsc --watch and Vite; this waits for Vite, then opens Electron
// against the dev server. Any extra args (e.g. --user-data-dir=...) pass through.
const net = require('node:net');
const { spawn } = require('node:child_process');
const electron = require('electron');

const PORT = 5175;
const WAIT_MS = 30_000;

function portOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ port: PORT, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

(async () => {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (await portOpen()) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const child = spawn(String(electron), ['.', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      VITE_DEV_SERVER_URL: `http://localhost:${PORT}`,
    },
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
})();
