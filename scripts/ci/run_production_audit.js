const https = require('https');
const fs = require('fs');
const path = require('path');

const DRY_RUN = 'true';
const ORDER_NUMBER = 'ALL';
const REPAIR_URL = 'https://raw.githubusercontent.com/elhenawym124-ops/maxperformance17/main/apps/backend/scripts/one-off/repair-turbo-numeric-reconcile.js';

function fetchText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        return resolve(fetchText(res.headers.location, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

(async () => {
  const target = path.resolve(process.cwd(), 'scripts/one-off/repair-turbo-numeric-reconcile.js');
  const code = await fetchText(REPAIR_URL);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, code);
  process.env.DRY_RUN = DRY_RUN;
  process.env.ORDER_NUMBER = ORDER_NUMBER;
  const repair = require(target);
  await repair.main();
})().catch((error) => {
  console.error('TEMP_REPAIR_RUNNER_FAILED', error);
  process.exitCode = 1;
});
