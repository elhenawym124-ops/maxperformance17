// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { resolveFirstHiddenTime } from "../webVitals";

describe("when a page first went to the background", () => {
  it("is never, for a page that has stayed visible", () => {
    expect(resolveFirstHiddenTime([{ name: "visible", startTime: 0 }], "visible")).toBe(Infinity);
  });

  it("is the start, for a page an in-app browser loaded before it was opened", () => {
    expect(
      resolveFirstHiddenTime(
        [
          { name: "hidden", startTime: 0 },
          { name: "visible", startTime: 9000 },
        ],
        "visible",
      ),
    ).toBe(0);
  });

  it("is the moment the visitor switched away", () => {
    expect(
      resolveFirstHiddenTime(
        [
          { name: "visible", startTime: 0 },
          { name: "hidden", startTime: 2500 },
        ],
        "hidden",
      ),
    ).toBe(2500);
  });

  it("falls back to the current state where the browser keeps no history", () => {
    expect(resolveFirstHiddenTime([], "hidden")).toBe(0);
    expect(resolveFirstHiddenTime([], "visible")).toBe(Infinity);
  });
});
