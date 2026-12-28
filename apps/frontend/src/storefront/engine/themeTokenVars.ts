type TokenGroup = Record<string, unknown> | undefined;

const TOKEN_VARS: Record<string, Record<string, string>> = {
  typography: { bodyFont: "--font-sans", headingFont: "--font-heading", baseSize: "--base-font-size" },
  shape: { borderRadius: "--radius", buttonRadius: "--button-radius" },
  productCard: {
    borderRadius: "--product-card-radius",
    boxShadow: "--product-card-shadow",
    hoverShadow: "--product-card-hover-shadow",
    badgeRadius: "--product-card-badge-radius",
    buttonRadius: "--product-card-button-radius",
    surfaceOpacity: "--product-card-surface-opacity",
  },
};

/** The theme's colours, fonts and shape as the CSS variables `#storefront-engine-root` reads. */
export function themeTokenVars(theme: { tokens?: unknown } | null | undefined): Record<string, string> {
  const tokens = (theme?.tokens ?? {}) as Record<string, TokenGroup>;
  const vars: Record<string, string> = {};
  Object.entries(tokens["colors"] ?? {}).forEach(([key, value]) => {
    // primaryForeground -> --primary-foreground
    const kebabKey = key.replace(/([a-z0-9]|(?=[A-Z]))([A-Z])/g, "$1-$2").toLowerCase();
    if (value) vars[`--${kebabKey}`] = String(value);
  });
  Object.entries(TOKEN_VARS).forEach(([group, names]) => {
    Object.entries(names).forEach(([key, cssVar]) => {
      const value = tokens[group]?.[key];
      if (value) vars[cssVar] = String(value);
    });
  });
  return vars;
}
