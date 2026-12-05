import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  chunkEvalOrderGuard,
  scanChunkGraph,
} from "../../../scripts/check-chunk-eval-order.mjs";

const scriptPath = fileURLToPath(
  new URL("../../../scripts/check-chunk-eval-order.mjs", import.meta.url),
);

// Same shape as the 2026-12-05 outage: orders -> admin -> super-admin ->
// marketplace -> admin, with the category list declared in admin.
const ENTRY = "assets/index-1.js";
const ORDERS = "assets/route-orders-1.js";
const ADMIN = "assets/route-admin-1.js";
const SUPER = "assets/route-super-admin-1.js";
const MARKET = "assets/route-marketplace-1.js";
const INBOX = "assets/route-inbox-1.js";
const SHARED = "assets/app-shared-core-1.js";

const ORDERS_CODE =
  'import{B as f}from"./route-admin-1.js";const page=()=>f();export{page as default};';
const SUPER_CODE =
  'import{L as l}from"./route-marketplace-1.js";const su=()=>l.length;export{su as su};';
const ADMIN_CODE =
  'import{su as z}from"./route-super-admin-1.js";const CATEGORIES=[{id:"executive"}];function useAdmin(){return CATEGORIES.length}export{CATEGORIES as A,useAdmin as B};';
const MARKET_CODE =
  'import{A as $n,B as q}from"./route-admin-1.js";const bt=[{id:"all"},...$n],ht=bt.reduce((s,r)=>(s[r.id]=r.label,s),{});function page(){return q(),ht}export{page as L};';

type Chunk = { code: string; isEntry?: boolean; modules?: Record<string, { renderedExports?: string[] }> };

const incident = (
  marketplace: string = MARKET_CODE,
  overrides: Record<string, Chunk> = {},
): Record<string, Chunk> => ({
  [ENTRY]: { code: 'console.log("boot")', isEntry: true },
  [ORDERS]: { code: ORDERS_CODE },
  [ADMIN]: { code: ADMIN_CODE },
  [SUPER]: { code: SUPER_CODE },
  [MARKET]: { code: marketplace },
  ...overrides,
});

// A page opened directly on admin hits the cycle too; super-admin and
// marketplace reach admin through marketplace first and are fine.
const DIRECT_ROOTS = [ORDERS, ADMIN];

describe("scanChunkGraph", () => {
  it("flags a top-level read of a const owned by a chunk still on the evaluation stack", async () => {
    const result = await scanChunkGraph(incident());

    expect(result.hazards).toHaveLength(1);
    expect(result.hazards[0]).toMatchObject({
      file: MARKET,
      from: ADMIN,
      exported: "A",
      local: "$n",
      kind: "tdz",
      ownerFile: ADMIN,
      ownerLocal: "CATEGORIES",
      roots: DIRECT_ROOTS,
      chain: [ADMIN, SUPER, MARKET],
    });
  });

  it("counts every lazy root that reaches the cycle through the pending chunk", async () => {
    const result = await scanChunkGraph(
      incident(MARKET_CODE, {
        "assets/route-settings-1.js": {
          code: ORDERS_CODE.replace("page", "settings"),
        },
        "assets/route-unrelated-1.js": { code: "const isolated=1;export{isolated as default};" },
      }),
    );

    expect(result.rootCount).toBe(6);
    expect(result.hazards[0].roots).toEqual([...DIRECT_ROOTS, "assets/route-settings-1.js"]);
  });

  it("ignores reads that only run when a function is called", async () => {
    const result = await scanChunkGraph(
      incident(
        'import{A as $n}from"./route-admin-1.js";function page(){const chips=[{id:"all"},...$n];return chips}export{page as L};',
      ),
    );

    expect(result.hazards).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("follows immediately invoked functions, which run at module top level", async () => {
    const result = await scanChunkGraph(
      incident(
        'import{A as $n}from"./route-admin-1.js";const ids=(()=>$n.map((r)=>r.id))();export{ids as L};',
      ),
    );

    expect(result.hazards).toHaveLength(1);
    expect(result.hazards[0]).toMatchObject({ file: MARKET, local: "$n", kind: "tdz" });
  });

  it("is clean once the shared module lives in a chunk evaluated while the app boots", async () => {
    const result = await scanChunkGraph(
      incident('import{A as $n}from"./app-shared-core-1.js";const bt=[{id:"all"},...$n];export{bt as L};', {
        [ENTRY]: {
          code: 'import{A}from"./app-shared-core-1.js";console.log(A);',
          isEntry: true,
        },
        [SHARED]: { code: 'const CATEGORIES=[{id:"executive"}];export{CATEGORIES as A};' },
        [ADMIN]: {
          code: 'import{su as z}from"./route-super-admin-1.js";function useAdmin(){return 1}export{useAdmin as B};',
        },
      }),
    );

    expect(result.hazards).toEqual([]);
  });

  it("is clean when no chunk waits on another that is still on the stack", async () => {
    const result = await scanChunkGraph(
      incident(MARKET_CODE, {
        [ADMIN]: { code: ADMIN_CODE.replace('import{su as z}from"./route-super-admin-1.js";', "") },
      }),
    );

    expect(result.hazards).toEqual([]);
  });

  it("allows referencing a hoisted function and only warns when it is called", async () => {
    const adminCode = {
      [ADMIN]: {
        code: 'import{su as z}from"./route-super-admin-1.js";function getCategories(){return[{id:"executive"}]}export{getCategories as A};',
      },
    };
    const reference = await scanChunkGraph(
      incident('import{A as $n}from"./route-admin-1.js";const bt=$n;export{bt as L};', adminCode),
    );
    const call = await scanChunkGraph(
      incident('import{A as $n}from"./route-admin-1.js";const bt=$n();export{bt as L};', adminCode),
    );

    expect(reference.hazards).toEqual([]);
    expect(reference.warnings).toEqual([]);
    expect(call.hazards).toEqual([]);
    expect(call.warnings).toHaveLength(1);
    expect(call.warnings[0]).toMatchObject({ file: MARKET, from: ADMIN, kind: "function" });
  });

  it("follows re-exports to the chunk that declares the binding", async () => {
    const result = await scanChunkGraph(
      incident(MARKET_CODE, {
        [ADMIN]: {
          code: 'import{su as z}from"./route-super-admin-1.js";import{A as r}from"./route-inbox-1.js";export{r as A};',
        },
        [INBOX]: { code: 'const CATEGORIES=[{id:"executive"}];export{CATEGORIES as A};' },
      }),
    );

    expect(result.hazards).toHaveLength(1);
    expect(result.hazards[0]).toMatchObject({
      from: ADMIN,
      ownerFile: INBOX,
      ownerLocal: "CATEGORIES",
      kind: "tdz",
    });
  });

  it("flags a top-level read of a var that is still undefined", async () => {
    const result = await scanChunkGraph(
      incident('import{A as $n}from"./route-admin-1.js";const bt=$n||[];export{bt as L};', {
        [ADMIN]: {
          code: 'import{su as z}from"./route-super-admin-1.js";var CATEGORIES=[];export{CATEGORIES as A};',
        },
      }),
    );

    expect(result.hazards).toHaveLength(1);
    expect(result.hazards[0]).toMatchObject({ kind: "var" });
  });

  it("ignores import-looking text inside strings", async () => {
    const result = await scanChunkGraph(
      incident(
        'import{A as $n}from"./route-admin-1.js";const docs="import{zz as $q}from\'./route-admin-1.js\'",$q=1,bt=[{id:"all"},...$n];export{bt as L};',
      ),
    );

    expect(result.hazards.map((hazard) => hazard.local)).toEqual(["$n"]);
  });
});

// `imports` lists what Rollup exposes as chunk.imports / OutputChunk.imports:
// the chunks a file imports, in statement order.
const importsOf = (code: string) =>
  typeof code === "string"
    ? [...code.matchAll(/from"\.\/([^"]+)"/g)].map((match) => `assets/${match[1]}`)
    : [];

const runPlugin = async (
  chunks: Record<string, Chunk>,
  preMinifierCode: Record<string, string> = {},
) => {
  const plugin = chunkEvalOrderGuard();
  const logs = { error: "", warnings: [] as string[], info: "" };
  const context = {
    error: (message: string) => {
      logs.error = message;
    },
    warn: (message: string) => {
      logs.warnings.push(message);
    },
    info: (message: string) => {
      logs.info = message;
    },
  };
  const bundle = Object.fromEntries(
    Object.entries(chunks).map(([file, chunk]) => {
      const modules = chunk.modules || { [`mod:${file}`]: {} };
      return [
        file,
        {
          type: "chunk",
          code: chunk.code,
          isEntry: chunk.isEntry,
          modules,
          imports: importsOf(chunk.code),
        },
      ];
    }),
  );
  for (const [file, code] of Object.entries(preMinifierCode)) {
    plugin.renderChunk(code, {
      fileName: file,
      moduleIds: Object.keys(bundle[file].modules),
      imports: bundle[file].imports,
    });
  }
  const generateBundle = plugin.generateBundle as unknown as (...args: unknown[]) => Promise<void>;
  await generateBundle.call(context, {}, bundle);
  return logs;
};

describe("chunkEvalOrderGuard plugin", () => {
  it("is a build-only plugin", () => {
    expect(chunkEvalOrderGuard()).toMatchObject({
      name: "maxp:chunk-eval-order-guard",
      apply: "build",
    });
  });

  it("fails the build naming the chunk, the readable alias, the affected routes and the order", async () => {
    const logs = await runPlugin(incident(), {
      // What renderChunk sees: the same import, with the names the source used.
      [MARKET]: "import { A as CATEGORY_SOURCE, B as useAdmin } from './route-admin-1.js';",
    });

    expect(logs.error).toContain("Cannot access 'x' before initialization");
    expect(logs.error).toContain(`${MARKET}: module top level reads CATEGORY_SOURCE`);
    expect(logs.error).toContain(`while ${ADMIN} has not been evaluated`);
    expect(logs.error).toContain("Affected: 2 lazy chunk(s), e.g. assets/route-orders-1.js, assets/route-admin-1.js.");
    expect(logs.error).toContain(
      `Evaluation order on the first one: ${ORDERS} > ${ADMIN} > ${SUPER} > ${MARKET}`,
    );
    expect(logs.error).toContain("manualChunks (e.g. 'app-shared-core')");
  });

  it("names the source module that declares the binding", async () => {
    const modules = {
      "/repo/apps/frontend/src/lib/agentCategories.ts": { renderedExports: ["AGENT_CATEGORIES"] },
      "/repo/apps/frontend/src/pages/admin/other.tsx": { renderedExports: ["OtherThing"] },
    };
    const logs = await runPlugin(incident(MARKET_CODE, { [ADMIN]: { code: ADMIN_CODE, modules } }), {
      [ADMIN]: "const AGENT_CATEGORIES = [{ id: 'executive' }];\nexport { AGENT_CATEGORIES as A };",
    });

    expect(logs.error).toContain("AGENT_CATEGORIES declared in src/lib/agentCategories.ts");
  });

  it("passes a clean bundle and says so", async () => {
    const logs = await runPlugin(
      incident('import{A as $n}from"./app-shared-core-1.js";const bt=[{id:"all"},...$n];export{bt as L};', {
        [ENTRY]: { code: 'import{A}from"./app-shared-core-1.js";', isEntry: true },
        [SHARED]: { code: 'const CATEGORIES=[{id:"executive"}];export{CATEGORIES as A};' },
      }),
    );

    expect(logs.error).toBe("");
    expect(logs.info).toContain("no unsafe top-level read");
  });

  it("warns instead of failing when the guard itself cannot analyze the bundle", async () => {
    const logs = await runPlugin({
      [ENTRY]: { code: null as unknown as string, isEntry: true },
    });

    expect(logs.error).toBe("");
    expect(logs.info).toBe("");
    expect(logs.warnings.join("\n")).toContain("could not analyze the bundle");
  });
});

describe("check-chunk-eval-order.mjs CLI", () => {
  const brokenDist = {
    "assets/index-1.js": 'console.log("boot");import("./route-orders-1.js");',
    [ORDERS]: ORDERS_CODE,
    [ADMIN]: ADMIN_CODE,
    [SUPER]: SUPER_CODE,
    [MARKET]: MARKET_CODE,
    // Left behind by an older build: not part of this one.
    "assets/route-orphan-1.js": 'import{A as $n}from"./route-admin-1.js";const x=$n;',
  };
  const cleanDist = {
    "assets/index-1.js": 'console.log("boot");import("./route-orders-1.js");',
    [ORDERS]: ORDERS_CODE,
    [ADMIN]: 'const CATEGORIES=[{id:"executive"}];function useAdmin(){return CATEGORIES.length}export{useAdmin as B};',
  };
  const writeDist = (chunks: Record<string, string>) => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-eval-order-"));
    fs.writeFileSync(
      path.join(distDir, "index.html"),
      '<script type="module" crossorigin src="/assets/index-1.js"></script>',
    );
    fs.mkdirSync(path.join(distDir, "assets"));
    for (const [file, code] of Object.entries(chunks)) {
      fs.writeFileSync(path.join(distDir, file), code);
    }
    return distDir;
  };
  const audit = (chunks: Record<string, string>) =>
    spawnSync(process.execPath, [scriptPath, writeDist(chunks)], { encoding: "utf8" });

  it("audits a built dist and exits 1 naming the unsafe chunk", () => {
    const run = audit(brokenDist);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("1 unsafe top-level read(s)");
    expect(run.stderr).toContain(`${MARKET}: module top level reads $n`);
    expect(run.stderr).toContain(`while ${ADMIN} has not been evaluated`);
    expect(run.stderr).not.toContain("route-orphan-1.js");
  });

  it("exits 0 on a clean dist", () => {
    const run = audit(cleanDist);

    expect(run.stderr).toBe("");
    expect(run.stdout).toContain("no unsafe top-level read");
    expect(run.status).toBe(0);
  });

  it("exits 2 when the dist has no module entry", () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-eval-order-"));
    fs.writeFileSync(path.join(distDir, "index.html"), "<html></html>");
    const run = spawnSync(process.execPath, [scriptPath, distDir], { encoding: "utf8" });

    expect(run.status).toBe(2);
    expect(run.stderr).toContain("no module entry script");
  });
});
