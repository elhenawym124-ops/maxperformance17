const https = require('https');
const fs = require('fs');
const path = require('path');

const DRY_RUN = String(process.env.DRY_RUN ?? 'true');
const ORDER_NUMBER = 'ALL';
const REPAIR_URL = 'https://raw.githubusercontent.com/elhenawym124-ops/maxperformance17/main/apps/backend/scripts/one-off/repair-turbo-numeric-reconcile.js?v=' + Date.now();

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
  const target = path.join(__dirname, 'repair-turbo-numeric-reconcile.js');
  fs.writeFileSync(target, await fetchText(REPAIR_URL));
  process.env.DRY_RUN = DRY_RUN;
  process.env.ORDER_NUMBER = ORDER_NUMBER;
  await require(target).main();
})().catch((error) => {
  console.error('TURBO_RECONCILE_RUNNER_FAILED', error);
  process.exitCode = 1;
});
