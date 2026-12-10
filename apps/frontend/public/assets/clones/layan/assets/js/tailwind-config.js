const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

const SHADE_KEYS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

const SHADE_MIX_LEVELS = {
  50: 0.95,
  100: 0.85,
  200: 0.7,
  300: 0.5,
  400: 0.25,
  500: 0.0,
  600: 0.1,
  700: 0.25,
  800: 0.4,
  900: 0.55,
  1000: 0.7,
};

function generateColorShades(hex) {
  if (!hex) return null;

  const hexToRgb = (hex) => {
    const cleaned = hex.replace(/^#/, "");
    const fullHex =
      cleaned.length === 3
        ? cleaned
            .split("")
            .map((c) => c + c)
            .join("")
        : cleaned;
    const num = parseInt(fullHex, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  };

  const rgbToHex = ({ r, g, b }) =>
    "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

  const mixColors = (base, mixWith, weight) => ({
    r: Math.round((1 - weight) * base.r + weight * mixWith.r),
    g: Math.round((1 - weight) * base.g + weight * mixWith.g),
    b: Math.round((1 - weight) * base.b + weight * mixWith.b),
  });

  const baseColor = hexToRgb(hex);
  const shades = {};

  for (const shade of SHADE_KEYS) {
    const amount = SHADE_MIX_LEVELS[shade];
    const targetColor = shade < 500 ? WHITE : BLACK;
    const mixed = mixColors(baseColor, targetColor, amount);
    shades[shade] = rgbToHex(mixed);
  }

  return shades;
}

// Tailwind config
const DEFAULT_COLOR = window.theme_default_color || "#804ab0";
const IS_EDITING_MODE = window.theme_editing_mode || false;

window.themeConfig = {};

function updateThemeConfig(baseColor) {
  const shades = generateColorShades(baseColor);
  if (!shades) return;

  window.themeConfig["--color-primary"] = shades[500];
  window.themeConfig["--store-primary"] = shades[500];
  Object.entries(shades).forEach(([shade, color]) => {
    window.themeConfig[`--color-primary-${shade}`] = color; // read by theme.css / vitrin-styles.css / slick.css
    window.themeConfig[`--store-primary-${shade}`] = color; // read by the precompiled Tailwind utilities
  });
}

// Initialize theme
updateThemeConfig(DEFAULT_COLOR);

// Tailwind utilities are precompiled (assets/theme/css/tailwind.css, source scripts/tailwind.css).
// Only the store's primary shades are set here, as :root variables the utilities read.

// Inject :root CSS variables
var rootStyle = document.createElement("style");
rootStyle.id = "root-variables";

function generateRootVariables() {
  let cssContent = ":root {\n";
  Object.entries(window.themeConfig).forEach(([key, value]) => {
    if (key.startsWith("--color-primary") || key.startsWith("--store-primary") || key.startsWith("--text-")) {
      cssContent += `  ${key}: ${value};\n`;
    }
  });
  cssContent += "}";
  return cssContent;
}

rootStyle.textContent = generateRootVariables();
document.head.appendChild(rootStyle);

// Expose function to update color dynamically
window.updatePrimaryColor = function (newColor) {
  updateThemeConfig(newColor);

  var rootStyleTag = document.getElementById("root-variables");
  if (rootStyleTag) rootStyleTag.textContent = generateRootVariables();
};
