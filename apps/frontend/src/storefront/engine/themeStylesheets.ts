// Stylesheets that only one theme needs. The theme provider waits for them
// before it shows the page, so there is no unstyled flash.
//
// impact-sound.css is not here on purpose: several sections fall back to their
// "impact-*" variant when a theme names a variant they do not know, so any theme
// can end up needing it. It stays in the shell.

import type { StorefrontTheme } from '../types/theme.types';

interface ThemeStylesheet {
  themeId: string;
  load: () => Promise<unknown>;
}

const THEME_STYLESHEETS: readonly ThemeStylesheet[] = [
  // Every rule in it is scoped to this theme id.
  { themeId: 'tpl-053-haven-housewares', load: () => import('../styles/sense-haven.css') },
];

const loaded = new Set<ThemeStylesheet>();
const pending = new Map<ThemeStylesheet, Promise<void>>();

const missingFor = (theme: StorefrontTheme): ThemeStylesheet[] =>
  THEME_STYLESHEETS.filter((entry) => entry.themeId === theme.id && !loaded.has(entry));

export const isThemeStylesheetReady = (theme: StorefrontTheme): boolean =>
  missingFor(theme).length === 0;

// Never rejects: a stylesheet that fails to load must not keep the page hidden.
export const loadThemeStylesheets = async (theme: StorefrontTheme): Promise<void> => {
  await Promise.all(
    missingFor(theme).map((entry) => {
      const running = pending.get(entry);
      if (running) {
        return running;
      }
      const promise = Promise.resolve()
        .then(() => entry.load())
        .then(
          () => {
            loaded.add(entry);
          },
          () => undefined,
        )
        .finally(() => {
          pending.delete(entry);
        });
      pending.set(entry, promise);
      return promise;
    }),
  );
};
