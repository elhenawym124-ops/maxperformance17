#!/usr/bin/env node
/**
 * Stamps dist/index.html with <meta name="maxp-fe-tree" content="<40-hex>">
 * matching `git rev-parse HEAD:apps/frontend/src`.
 *
 * Used by scripts/ci/frontend-build-decision.mjs to verify whether production
 * actually serves the current HEAD frontend tree, avoiding stale frontend
 * deploys after cancelled/failed CI runs (DEPLOY-STALE-FRONTEND-1).
 *
 * Never fails the build: missing dist/index.html or git errors warn and exit 0
 * (a missing stamp safely triggers a frontend build on the next deploy).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(FRONTEND_DIR, "..", "..");
const DEFAULT_DIST = path.join(FRONTEND_DIR, "dist");
const META_NAME = "maxp-fe-tree";
const HEX40_RE = /^[0-9a-f]{40}$/i;
const EXISTING_META_RE = /<meta\b[^>]*\bname=["']maxp-fe-tree["'][^>]*>/gi;

export function resolveFrontendTreeSha(cwd = REPO_ROOT) {
  try {
    const out = execFileSync("git", ["rev-parse", "HEAD:apps/frontend/src"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return HEX40_RE.test(out) ? out.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function injectFeTreeStamp(html, treeSha) {
  if (typeof html !== "string" || typeof treeSha !== "string") {
    return null;
  }
  const normalized = treeSha.trim().toLowerCase();
  if (!HEX40_RE.test(normalized)) {
    return null;
  }

  const tag = `<meta name="${META_NAME}" content="${normalized}">`;

  if (EXISTING_META_RE.test(html)) {
    EXISTING_META_RE.lastIndex = 0;
    let replaced = false;
    return html.replace(EXISTING_META_RE, () => {
      if (replaced) return "";
      replaced = true;
      return tag;
    });
  }

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${tag}\n</head>`);
  }

  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (match) => `${match}\n  ${tag}`);
  }

  return null;
}

export function stampFeTree({ distDir = DEFAULT_DIST, treeSha } = {}) {
  const indexPath = path.join(path.resolve(distDir), "index.html");
  if (!fs.existsSync(indexPath)) {
    console.warn(`[stamp-fe-tree] warning: ${indexPath} not found; skipping stamp`);
    return { stamped: false, reason: "missing-index" };
  }

  const sha =
    treeSha !== undefined
      ? HEX40_RE.test(String(treeSha).trim())
        ? String(treeSha).trim().toLowerCase()
        : null
      : resolveFrontendTreeSha();

  if (!sha) {
    console.warn("[stamp-fe-tree] warning: could not resolve 40-hex frontend tree SHA; skipping stamp");
    return { stamped: false, reason: "missing-sha" };
  }

  const html = fs.readFileSync(indexPath, "utf8");
  const updated = injectFeTreeStamp(html, sha);
  if (updated === null) {
    console.warn(`[stamp-fe-tree] warning: no <head> tag found in ${indexPath}; skipping stamp`);
    return { stamped: false, reason: "missing-head" };
  }

  fs.writeFileSync(indexPath, updated, "utf8");
  console.log(`[stamp-fe-tree] stamped ${indexPath} with ${META_NAME}=${sha}`);
  return { stamped: true, sha, indexPath };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dist" && i + 1 < argv.length) {
      opts.distDir = argv[++i];
    } else if (arg.startsWith("--dist=")) {
      opts.distDir = arg.slice("--dist=".length);
    } else if (arg === "--tree" && i + 1 < argv.length) {
      opts.treeSha = argv[++i];
    } else if (arg.startsWith("--tree=")) {
      opts.treeSha = arg.slice("--tree=".length);
    }
  }
  return opts;
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  try {
    stampFeTree(parseArgs(process.argv.slice(2)));
  } catch (err) {
    console.warn(`[stamp-fe-tree] warning: unexpected error (${err?.message || err}); skipping stamp`);
  }
  process.exit(0);
}
