'use strict';

/**
 * حارس معماري: ممنوع استخدام الشكل المصفوفي لـ `$transaction([...])` في كود الباك إند.
 *
 * السبب: `getSharedPrismaClient()` بيرجّع client **extended** (حقن companyId تلقائي).
 * Prisma ما بيدعمش الشكل المصفوفي على الـ extended clients — بيترمي:
 *   "All elements of the array need to be Prisma Client promises"
 * وكانت 15 موضع في الإنتاج بتفشل بـ 500 (نقل ملكية شركة، محاولات اتصال الأوردرات،
 * كوبونات الدفع، صرف شركاء المنصة، معاملات واتساب...).
 *
 * البديل الصحيح:
 *   const prisma = getSharedPrismaClient();
 *   await prisma.$transaction(async (tx) => {
 *     await tx.order.update(...);
 *     await tx.callAttemptLog.create(...);
 *   });
 */

const fs = require('fs');
const path = require('path');

const BACKEND_ROOT = path.resolve(__dirname, '../../');
const SCAN_DIRS = ['controller', 'routes', 'services', 'src', 'cron', 'workers', 'middleware', 'utils', 'validators'];
const SKIP_DIRS = new Set(['node_modules', 'tests', '__tests__', 'prisma', '.tmp', 'uploads', 'logs', 'legacy_mysql']);
const ARRAY_FORM = /\$transaction\(\s*\[/;

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), files);
    } else if (entry.isFile() && /\.(js|cjs|mjs)$/.test(entry.name)) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

describe('architecture · prisma transactions', () => {
  it('no backend source uses the unsupported array-form $transaction([...])', () => {
    const offenders = [];

    for (const dir of SCAN_DIRS) {
      for (const file of walk(path.join(BACKEND_ROOT, dir))) {
        const source = fs.readFileSync(file, 'utf8');
        if (ARRAY_FORM.test(source)) {
          offenders.push(path.relative(BACKEND_ROOT, file));
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
