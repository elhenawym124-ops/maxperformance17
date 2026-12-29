// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

// src/styles/storefront.css lists the folders and files Tailwind scans for the
// public store. It is trimmed to what a store can load, so a file the store
// starts importing from outside that list would render without its styles.
// This follows every import (static and dynamic) from the store's two entry
// points and fails for any such file.

const STORE_ENTRY_POINTS = [
  "src/storefront/StorefrontBootstrap.tsx",
  "src/storefront/StorefrontShell.tsx",
];

const CLASS_NAME_HINT =
  /className|["'`][^"'`\n]*\b(?:bg|text|border|rounded|flex|grid|px|py|gap)-[\w[]/;

const globToRegExp = (glob: string): RegExp =>
  new RegExp(
    `^${glob
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "\u0000")
      .replace(/\*/g, "[^/]*")
      .replace(/\u0000/g, ".*")}$`,
  );

const matches = (file: string, pattern: string): boolean =>
  pattern.includes("*")
    ? globToRegExp(pattern).test(file)
    : file === pattern || file.startsWith(`${pattern}/`);

describe("storefront.css sources", () => {
  it("scan every file with class names that the store can load", async () => {
    const result = await build({
      entryPoints: STORE_ENTRY_POINTS,
      absWorkingDir: process.cwd(),
      bundle: true,
      splitting: true,
      format: "esm",
      outdir: "unused",
      write: false,
      metafile: true,
      jsx: "automatic",
      logLevel: "silent",
      loader: {
        ".png": "empty",
        ".jpg": "empty",
        ".webp": "empty",
        ".svg": "empty",
        ".css": "empty",
        ".woff2": "empty",
        ".mp3": "empty",
      },
      plugins: [
        {
          name: "vite-only-imports",
          setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /\?(url|raw)$/ }, (args) => ({
              path: args.path,
              external: true,
            }));
            pluginBuild.onResolve({ filter: /^@\// }, (args) =>
              pluginBuild.resolve(`./src/${args.path.slice(2)}`, {
                resolveDir: process.cwd(),
                kind: args.kind,
              }),
            );
          },
        },
      ],
    });

    const css = fs.readFileSync("src/styles/storefront.css", "utf8");
    const sources = Array.from(css.matchAll(/^@source (not )?"([^"]+)";/gm)).map((match) => ({
      excluded: Boolean(match[1]),
      pattern: path.posix.normalize(`src/styles/${match[2]}`),
    }));
    expect(sources.length).toBeGreaterThan(10);

    const uncovered = Object.keys(result.metafile.inputs)
      .filter((file) => file.startsWith("src/") && /\.[jt]sx?$/.test(file))
      .filter((file) => CLASS_NAME_HINT.test(fs.readFileSync(file, "utf8")))
      .filter(
        (file) =>
          !sources.some((source) => !source.excluded && matches(file, source.pattern)) ||
          sources.some((source) => source.excluded && matches(file, source.pattern)),
      );

    expect(uncovered).toEqual([]);
  }, 120_000);
});
