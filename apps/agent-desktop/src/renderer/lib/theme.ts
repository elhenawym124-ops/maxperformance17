/** Resolves theme, accent tint, and layout density and keeps `<html>` in sync. */
export type ThemeMode = 'light' | 'dark';

export interface AccentPreset {
  id: string;
  label: string;
  /** CSS variable name defined in tokens.css (zero raw hex in TSX). */
  cssVar: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: 'default', label: 'الافتراضي', cssVar: '--swatch-petrol' },
  { id: 'company', label: 'لون الشركة', cssVar: '--company-primary' },
  { id: 'persimmon', label: 'مرجاني', cssVar: '--swatch-persimmon' },
  { id: 'emerald', label: 'زمردي', cssVar: '--swatch-emerald' },
  { id: 'sapphire', label: 'أزرق عميق', cssVar: '--swatch-sapphire' },
  { id: 'amber', label: 'كهرماني', cssVar: '--swatch-amber' },
  { id: 'plum', label: 'بنفسجي هادئ', cssVar: '--swatch-plum' },
];

const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;

export function resolveTheme(preference: 'light' | 'dark' | 'system'): ThemeMode {
  if (preference === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return preference;
}

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.classList.toggle('dark', mode === 'dark');
}

export function applyAccentAndTint(opts: {
  accentColor?: string | null;
  companyPrimary?: string | null;
  tintedCanvas?: boolean;
}): void {
  const root = document.documentElement;
  const company = opts.companyPrimary && SAFE_HEX.test(opts.companyPrimary.trim()) ? opts.companyPrimary.trim() : null;
  if (company) root.style.setProperty('--company-primary', company);
  else root.style.removeProperty('--company-primary');

  const raw = (opts.accentColor ?? '').trim();
  const preset = ACCENT_PRESETS.find((p) => p.id === raw);
  if (!raw || raw === 'default') {
    if (company && opts.tintedCanvas !== false) {
      root.style.setProperty('--active-accent', 'var(--company-primary)');
    } else {
      root.style.removeProperty('--active-accent');
    }
  } else if (preset) {
    root.style.setProperty('--active-accent', `var(${preset.cssVar})`);
  } else if (SAFE_HEX.test(raw)) {
    root.style.setProperty('--active-accent', raw);
  } else {
    root.style.removeProperty('--active-accent');
  }

  const shouldTint = opts.tintedCanvas !== false && Boolean(company || (raw && raw !== 'default'));
  root.dataset.tinted = shouldTint ? 'true' : 'false';
}

export function applyChatTextScale(percent?: number): void {
  const clamped = Math.max(90, Math.min(125, Number(percent) || 100));
  document.documentElement.style.setProperty('--chat-scale', String(clamped / 100));
}

export function applySurfacePrefs(opts: { windowGlass?: boolean; surfaceGrain?: boolean }): void {
  const root = document.documentElement;
  root.dataset.glass = opts.windowGlass ? 'true' : 'false';
  root.dataset.grain = opts.surfaceGrain !== false ? 'true' : 'false';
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
