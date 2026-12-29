import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorefrontTheme } from '../types/theme.types';

const cssLoads = vi.hoisted(() => ({ count: 0, fail: false }));

const theme = (id: string): StorefrontTheme => ({ id }) as StorefrontTheme;
const SENSE_HAVEN = theme('tpl-053-haven-housewares');

const loadModule = async () => {
  vi.resetModules();
  vi.doMock('../styles/sense-haven.css', () => {
    cssLoads.count += 1;
    if (cssLoads.fail) {
      throw new Error('stylesheet failed to load');
    }
    return {};
  });
  return import('../engine/themeStylesheets');
};

describe('themeStylesheets', () => {
  beforeEach(() => {
    cssLoads.count = 0;
    cssLoads.fail = false;
  });

  it('treats an ordinary theme as ready and loads nothing for it', async () => {
    const { isThemeStylesheetReady, loadThemeStylesheets } = await loadModule();

    expect(isThemeStylesheetReady(theme('modern-minimal'))).toBe(true);
    await loadThemeStylesheets(theme('modern-minimal'));
    expect(cssLoads.count).toBe(0);
  });

  it('holds the sense-haven theme back until its stylesheet has loaded, once', async () => {
    const { isThemeStylesheetReady, loadThemeStylesheets } = await loadModule();

    expect(isThemeStylesheetReady(SENSE_HAVEN)).toBe(false);
    await Promise.all([loadThemeStylesheets(SENSE_HAVEN), loadThemeStylesheets(SENSE_HAVEN)]);
    expect(isThemeStylesheetReady(SENSE_HAVEN)).toBe(true);
    await loadThemeStylesheets(SENSE_HAVEN);
    expect(cssLoads.count).toBe(1);
  });

  it('resolves when the stylesheet fails, so the page is not kept hidden', async () => {
    cssLoads.fail = true;
    const { isThemeStylesheetReady, loadThemeStylesheets } = await loadModule();

    await expect(loadThemeStylesheets(SENSE_HAVEN)).resolves.toBeUndefined();
    expect(isThemeStylesheetReady(SENSE_HAVEN)).toBe(false);
  });
});
