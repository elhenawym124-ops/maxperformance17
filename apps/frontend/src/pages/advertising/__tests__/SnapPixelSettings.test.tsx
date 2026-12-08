// @vitest-environment jsdom
import React from "react";
import fs from "fs";
import path from "path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SnapPixelSettings from "../SnapPixelSettings";
import { getSidebarConfig } from "../../../config/sidebar";
import {
  configureSnapchatPixel,
  loadSnapchatPixel,
  trackSnapViewContent,
  trackSnapAddWishlist,
  resetSnapchatPixelStateForTests,
} from "../../../utils/snapchatPixel";

const mockUpdateSetting = vi.fn();
const mockHandleSave = vi.fn();
const mockHandleReset = vi.fn();

const mockSettingsState = {
  settings: {
    id: "ss-snap-1",
    companyId: "comp-1",
    snapPixelEnabled: true,
    snapPixelId: "67d34640-b7a4-42a8-b821-6434d70f08a4",
    snapTrackPageView: true,
    snapTrackViewContent: true,
    snapTrackAddToCart: true,
    snapTrackInitiateCheckout: true,
    snapTrackPurchase: true,
    snapTrackSearch: true,
    snapTrackAddWishlist: false,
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

vi.mock("../../../services/snapchatEventsApi", () => ({
  listSnapchatConfigs: vi.fn().mockResolvedValue([]),
  createSnapchatConfig: vi.fn().mockResolvedValue({}),
  updateSnapchatConfig: vi.fn().mockResolvedValue({}),
  deleteSnapchatConfig: vi.fn().mockResolvedValue({}),
  testSnapchatConfig: vi.fn().mockResolvedValue({
    result: { success: true },
    config: {},
  }),
}));

describe("Snapchat Pixel — Part B (UI, pixel loader, route, sidebar & dead ref removal)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSnapchatPixelStateForTests();
    delete (window as unknown as { snaptr?: unknown }).snaptr;
    document.head.innerHTML = "";
  });

  it("renders SnapPixelSettings, updates snapPixelId, and saves via useStorefrontSettings", () => {
    render(
      <MemoryRouter>
        <SnapPixelSettings />
      </MemoryRouter>,
    );

    const pixelInput = screen.getByPlaceholderText(
      "مثال: 67d34640-b7a4-42a8-b821-6434d70f08a4",
    ) as HTMLInputElement;
    expect(pixelInput.value).toBe("67d34640-b7a4-42a8-b821-6434d70f08a4");

    fireEvent.change(pixelInput, { target: { value: "snap-new-id-99" } });
    expect(mockUpdateSetting).toHaveBeenCalledWith(
      "snapPixelId",
      "snap-new-id-99",
    );

    const saveButton = screen.getByRole("button", { name: /حفظ/i });
    fireEvent.click(saveButton);
    expect(mockHandleSave).toHaveBeenCalledTimes(1);
  });

  it("loads scevent.min.js, initializes snaptr with PAGE_VIEW, and honors event toggles", () => {
    configureSnapchatPixel({
      trackPageView: true,
      trackViewContent: true,
      trackAddWishlist: false,
    });
    loadSnapchatPixel("snap-pixel-test-1");

    const script = document.querySelector(
      'script[src="https://sc-static.net/scevent.min.js"]',
    );
    expect(script).not.toBeNull();

    const snaptr = (window as unknown as { snaptr?: { queue?: unknown[][] } })
      .snaptr;
    expect(snaptr?.queue?.[0]).toEqual(["init", "snap-pixel-test-1"]);
    expect(snaptr?.queue?.[1]).toEqual(["track", "PAGE_VIEW"]);

    trackSnapViewContent({ id: "p-1", name: "Item 1", price: 150 });
    expect(snaptr?.queue?.length).toBe(3);
    expect(snaptr?.queue?.[2]?.[0]).toBe("track");
    expect(snaptr?.queue?.[2]?.[1]).toBe("VIEW_CONTENT");

    // Disabled toggle must NOT fire
    trackSnapAddWishlist({ id: "p-1", name: "Item 1", price: 150 });
    expect(snaptr?.queue?.length).toBe(3);
  });

  it("mounts /advertising/snapchat-pixel in App.tsx, adds sidebar item, and removes dead snapchat-pixel-pro ref", () => {
    const appSource = fs.readFileSync(
      path.resolve(__dirname, "../../../App.tsx"),
      "utf8",
    );
    expect(appSource).toContain('import("./pages/advertising/SnapPixelSettings")');
    expect(appSource).toContain('path="/advertising/snapchat-pixel"');

    const sections = getSidebarConfig((k) => k, {
      role: "OWNER",
      company: { isCurrent: true, activeApps: ["facebook-ads-pro"] },
    });
    const marketingSection = sections.find((s) => s.id === "marketing");
    const trackingItem = marketingSection?.items.find(
      (i) => i.to === "/advertising/facebook-pixel",
    );
    const snapChild = trackingItem?.children?.find(
      (c) => c.to === "/advertising/snapchat-pixel",
    );
    expect(snapChild).toBeDefined();

    // B6: dead reference snapchat-pixel-pro must be removed from utils/marketplace.ts
    const marketplaceSource = fs.readFileSync(
      path.resolve(__dirname, "../../../utils/marketplace.ts"),
      "utf8",
    );
    expect(marketplaceSource).not.toContain("snapchat-pixel-pro");
  });
});
