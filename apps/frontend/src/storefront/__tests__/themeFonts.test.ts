import { describe, expect, it } from "vitest";
import { splitThemeFontFamilies } from "../engine/themeFonts";

describe("splitThemeFontFamilies", () => {
  it("separates self-hosted and Google font families in order", () => {
    const result = splitThemeFontFamilies([
      "Cairo",
      "Playfair Display",
      "IBM Plex Sans Arabic",
      "Lora",
    ]);

    expect(result).toEqual({
      selfHosted: [
        { family: "Cairo", href: "/fonts/cairo.css" },
        { family: "IBM Plex Sans Arabic", href: "/fonts/ibm-plex-sans-arabic.css" },
      ],
      google: ["Playfair Display", "Lora"],
    });
  });

  it("matches case-insensitively and removes duplicates while keeping first casing", () => {
    const result = splitThemeFontFamilies([
      "cairo",
      "CAIRO",
      "Manrope",
      "manrope",
      "Playfair Display",
      "playfair display",
    ]);

    expect(result).toEqual({
      selfHosted: [
        { family: "cairo", href: "/fonts/cairo.css" },
        { family: "Manrope", href: "/fonts/manrope.css" },
      ],
      google: ["Playfair Display"],
    });
  });

  it("returns empty arrays for empty input", () => {
    expect(splitThemeFontFamilies([])).toEqual({
      selfHosted: [],
      google: [],
    });
  });
});
