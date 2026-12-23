/** Resolves a theme preference ("system" follows the OS) and keeps the `<html>` class in sync. */
export type ThemeMode = 'light' | 'dark';

export function resolveTheme(preference: 'light' | 'dark' | 'system'): ThemeMode {
  if (preference === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return preference;
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.classList.toggle('dark', mode === 'dark');
}

/** Returns a cleanup for the OS theme listener. */
export function watchSystemTheme(preference: 'light' | 'dark' | 'system', onChange: (mode: ThemeMode) => void): () => void {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = () => {
    if (preference === 'system') onChange(resolveTheme('system'));
  };
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

export function preferredThemeSetting(brandingMode: string | null | undefined): 'light' | 'dark' | 'system' {
  return brandingMode === 'dark' ? 'dark' : brandingMode === 'light' ? 'light' : 'system';
}
