import type { StorefrontThemeCatalogItem } from "../../storefront/themes/catalog";

type ThemePreviewFallbackProps = {
  theme: Pick<StorefrontThemeCatalogItem, "name" | "preview">;
  className?: string;
};

const safeColor = (value: string | undefined, fallback: string) =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

const toCssColor = (value: string | undefined, fallback: string) => {
  const candidate = safeColor(value, fallback);
  if (/^(#|rgb|hsl|oklch|lab|lch|color\(|var\()/i.test(candidate)) {
    return candidate;
  }
  if (/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%/i.test(candidate)) {
    return `hsl(${candidate})`;
  }
  return fallback;
};

export default function ThemePreviewFallback({
  theme,
  className = "",
}: ThemePreviewFallbackProps) {
  const colors = theme.preview?.colors || [];
  const primary = toCssColor(colors[0], "#4a5338");
  const secondary = toCssColor(colors[1], "#f3efe6");
  const accent = toCssColor(colors[2], "#b8a25e");

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ backgroundColor: secondary }}
      aria-label={`معاينة ${theme.name}`}
    >
      <div className="absolute inset-x-0 top-0 h-[13%]" style={{ backgroundColor: primary }} />
      <div
        className="absolute inset-x-[9%] top-[22%] h-[30%] rounded-sm"
        style={{ backgroundColor: primary, opacity: 0.92 }}
      />
      <div className="absolute inset-x-[9%] top-[57%] grid grid-cols-3 gap-[3%]">
        {[0, 1, 2].map((index) => (
          <div key={index} className="aspect-[3/4] rounded-sm bg-white/85" />
        ))}
      </div>
      <div className="absolute inset-0 grid place-items-center">
        <span className="max-w-[80%] truncate rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-black shadow-sm">
          {theme.name}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[5%]" style={{ backgroundColor: accent }} />
    </div>
  );
}
