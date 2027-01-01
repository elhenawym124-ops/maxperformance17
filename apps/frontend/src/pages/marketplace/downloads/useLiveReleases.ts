import { useEffect, useState } from "react";
import type { DownloadPackage } from "./downloadsData";

export interface LiveRelease {
  version: string;
  size?: string;
}

/** Reads the published manifest: electron-builder `latest.yml`, or `latest-android*.json`. */
export function parseRelease(text: string): LiveRelease | null {
  const version = text.match(/^\s*"?(?:latestVersion|version)"?:\s*['"]?(\d+(?:\.\d+)+)/m)?.[1];
  if (!version) return null;
  const bytes = Number(text.match(/^\s*"?(?:fileSizeBytes|size)"?:\s*(\d+)/m)?.[1]);
  return { version, ...(bytes ? { size: `${(bytes / 1024 / 1024).toFixed(1)} MB` } : {}) };
}

const isNewer = (a: string, b: string) =>
  a.replace(/^v/, "").localeCompare(b.replace(/^v/, ""), "en", { numeric: true }) > 0;

export function applyRelease(pkg: DownloadPackage, live?: LiveRelease): DownloadPackage {
  const version = live ? `v${live.version}` : pkg.version;
  const size = live?.size;
  return {
    ...pkg,
    version,
    telemetry: size ? { ...pkg.telemetry, primarySize: size } : pkg.telemetry,
    files: size ? pkg.files.map((f) => (f.isPrimary ? { ...f, size } : f)) : pkg.files,
    drawerDetails: {
      ...pkg.drawerDetails,
      // Notes are written before a release goes out: hide the ones nobody can download yet.
      changelog: pkg.drawerDetails.changelog.filter((entry) => !isNewer(entry.version, version)),
    },
  };
}

/** The version and size people really download; the values in the list are only the fallback. */
export function useLiveReleases(packages: DownloadPackage[]): DownloadPackage[] {
  const [result, setResult] = useState(() => packages.map((pkg) => applyRelease(pkg)));

  useEffect(() => {
    const controller = new AbortController();
    packages.forEach(async (pkg) => {
      if (!pkg.feedUrl) return;
      try {
        const res = await fetch(pkg.feedUrl, { cache: "no-store", signal: controller.signal });
        const live = res.ok ? parseRelease(await res.text()) : null;
        if (!live || controller.signal.aborted) return;
        setResult((prev) => prev.map((p) => (p.id === pkg.id ? applyRelease(pkg, live) : p)));
      } catch {
        // Offline or blocked: the fallback stays on screen.
      }
    });
    return () => controller.abort();
  }, [packages]);

  return result;
}
