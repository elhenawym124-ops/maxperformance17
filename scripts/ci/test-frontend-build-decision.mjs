#!/usr/bin/env node
/**
 * Behavioral verification for DEPLOY-STALE-FRONTEND-1:
 *  - 4 decision scenarios on decideFrontendBuild()
 *  - HTML stamp injection & idempotent re-run on a temporary dist/index.html fixture
 *
 * Pure Node (node:assert/strict), zero external dependencies.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { decideFrontendBuild, extractLiveStamp } from "./frontend-build-decision.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const STAMP_SCRIPT = path.join(REPO_ROOT, "apps", "frontend", "scripts", "stamp-fe-tree.mjs");

const TREE_A = "a".repeat(40);
const TREE_B = "b".repeat(40);

// Scenario 1: diff includes frontend changes -> build (fast-path)
{
  const res = decideFrontendBuild({
    diffFeNeeded: true,
    expectedTree: TREE_A,
    liveStamp: TREE_A,
    fetchError: null,
  });
  assert.equal(res.feNeeded, true, "Scenario 1 must build when diffFeNeeded=true");
  assert.equal(typeof res.reason, "string");
  assert.ok(res.reason.length > 0);
  console.log(`PASS [1/4] frontend diff -> build (${res.reason})`);
}

// Scenario 2: backend-only and live stamp matches expected -> skip
{
  const res = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: TREE_A,
    liveStamp: TREE_A,
    fetchError: null,
  });
  assert.equal(res.feNeeded, false, "Scenario 2 must skip when stamps match");
  assert.equal(typeof res.reason, "string");
  assert.ok(res.reason.length > 0);
  console.log(`PASS [2/4] backend-only + matching stamp -> skip (${res.reason})`);
}

// Scenario 3: backend-only and live stamp differs (cancelled prior frontend deploy) -> build
{
  const res = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: TREE_B,
    liveStamp: TREE_A,
    fetchError: null,
  });
  assert.equal(res.feNeeded, true, "Scenario 3 must build on stamp mismatch");
  assert.equal(typeof res.reason, "string");
  assert.ok(res.reason.length > 0);
  console.log(`PASS [3/4] backend-only + mismatched stamp (stale deploy fix) -> build (${res.reason})`);
}

// Scenario 4: missing/invalid stamp or fetch failure -> build (safe fallback)
{
  const missingStamp = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: TREE_A,
    liveStamp: null,
    fetchError: null,
  });
  assert.equal(missingStamp.feNeeded, true, "Scenario 4a must build when liveStamp is missing");

  const invalidStamp = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: TREE_A,
    liveStamp: "not-a-sha",
    fetchError: null,
  });
  assert.equal(invalidStamp.feNeeded, true, "Scenario 4b must build when liveStamp is invalid");

  const fetchFailed = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: TREE_A,
    liveStamp: TREE_A,
    fetchError: "timeout after 12000ms",
  });
  assert.equal(fetchFailed.feNeeded, true, "Scenario 4c must build when fetch fails");

  const missingExpected = decideFrontendBuild({
    diffFeNeeded: false,
    expectedTree: "",
    liveStamp: TREE_A,
    fetchError: null,
  });
  assert.equal(missingExpected.feNeeded, true, "Scenario 4d must build when expectedTree is invalid");

  console.log(`PASS [4/4] missing/invalid stamp or fetch error -> build (${fetchFailed.reason})`);
}

// Fixture test: stamp-fe-tree.mjs injects meta once and replaces (never duplicates) on re-run
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-fe-stamp-fixture-"));
  const indexHtml = path.join(tmpDir, "index.html");
  try {
    fs.writeFileSync(
      indexHtml,
      '<!DOCTYPE html>\n<html lang="ar">\n<head>\n  <meta charset="UTF-8" />\n  <title>MaxP</title>\n</head>\n<body><div id="root"></div></body>\n</html>\n',
      "utf8",
    );

    execFileSync(process.execPath, [STAMP_SCRIPT, "--dist", tmpDir, "--tree", TREE_A], {
      encoding: "utf8",
      stdio: "pipe",
    });

    const firstHtml = fs.readFileSync(indexHtml, "utf8");
    const firstMatches = firstHtml.match(/name="maxp-fe-tree" content="[0-9a-f]{40}"/g) || [];
    assert.equal(firstMatches.length, 1, "First run must inject maxp-fe-tree meta exactly once");
    assert.equal(extractLiveStamp(firstHtml), TREE_A, "Extracted stamp must match injected TREE_A");

    // Re-run with same tree SHA -> still exactly once, same value
    execFileSync(process.execPath, [STAMP_SCRIPT, "--dist", tmpDir, "--tree", TREE_A], {
      encoding: "utf8",
      stdio: "pipe",
    });

    const secondHtml = fs.readFileSync(indexHtml, "utf8");
    const secondMatches = secondHtml.match(/name="maxp-fe-tree" content="[0-9a-f]{40}"/g) || [];
    assert.equal(secondMatches.length, 1, "Re-run must replace (not duplicate) maxp-fe-tree meta");
    assert.equal(extractLiveStamp(secondHtml), TREE_A, "Re-run must preserve TREE_A");

    // Re-run with updated tree SHA -> still once, new value
    execFileSync(process.execPath, [STAMP_SCRIPT, "--dist", tmpDir, "--tree", TREE_B], {
      encoding: "utf8",
      stdio: "pipe",
    });

    const thirdHtml = fs.readFileSync(indexHtml, "utf8");
    const thirdMatches = thirdHtml.match(/name="maxp-fe-tree" content="[0-9a-f]{40}"/g) || [];
    assert.equal(thirdMatches.length, 1, "Update run must keep exactly one maxp-fe-tree meta");
    assert.equal(extractLiveStamp(thirdHtml), TREE_B, "Update run must reflect TREE_B");

    // Missing dist/index.html -> exits 0 safely without crashing build
    const emptyDir = path.join(tmpDir, "nonexistent-dist");
    execFileSync(process.execPath, [STAMP_SCRIPT, "--dist", emptyDir, "--tree", TREE_A], {
      encoding: "utf8",
      stdio: "pipe",
    });

    console.log("PASS [fixture] stamp-fe-tree.mjs injects once, replaces cleanly on re-run, exits 0 on missing dist");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
