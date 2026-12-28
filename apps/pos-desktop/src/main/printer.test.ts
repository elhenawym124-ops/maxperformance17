// @vitest-environment node
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '' }, BrowserWindow: vi.fn() }));

import { printCheckResult } from './printer';

test('exit 0 counts as printed', () => {
  expect(printCheckResult(null)).toBe('printed');
});

test('exit 3 means not printed', () => {
  expect(printCheckResult({ code: 3, killed: false })).toBe('not_printed');
});

test('other exit codes count as printed', () => {
  expect(printCheckResult({ code: 1, killed: false })).toBe('printed');
  expect(printCheckResult({ code: 'ENOENT' })).toBe('printed');
});

test('timeout counts as printed', () => {
  expect(printCheckResult({ code: null, killed: true })).toBe('printed');
  expect(printCheckResult({ code: 3, killed: true })).toBe('printed');
});
