import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { themeTokenVars } from "../engine/themeTokenVars";
import { StudioCanvasStage } from "../studio/StudioCanvasStage";

const theme = {
  tokens: {
    colors: { primary: "181 61% 15%", primaryForeground: "0 0% 100%" },
    typography: { headingFont: "Cairo", bodyFont: "Tajawal" },
    shape: { buttonRadius: "999px" },
    productCard: null,
  },
};

describe("studio canvas theme", () => {
  it("turns theme tokens into the store's CSS variables", () => {
    expect(themeTokenVars(theme)).toEqual({
      "--primary": "181 61% 15%",
      "--primary-foreground": "0 0% 100%",
      "--font-heading": "Cairo",
      "--font-sans": "Tajawal",
      "--button-radius": "999px",
    });
    expect(themeTokenVars(null)).toEqual({});
  });

  it("puts them on the same root the live store uses, around the page", () => {
    const { container, getByText } = render(
      <StudioCanvasStage deviceMode="desktop" storeStyle={themeTokenVars(theme) as React.CSSProperties}>
        <p>محتوى الصفحة</p>
      </StudioCanvasStage>,
    );
    const root = container.querySelector<HTMLElement>("#storefront-engine-root.storefront-container");
    expect(root?.contains(getByText("محتوى الصفحة"))).toBe(true);
    expect(root?.style.getPropertyValue("--primary")).toBe("181 61% 15%");
    expect(root?.style.getPropertyValue("--font-heading")).toBe("Cairo");
  });
});
