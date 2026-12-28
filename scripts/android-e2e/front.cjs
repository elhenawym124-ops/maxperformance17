// One address for the phone: the pages of the live site (or PAGES_FROM, such as the development copy), with /api answered by the throwaway server on 4794.
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORT = 4793;
const PAGES = process.env.PAGES_FROM || 'https://maxp.online';
const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
const pending = new Map();

const download = (url) => {
  if (!pending.has(url)) {
    pending.set(url, new Promise((resolve, reject) => {
      const file = path.join(cache, crypto.createHash('sha1').update(url).digest('hex'));
      execFile('curl', ['-s', '--compressed', '-m', '30', '--retry', '2', '-o', file, '-w', '%{http_code}|%{content_type}', PAGES + url], (error, out) => {
        const [status, type] = String(out).split('|');
        if (error || !status.startsWith('2')) return reject(error || new Error(status));
        // The pages call their server by its full address: point them here.
        if (/javascript|html|json|css/.test(type)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/https:\/\/(dev\.)?maxp\.online/g, `http://localhost:${PORT}`));
        resolve({ file, type });
      });
    }));
  }
  return pending.get(url);
};

// The server only answers pages it knows. The start page of the real portal apps is https://localhost (shell.localhost in the
// test builds), and a company's own address is https://<company>.maxp.online.
const realOrigin = (origin = '') =>
  origin === 'https://shell.localhost' ? 'https://localhost' : origin.replace(/^http:\/\/([\w-]+)\.localhost:4793$/, 'https://$1.maxp.online');

const upstream = (req) => http.request({ host: '127.0.0.1', port: 4794, path: req.url, method: req.method, headers: req.headers });

const server = http.createServer(async (req, res) => {
  if (/^\/(api|socket\.io|uploads)(\/|\?|$)/.test(req.url)) {
    const { origin } = req.headers;
    if (origin) req.headers.origin = realOrigin(origin);
    const forward = upstream(req);
    forward.on('response', (answer) => {
      if (!/socket\.io|heartbeat|active-call|diagnostic/.test(req.url)) console.log(answer.statusCode, req.method, req.url.slice(0, 120));
      if (origin && answer.headers['access-control-allow-origin'] === realOrigin(origin)) answer.headers['access-control-allow-origin'] = origin;
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    forward.on('error', () => res.writeHead(502).end());
    req.pipe(forward);
    return;
  }
  const url = req.url.split('?')[0];
  try {
    const { file, type } = await download(/\.[a-z0-9]{2,5}$/i.test(url) ? url : '/');
    res.writeHead(200, { 'content-type': type, 'content-security-policy': "connect-src 'self' http://localhost:4793 http://*.localhost:4793 ws: blob: data:" });
    fs.createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});

server.on('upgrade', (req, socket, head) => {
  const forward = upstream(req);
  forward.on('upgrade', (answer, other, rest) => {
    const headers = Object.entries(answer.headers).map(([key, value]) => `${key}: ${value}`).join('\r\n');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n\r\n`);
    if (rest.length) socket.write(rest);
    if (head.length) other.write(head);
    other.pipe(socket).pipe(other);
    socket.on('error', () => other.destroy());
    other.on('error', () => socket.destroy());
  });
  forward.on('response', () => socket.destroy());
  forward.on('error', () => socket.destroy());
  forward.end();
});

server.listen(PORT, '127.0.0.1', () => console.log(`pages on ${PORT}`));
