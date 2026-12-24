// @vitest-environment node
import { expect, it, vi } from 'vitest';

vi.mock('electron', () => ({}));
vi.mock('./store', () => ({ session: { serverUrl: 'http://127.0.0.1:3000' }, settings: {}, windowPlace: {} }));

import { isAllowedExternalUrl } from './window';

it('opens web pages in the browser and nothing else', () => {
  expect(['https://facebook.com/ads', 'http://127.0.0.1:3000/x'].map(isAllowedExternalUrl)).toEqual([true, true]);
  expect(
    ['file:///C:/Windows/system32/calc.exe', 'ms-settings:', 'javascript:alert(1)', 'http://example.com', 'nope'].map(isAllowedExternalUrl),
  ).toEqual([false, false, false, false, false]);
});
