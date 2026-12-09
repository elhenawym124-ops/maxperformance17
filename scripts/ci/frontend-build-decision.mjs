#!/usr/bin/env node
/**
 * Decides whether the CI deploy pipeline needs to build the frontend.
 *
 * Uses `DIFF_FE` (from event.before) only as a fast-path to trigger a build;
 * when `DIFF_FE` is false, compares `git rev-parse <HEAD>:apps/frontend/src`
 * against the live `<meta name="maxp-fe-tree" content="<40-hex>">` tag on
 * https://maxp.online/ (or MAXP_FE_LIVE_URL).
 *
 * Fail-safe: any error, missing stamp, invalid SHA, or mismatch => fe-needed=true,
 * and CLI always exits 0 so it never blocks a deploy (DEPLOY-STALE-FRONTEND-1).
 */

import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HEX40_RE = /^[0-9a-f]{40}$/i;
const DEFAULT_LIVE_URL = "https://maxp.online/";
const FETCH_TIMEOUT_MS = 12000;
const MAX_REDIRECTS = 5;
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function normalizeHex40(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return HEX40_RE.test(trimmed) ? trimmed : null;
}

/**
 * Pure decision function for frontend build necessity.
 * @param {{ diffFeNeeded?: boolean, expectedTree?: string | null, liveStamp?: string | null, fetchError?: unknown }} input
 * @returns {{ feNeeded: boolean, reason: string }}
 */
export function decideFrontendBuild({
  diffFeNeeded = false,
  expectedTree = null,
  liveStamp = null,
  fetchError = null,
} = {}) {
  if (diffFeNeeded === true) {
    return {
      feNeeded: true,
      reason: "diff-check detected frontend changes (fast-path)",
    };
  }

  if (fetchError) {
    const msg = fetchError instanceof Error ? fetchError.message : String(fetchError);
    return {
      feNeeded: true,
      reason: `live stamp fetch failed: ${msg}`,
    };
  }

  const live = normalizeHex40(liveStamp);
  if (!live) {
    return {
      feNeeded: true,
      reason: "live maxp-fe-tree stamp missing or invalid",
    };
  }

  const expected = normalizeHex40(expectedTree);
  if (!expected) {
    return {
      feNeeded: true,
      reason: "expected apps/frontend/src tree SHA missing or invalid",
    };
  }

  if (live === expected) {
    return {
      feNeeded: false,
      reason: `published frontend tree stamp matches HEAD (${expected})`,
    };
  }

  return {
    feNeeded: true,
    reason: `published frontend tree stamp mismatch (live=${live} expected=${expected})`,
  };
}

export function extractLiveStamp(html) {
  if (typeof html !== "string" || html.length === 0) return null;
  const metaTags = html.match(/<meta\b[^>]*\bname=["']maxp-fe-tree["'][^>]*>/gi);
  if (!metaTags) return null;
  for (const tag of metaTags) {
    const match = tag.match(/\bcontent=["']([0-9a-f]{40})["']/i);
    if (match) return match[1].toLowerCase();
  }
  return null;
}

function getExpectedTreeSha(ref = "HEAD") {
  const candidates = [];
  if (ref && ref !== "HEAD") candidates.push(ref);
  candidates.push("HEAD");

  for (const candidate of candidates) {
    try {
      const out = execFileSync("git", ["rev-parse", `${candidate}:apps/frontend/src`], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
      const sha = normalizeHex40(out);
      if (sha) return sha;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function fetchHtmlWithNodeHttp(urlString, timeoutMs, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch (err) {
      reject(err);
      return;
    }

    const client = parsed.protocol === "http:" ? http : https;
    const req = client.get(
      parsed,
      {
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          fetchHtmlWithNodeHttp(nextUrl, timeoutMs, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        res.on("error", reject);
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`timeout after ${timeoutMs}ms`));
    });
    req.on("error", reject);
  });
}

async function fetchLiveHtml(urlString, timeoutMs = FETCH_TIMEOUT_MS) {
  if (typeof globalThis.fetch === "function") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await globalThis.fetch(urlString, {
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.text();
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error(`timeout after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  return fetchHtmlWithNodeHttp(urlString, timeoutMs);
}

function writeOutputs({ feNeeded, reason }) {
  const safeReason = String(reason || "").replace(/[\r\n]+/g, " ").trim();
  const payload = `fe-needed=${feNeeded ? "true" : "false"}\nreason=${safeReason}\n`;
  process.stdout.write(payload);

  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath) {
    try {
      fs.appendFileSync(outputPath, payload, "utf8");
    } catch (err) {
      process.stderr.write(
        `[fe-decision] warning: failed writing GITHUB_OUTPUT: ${err?.message || err}\n`,
      );
    }
  }
}

async function main() {
  try {
    const diffFeNeeded = String(process.env.DIFF_FE || "").trim().toLowerCase() === "true";
    if (diffFeNeeded) {
      writeOutputs(decideFrontendBuild({ diffFeNeeded: true }));
      return;
    }

    const expectedTree = getExpectedTreeSha(process.env.GITHUB_SHA || "HEAD");
    const liveUrl = String(process.env.MAXP_FE_LIVE_URL || "").trim() || DEFAULT_LIVE_URL;

    let liveStamp = null;
    let fetchError = null;
    try {
      const html = await fetchLiveHtml(liveUrl, FETCH_TIMEOUT_MS);
      liveStamp = extractLiveStamp(html);
    } catch (err) {
      fetchError = err?.message || String(err);
    }

    const decision = decideFrontendBuild({
      diffFeNeeded: false,
      expectedTree,
      liveStamp,
      fetchError,
    });
    writeOutputs(decision);
  } catch (err) {
    writeOutputs({
      feNeeded: true,
      reason: `unexpected error: ${err?.message || String(err)}`,
    });
  }
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().finally(() => {
    process.exit(0);
  });
}
