// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DOWNLOAD_PACKAGES } from "../downloads/downloadsData";
import { applyRelease, parseRelease, useLiveReleases } from "../downloads/useLiveReleases";

const YML = `version: 99.10.0
files:
  - url: MaxP-Agent-Studio-Setup.exe
    sha512: abc==
    size: 121910286
path: MaxP-Agent-Studio-Setup.exe
releaseDate: '2027-01-01T16:29:01.471Z'
`;
const JSON_FEED = `{
  "platform": "android",
  "latestVersion": "1.3.1",
  "latestVersionCode": 15,
  "minRequiredVersion": "1.0.8",
  "fileSizeBytes": 4646907
}`;
const studio = DOWNLOAD_PACKAGES.find((p) => p.id === "windows-agent-studio")!;

describe("live release versions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the desktop and Android manifests, and nothing else", () => {
    expect(parseRelease(YML)).toEqual({ version: "99.10.0", size: "116.3 MB" });
    expect(parseRelease(JSON_FEED)).toEqual({ version: "1.3.1", size: "4.4 MB" });
    expect(parseRelease("<!DOCTYPE html><title>الصفحة غير موجودة</title>")).toBeNull();
  });

  it("shows the published version and size on the app and its main file", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("agent-studio") ? new Response(YML) : new Response("", { status: 404 })));

    const { result } = renderHook(() => useLiveReleases(DOWNLOAD_PACKAGES));
    const shown = () => result.current.find((p) => p.id === studio.id)!;

    await waitFor(() => expect(shown().version).toBe("v99.10.0"));
    expect(shown().telemetry.primarySize).toBe("116.3 MB");
    expect(shown().files[0]!.size).toBe("116.3 MB");
    const cashier = (list: typeof DOWNLOAD_PACKAGES) => list.find((p) => p.id === "windows-cashier")!.version;
    expect(cashier(result.current)).toBe(cashier(DOWNLOAD_PACKAGES));
  });

  it("hides notes of a release that is not published yet", () => {
    const versions = (v: string) => applyRelease(studio, { version: v }).drawerDetails.changelog.map((c) => c.version);
    expect(versions("4.9.0")[0]).toBe("v4.9.0");
    expect(versions("4.10.0")[0]).toBe("v4.10.0");
    expect(versions("99.0.0")[0]).toBe(studio.drawerDetails.changelog[0]!.version);
  });
});
