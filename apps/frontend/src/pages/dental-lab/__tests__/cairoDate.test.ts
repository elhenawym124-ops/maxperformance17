// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { labToday } from "../cairoDate";
import { fmtDate, fmtDateTime } from "../shared";

const plain = (text: string) => text.replace(/\u200f/g, "");
const setDevice = (zone: string) => {
  vi.stubEnv("TZ", zone);
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
};

describe.each(["America/Los_Angeles", "Africa/Cairo", "Asia/Tokyo"])("on a device set to %s", (zone) => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("shows Egypt's day", () => {
    setDevice(zone);
    expect(plain(fmtDate("2026-12-29T00:00:00.000Z"))).toBe("٢٩/١٢/٢٠٢٦");
    expect(plain(fmtDate("2026-12-29T22:30:00.000Z"))).toBe("٣٠/١٢/٢٠٢٦");
    // Summer time: three hours ahead
    expect(plain(fmtDate("2026-07-10T21:30:00.000Z"))).toBe("١١/٧/٢٠٢٦");
    expect(plain(fmtDateTime("2026-12-27T17:56:27.000Z"))).toContain("٧:٥٦:٢٧");
    expect(fmtDate(undefined)).toBe("…");
  });

  it("takes today from Egypt", () => {
    setDevice(zone);
    vi.useFakeTimers({ now: new Date("2026-12-31T22:30:00.000Z") });
    expect(labToday().toLocaleDateString("en-CA")).toBe("2027-01-01");
    vi.setSystemTime(new Date("2026-12-31T21:30:00.000Z"));
    expect(labToday().toLocaleDateString("en-CA")).toBe("2026-12-31");
  });
});
