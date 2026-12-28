import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'src/storefront');
const EXTS = new Set(['.ts', '.tsx', '.css', '.json']);

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : walk(path.join(dir, entry.name));
    return EXTS.has(path.extname(entry.name)) ? [path.join(dir, entry.name)] : [];
  });

describe('no invented ratings', () => {
  it('has no trustpilot reference or drawn score in storefront source files', () => {
    const offenders = walk(ROOT)
      .filter((file) => /trustpilot|>\s*4\.\d\s*</i.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file));
    expect(offenders, `Files with an invented rating:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('keeps the qassab noir theme free of invented ratings and review counts', () => {
    const file = path.join(ROOT, 'themes/tpl-065-qassab-noir.json');
    const match = fs.readFileSync(file, 'utf8').match(/4\.6|تقييم موثق|\d+ reviews|verifiedPurchase/);
    expect(match?.[0], `Unexpected invented rating in ${path.relative(ROOT, file)}: ${match?.[0]}`).toBeUndefined();
  });
});
