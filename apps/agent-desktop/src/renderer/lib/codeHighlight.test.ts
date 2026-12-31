import { describe, expect, it } from 'vitest';
import { repairStreamingMarkdown, tokenizeCode } from './codeHighlight';

describe('codeHighlight', () => {
  it('tokenizes keywords, strings, numbers, comments, and functions', () => {
    const tokens = tokenizeCode('const total = calc(42, "ok"); // sum', 'ts');
    expect(tokens.some((t) => t.kind === 'kw' && t.text === 'const')).toBe(true);
    expect(tokens.some((t) => t.kind === 'fn' && t.text === 'calc')).toBe(true);
    expect(tokens.some((t) => t.kind === 'num' && t.text === '42')).toBe(true);
    expect(tokens.some((t) => t.kind === 'str' && t.text === '"ok"')).toBe(true);
    expect(tokens.some((t) => t.kind === 'cm' && t.text.includes('sum'))).toBe(true);
  });

  it('distinguishes JSON property keys from string values', () => {
    const tokens = tokenizeCode('{"status": "shipped", "count": 5}', 'json');
    expect(tokens.some((t) => t.kind === 'prop' && t.text === '"status"')).toBe(true);
    expect(tokens.some((t) => t.kind === 'str' && t.text === '"shipped"')).toBe(true);
    expect(tokens.some((t) => t.kind === 'num' && t.text === '5')).toBe(true);
  });

  it('auto-closes dangling code fences and unmatched bold mid-stream', () => {
    expect(repairStreamingMarkdown('```ts\nconst x = 1;')).toContain('\n```');
    expect(repairStreamingMarkdown('إجمالي المبيعات **اليوم')).toBe('إجمالي المبيعات **اليوم**');
    expect(repairStreamingMarkdown('نص عادي مكتمل **مهم**')).toBe('نص عادي مكتمل **مهم**');
  });
});
