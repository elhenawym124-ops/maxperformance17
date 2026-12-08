// @vitest-environment jsdom
import React from "react";
import fs from "fs";
import path from "path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TikTokPixelSettings from "../TikTokPixelSettings";
import { getSidebarConfig } from "../../../config/sidebar";

const mockUpdateSetting = vi.fn();
const mockHandleSave = vi.fn();
const mockHandleReset = vi.fn();

const mockSettingsState = {
  settings: {
    id: "ss-1",
    companyId: "comp-1",
    tiktokPixelEnabled: false,
    tiktokPixelId: "",
    tiktokTrackPageView: true,
    tiktokTrackViewContent: true,
    tiktokTrackAddToCart: true,
    tiktokTrackInitiateCheckout: true,
    tiktokTrackPurchase: true,
    tiktokTrackSearch: true,
    tiktokTrackAddToWishlist: false,
  },
  loading: false,
  saving: false,
  updateSetting: mockUpdateSetting,
  handleSave: mockHandleSave,
  handleReset: mockHandleReset,
};

vi.mock("../../../hooks/useStorefrontSettings", () => ({
  useStorefrontSettings: () => mockSettingsState,
}));

describe("TikTokPixelSettings — Part A (route, sidebar & storefront settings)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsState.settings = {
      id: "ss-1",
      companyId: "comp-1",
      tiktokPixelEnabled: true,
      tiktokPixelId: "C0INITIAL123",
      tiktokTrackPageView: true,
      tiktokTrackViewContent: true,
      tiktokTrackAddToCart: true,
      tiktokTrackInitiateCheckout: true,
      tiktokTrackPurchase: true,
      tiktokTrackSearch: true,
      tiktokTrackAddToWishlist: false,
    };
  });

  it("renders TikTok Pixel settings, updates Pixel ID, triggers save, and removes fake Events API inputs", () => {
    render(
      <MemoryRouter>
        <TikTokPixelSettings />
      </MemoryRouter>,
    );

    const pixelInput = screen.getByPlaceholderText("مثال: C0XXXXXXX") as HTMLInputElement;
    expect(pixelInput.value).toBe("C0INITIAL123");

    fireEvent.change(pixelInput, { target: { value: "C0UPDATED99" } });
    expect(mockUpdateSetting).toHaveBeenCalledWith("tiktokPixelId", "C0UPDATED99");

    // Fake storefront Events API token/test-code inputs must be removed
    expect(screen.queryByPlaceholderText("أدخل Access Token")).toBeNull();
    expect(screen.queryByPlaceholderText("اختياري")).toBeNull();

    // Link to canonical TikTok Events API settings page (/tiktok/settings)
    const link = screen.getByRole("link", { name: /Events API/i });
    expect(link.getAttribute("href")).toBe("/tiktok/settings");

    const saveButton = screen.getByRole("button", { name: /حفظ/i });
    fireEvent.click(saveButton);
    expect(mockHandleSave).toHaveBeenCalledTimes(1);
  });

  it("mounts /advertising/tiktok-pixel in App.tsx and exposes it in sidebar with tiktok-integrations", () => {
    const appSource = fs.readFileSync(
      path.resolve(__dirname, "../../../App.tsx"),
      "utf8",
    );
    expect(appSource).toContain('import("./pages/advertising/TikTokPixelSettings")');
    expect(appSource).toContain('path="/advertising/tiktok-pixel"');

    const withApp = getSidebarConfig((k) => k, {
      role: "OWNER",
      company: { isCurrent: true, activeApps: ["tiktok-integrations"] },
    });
    const marketingSection = withApp.find((s) => s.id === "marketing");
    const tiktokPixelItem = marketingSection?.items.find(
      (i) => i.to === "/advertising/tiktok-pixel",
    );
    expect(tiktokPixelItem).toBeDefined();
    expect(tiktokPixelItem?.hidden).toBe(false);

    const withoutApp = getSidebarConfig((k) => k, {
      role: "OWNER",
      company: { isCurrent: true, activeApps: ["crm-basic"] },
    });
    const marketingWithout = withoutApp.find((s) => s.id === "marketing");
    const hiddenItem = marketingWithout?.items.find(
      (i) => i.to === "/advertising/tiktok-pixel",
    );
    expect(hiddenItem?.hidden).toBe(true);
  });
});
