/**
 * Tool-call chips shown under an agent reply.
 *
 * The ai-service emits tool calls as `{ tool, status, success }` while other
 * routes emit `{ name, ... }` or an OpenAI-style `{ function: { name } }`.
 * Reading only `name` collapsed every chip into the generic fallback label
 * ("أداة ذكية" repeated N times) — so normalize here and collapse runs of the
 * same tool into a single chip with a count.
 */

export interface ToolChip {
  name: string;
  count: number;
}

export const TOOL_CHIP_FALLBACK = "أداة";

export function normalizeToolName(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (!raw || typeof raw !== "object") return "";
  const r = raw as Record<string, any>;
  const candidate =
    r.name ||
    r.tool ||
    r.tool_name ||
    r.toolName ||
    (r.function && typeof r.function === "object" ? r.function.name : undefined) ||
    r.fn;
  return typeof candidate === "string" ? candidate.trim() : "";
}

export function groupToolCalls(toolCalls: unknown[] | null | undefined): ToolChip[] {
  const chips: ToolChip[] = [];
  for (const raw of toolCalls || []) {
    const label = normalizeToolName(raw) || TOOL_CHIP_FALLBACK;
    const last = chips[chips.length - 1];
    if (last && last.name === label) {
      last.count += 1;
    } else {
      chips.push({ name: label, count: 1 });
    }
  }
  return chips;
}
