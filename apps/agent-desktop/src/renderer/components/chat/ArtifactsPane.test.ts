import { describe, expect, it } from "vitest";
import { extractArtifacts } from "./ArtifactsPane";

describe("extractArtifacts", () => {
  it("extracts markdown tables, a2ui cards, and image attachments in reverse chronological order", () => {
    const items = extractArtifacts([
      {
        id: "m1",
        role: "user",
        text: "فحص",
        attachments: [{ id: "att1", type: "image", mimeType: "image/jpeg", name: "shot.jpg", dataUrl: "data:image/jpeg;base64,AAA" }],
      },
      {
        id: "m2",
        role: "agent",
        text: [
          "| المنتج | السعر |",
          "| --- | --- |",
          "| حذاء | 500 |",
          "",
          "```maxp-card",
          '{"title":"حملة الصيف","subtitle":"ROAS 4.2x"}',
          "```",
        ].join("\n"),
      },
    ]);
    expect(items.map((i) => i.kind)).toEqual(["card", "table", "image"]);
    expect(items[0].title).toBe("حملة الصيف");
    expect(items[1].csv).toContain("المنتج,السعر");
    expect(items[2].imageUrl).toContain("data:image/jpeg");
  });
});
