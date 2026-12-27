import { describe, expect, it } from "vitest";
import {
  fitReplyColumnWidths,
  layoutAgentReply,
  paintReplyLayout,
  parseAgentReply,
  replyExportStem,
  replyInlineText,
  replyPdfPageRanges,
  wrapReplyText,
  type ReplyExportPalette,
} from "./replyExportCore";

const palette: ReplyExportPalette = {
  background: "white",
  ink: "black",
  muted: "gray",
  border: "silver",
  accent: "teal",
  soft: "whitesmoke",
  codeBg: "whitesmoke",
  onAccent: "white",
};

const measure = (text: string, font: string) => {
  const size = Number(/ (\d+)px/.exec(font)?.[1] ?? 20);
  return Array.from(text).length * size * 0.55;
};

describe("agent reply export content", () => {
  it("parses prose, lists, tables, code, A2UI cards and rules", () => {
    const blocks = parseAgentReply(
      [
        "# ملخص الطلبات",
        "عندك **طلبين** جديدين و[التفاصيل](https://maxp.online/orders) في `ORD-1`.",
        "",
        "- أولاً",
        "- ثانياً",
        "1. واحد",
        "2. اتنين",
        "| الاسم | القيمة |",
        "|---|---|",
        "| طلبات | 120 |",
        "```ts",
        "const total = 120;",
        "```",
        "```maxp-card",
        '{"title":"بطاقة الطلبات","badge":"مباشر","metrics":[{"label":"طلبات","value":"12"}]}',
        "```",
        "---",
      ].join("\n"),
    );
    expect(blocks.map((block) => block.kind)).toEqual([
      "heading",
      "paragraph",
      "list",
      "list",
      "table",
      "code",
      "card",
      "rule",
    ]);
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 1, text: "ملخص الطلبات" });
    expect(blocks[1]).toMatchObject({
      kind: "paragraph",
      text: "عندك طلبين جديدين والتفاصيل في ORD-1.",
    });
    expect(blocks[2]).toMatchObject({ kind: "list", ordered: false, items: ["أولاً", "ثانياً"] });
    expect(blocks[3]).toMatchObject({ kind: "list", ordered: true, start: 1, items: ["واحد", "اتنين"] });
    expect(blocks[4]).toMatchObject({
      kind: "table",
      head: ["الاسم", "القيمة"],
      rows: [["طلبات", "120"]],
    });
    expect(blocks[5]).toMatchObject({ kind: "code", text: "const total = 120;" });
    expect(blocks[6]).toMatchObject({ kind: "card", title: "بطاقة الطلبات", badge: "مباشر" });
    expect(blocks[7]).toEqual({ kind: "rule" });
  });

  it("flattens inline marks and keeps bidi-sensitive text intact", () => {
    expect(replyInlineText("شوف [الحملة](https://facebook.com/x) و`12` و**مهم**.")).toBe(
      "شوف الحملة و12 ومهم.",
    );
    expect(replyInlineText("رقم +20 10 93806676")).toBe("رقم +20 10 93806676");
  });
});

describe("agent reply export layout", () => {
  it("wraps at word boundaries and hard-breaks an overlong word", () => {
    const width = (text: string) => Array.from(text).length * 10;
    expect(wrapReplyText("واحد اثنان ثلاثة أربعة", 100, "font", width)).toEqual(["واحد اثنان", "ثلاثة", "أربعة"]);
    expect(wrapReplyText("abcdefghijkl", 50, "font", width)).toEqual(["abcde", "fghij", "kl"]);
  });

  it("fits table columns to the content width without going under the minimum", () => {
    expect(fitReplyColumnWidths([100, 200, 300], 600, 90)).toEqual([100, 200, 300]);
    const shrunk = fitReplyColumnWidths([600, 600, 600], 600, 90);
    expect(shrunk.reduce((total, width) => total + width, 0)).toBeCloseTo(600, 5);
    expect(Math.min(...shrunk)).toBeGreaterThanOrEqual(90);
  });

  it("draws the agent identity, RTL body, tables and footer inside the canvas", () => {
    const layout = layoutAgentReply(
      parseAgentReply(
        [
          "## ملخص الطلبات",
          "عندك طلبات جديدة محتاجة تأكيد قبل الشحن.",
          "",
          "| الطلب | القيمة |",
          "|---|---|",
          "| ORD-1 | 120 |",
          "",
          "- راجع الطلبات",
          "1. أكد الطلب",
        ].join("\n"),
      ),
      { agentName: "ليلى", at: "2026-12-27T10:00:00.000Z" },
      palette,
      measure,
    );
    const texts = layout.ops.filter((op) => op.type === "text");
    expect(texts.some((op) => op.type === "text" && op.text === "ليلى")).toBe(true);
    expect(texts.some((op) => op.type === "text" && op.text === "MaxP")).toBe(true);
    expect(texts.some((op) => op.type === "text" && op.text.includes("ردّ الوكيل"))).toBe(true);
    expect(texts.some((op) => op.type === "text" && op.text === "120")).toBe(true);
    expect(texts.some((op) => op.type === "text" && op.text.startsWith("تم التصدير من MaxP"))).toBe(true);
    const body = texts.find((op) => op.type === "text" && op.text.includes("عندك طلبات"));
    expect(body).toMatchObject({ align: "right", direction: "rtl" });
    for (const op of texts) {
      if (op.type !== "text") continue;
      expect(op.x).toBeGreaterThanOrEqual(0);
      expect(op.x).toBeLessThanOrEqual(layout.width);
    }
    const painted: string[] = [];
    const fakeContext = {
      save() {},
      restore() {},
      beginPath() {},
      roundRect() {},
      rect() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fillText(value: string) {
        painted.push(value);
      },
    } as unknown as CanvasRenderingContext2D;
    paintReplyLayout(fakeContext, layout);
    expect(painted).toContain("ليلى");
    expect(painted).toContain("ORD-1");
    expect(layout.height).toBeGreaterThan(layout.width * 0.5);
  });

  it("paginates long replies on gaps instead of cutting through a paragraph", () => {
    const long = Array.from(
      { length: 14 },
      (_, index) => `## قسم ${index + 1}\n${"سطر توضيحي طويل للاختبار ".repeat(18)}`,
    ).join("\n\n");
    const layout = layoutAgentReply(
      parseAgentReply(long),
      { agentName: "نور", at: "2026-12-27T10:00:00.000Z" },
      palette,
      measure,
    );
    const ranges = replyPdfPageRanges(layout);
    expect(ranges.length).toBeGreaterThan(1);
    expect(ranges[0].start).toBe(0);
    expect(ranges[ranges.length - 1].end).toBe(layout.height);
    expect(layout.bands[layout.bands.length - 1].bottom).toBe(layout.height);
    const pageHeight = (layout.width * (297 - 20)) / (210 - 20);
    ranges.forEach((range, index) => {
      expect(range.end).toBeGreaterThan(range.start);
      expect(range.end - range.start).toBeLessThanOrEqual(pageHeight + 1);
      expect(layout.bands.some((band) => band.top < range.end && band.bottom > range.start)).toBe(true);
      if (index > 0) expect(range.start).toBe(ranges[index - 1].end);
      if (index < ranges.length - 1) {
        const boundary = range.end;
        expect(
          layout.bands.some((band) => boundary > band.top && boundary < band.bottom),
        ).toBe(false);
      }
    });
  });

  it("builds a filesystem-safe export name from the agent name", () => {
    const stem = replyExportStem("نور/الدعم", new Date(2026, 11, 27, 13, 5));
    expect(stem).toBe("رد-نور-الدعم-20261227-1305");
    expect(stem).not.toMatch(/[\\/:*?"<>|]/);
  });
});
