#!/usr/bin/env node
/**
 * 📣 إرسال تقرير تحديثات النظام على واتساب (إيه الجديد + مين عمله) يدويًا أو من الكرون.
 *
 * الاستخدام:
 *   node scripts/send-dev-updates-digest.js --dry-run                 # يطبع الرسالة بس
 *   node scripts/send-dev-updates-digest.js                           # 24 ساعة الأخيرة
 *   node scripts/send-dev-updates-digest.js --hours=72 --force
 *   node scripts/send-dev-updates-digest.js --phones=201555256213,2010...
 *   node scripts/send-dev-updates-digest.js --dry-run --json
 */

const path = require('path');

try {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
} catch (_) {
  // dotenv اختياري — البيئة في الإنتاج بتتظبط من PM2
}

const { sendDevUpdatesDigest } = require('../services/devUpdatesDigestService');

function parseArgs(argv) {
  const args = { dryRun: false, force: false, json: false, hours: null, phones: null };
  for (const raw of argv) {
    if (raw === '--dry-run' || raw === '--dry') args.dryRun = true;
    else if (raw === '--force') args.force = true;
    else if (raw === '--json') args.json = true;
    else if (raw.startsWith('--hours=')) args.hours = Number(raw.split('=')[1]) || null;
    else if (raw.startsWith('--phones=')) {
      args.phones = raw
        .split('=')[1]
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const result = await sendDevUpdatesDigest({
    ...(args.hours ? { hours: args.hours } : {}),
    ...(args.phones ? { phones: args.phones } : {}),
    dryRun: args.dryRun,
    force: args.force,
  });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.success ? 0 : 1);
  }

  console.log('──────── التقرير ────────');
  console.log(result.text);
  console.log('─────────────────────────');
  console.log(`commits=${result.commits} authors=${result.authors} recipients=${result.recipients.join(',')}`);
  console.log(`source=${result.source || 'none'}${result.repoRoot ? ` repo=${result.repoRoot}` : ''}`);

  if (result.dryRun) {
    console.log('DRY RUN — لم يتم إرسال أي رسالة.');
    process.exit(0);
  }

  for (const item of result.results) {
    console.log(`${item.sent ? '✅' : '❌'} ${item.phone} ${item.sent ? item.via : item.reason}`);
  }

  if (result.skipped) console.log(`skipped: ${result.skipped}`);
  if (!result.success) console.log(`failed: ${result.reason || 'delivery_failed'}${result.error ? ` — ${result.error}` : ''}`);
  process.exit(result.success ? 0 : 1);
}

main().catch((error) => {
  console.error('❌ dev-updates digest failed:', error.message || error);
  process.exit(1);
});
