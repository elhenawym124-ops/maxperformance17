import { groupToolCalls, normalizeToolName } from "../toolChips";

describe("tool chip normalization", () => {
  it("reads the ai-service `tool` key, not just `name`", () => {
    expect(normalizeToolName({ tool: "product_search", status: "ok" })).toBe("product_search");
  });

  it("understands name / tool_name / function.name / raw string", () => {
    expect(normalizeToolName({ name: "order_lookup" })).toBe("order_lookup");
    expect(normalizeToolName({ tool_name: "shipment_track" })).toBe("shipment_track");
    expect(normalizeToolName({ function: { name: "knowledge_search" } })).toBe("knowledge_search");
    expect(normalizeToolName("whatsapp_send")).toBe("whatsapp_send");
  });

  it("collapses a run of the same tool into one chip with a count", () => {
    const chips = groupToolCalls([
      { tool: "product_search" },
      { tool: "product_search" },
      { tool: "product_search" },
      { tool: "order_lookup" },
    ]);
    expect(chips).toEqual([
      { name: "product_search", count: 3 },
      { name: "order_lookup", count: 1 },
    ]);
  });

  it("falls back to a neutral label instead of repeating a fake 'smart tool'", () => {
    const chips = groupToolCalls([{}, null, { foo: "bar" }]);
    expect(chips).toEqual([{ name: "أداة", count: 3 }]);
  });

  it("returns nothing for missing tool calls", () => {
    expect(groupToolCalls(undefined)).toEqual([]);
    expect(groupToolCalls(null)).toEqual([]);
  });
});
