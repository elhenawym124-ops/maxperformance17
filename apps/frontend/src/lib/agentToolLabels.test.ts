import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { getAgentToolLabel } from "./agentLabels";

test("every tool a role can use has an Arabic name", () => {
  const yaml = readFileSync(
    resolve(__dirname, "../../../ai-service/src/tools/role_tools.yaml"),
    "utf8",
  );
  const tools = new Set(Array.from(yaml.matchAll(/^\s*- ([a-z_0-9]+)\s*$/gm), (m) => m[1] ?? ""));
  expect(tools.size).toBeGreaterThan(100);
  expect([...tools].filter((tool) => !/[\u0600-\u06FF]/.test(getAgentToolLabel(tool)))).toEqual([]);
});
