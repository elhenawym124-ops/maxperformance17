import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getFacebookAdsDateLabel,
  getFacebookAdsDatePresets,
  isFacebookAdsExplicitDateRange,
  resolveFacebookAdsDateRange,
  toFacebookAdsDateInput,
} from "../facebookAdsReportFilters";

describe("facebookAdsReportFilters", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats date input values from the requested reporting timezone", () => {
    const cairoAfterMidnight = new Date("2026-05-04T22:30:00.000Z");

    expect(toFacebookAdsDateInput(cairoAfterMidnight, "Africa/Cairo")).toBe(
      "2026-05-05",
    );
    expect(toFacebookAdsDateInput(cairoAfterMidnight, "UTC")).toBe(
      "2026-05-04",
    );
  });

  it("resolves today without shifting the ad account timezone to UTC", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-04T22:30:00.000Z"));

    expect(
      resolveFacebookAdsDateRange({ preset: "today" }, "Africa/Cairo"),
    ).toEqual({
      startDate: "2026-05-05",
      endDate: "2026-05-05",
    });
  });

  it("uses explicit custom range dates instead of the custom preset label", () => {
    const presets = getFacebookAdsDatePresets(true);
    const filter = {
      preset: "custom" as const,
      startDate: "2026-11-19",
      endDate: "2026-12-18",
    };

    expect(isFacebookAdsExplicitDateRange(filter)).toBe(true);
    expect(getFacebookAdsDateLabel(filter, presets, "Last 30 Days")).toBe(
      "2026-11-19 - 2026-12-18",
    );
  });

  it("keeps the custom preset label when no explicit dates are stored", () => {
    const presets = getFacebookAdsDatePresets(true);
    const filter = { preset: "custom" as const };

    expect(isFacebookAdsExplicitDateRange(filter)).toBe(false);
    expect(getFacebookAdsDateLabel(filter, presets, "Last 30 Days")).toBe(
      "Custom Range",
    );
  });
});
