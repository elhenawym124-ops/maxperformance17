import { SELF_HOSTED_FONT_STYLESHEETS } from './selfHostedFonts';

export const splitThemeFontFamilies = (
  families: string[],
): { selfHosted: Array<{ family: string; href: string }>; google: string[] } => {
  const seen = new Set<string>();
  const selfHosted: Array<{ family: string; href: string }> = [];
  const google: string[] = [];

  for (const family of families) {
    const key = family.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const href = SELF_HOSTED_FONT_STYLESHEETS[key];
    if (href) {
      selfHosted.push({ family, href });
    } else {
      google.push(family);
    }
  }

  return { selfHosted, google };
};
