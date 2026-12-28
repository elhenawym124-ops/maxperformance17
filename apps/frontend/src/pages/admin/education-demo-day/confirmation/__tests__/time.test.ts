import {
  buildCallbackChoices,
  cairoDateKey,
  cairoLocalToUtc,
  formatCairoNumeric,
  utcToCairoLocalInput,
} from "../time";

describe("Cairo time conversion", () => {
  it("converts Cairo wall time to UTC in winter and summer", () => {
    expect(cairoLocalToUtc("2026-01-15T18:00")?.toISOString()).toBe("2026-01-15T16:00:00.000Z");
    expect(cairoLocalToUtc("2026-07-15T18:00")?.toISOString()).toBe("2026-07-15T15:00:00.000Z");
  });

  it("round-trips a UTC instant to a Cairo datetime-local value", () => {
    expect(utcToCairoLocalInput(new Date("2026-01-15T16:00:00.000Z"))).toBe("2026-01-15T18:00");
    expect(utcToCairoLocalInput(new Date("2026-07-15T15:00:00.000Z"))).toBe("2026-07-15T18:00");
    expect(cairoDateKey(new Date("2026-01-15T22:30:00.000Z"))).toBe("2026-01-16");
  });

  it("rejects malformed wall times", () => {
    expect(cairoLocalToUtc("")).toBeNull();
    expect(cairoLocalToUtc("2026-02-31T10:00")).toBeNull();
    expect(cairoLocalToUtc("not-a-date")).toBeNull();
  });

  it("offers only future quick callback choices", () => {
    const beforeSix = new Date("2026-01-15T12:00:00.000Z"); // 14:00 Cairo
    const afternoon = buildCallbackChoices(beforeSix, false);
    expect(afternoon.map((choice) => choice.key)).toEqual(["hour", "today18", "tomorrow12"]);
    expect(afternoon[1]?.label).toBe("النهارده 6 مساءً");
    expect(afternoon[1]?.date.toISOString()).toBe("2026-01-15T16:00:00.000Z");

    const afterSix = new Date("2026-01-15T16:30:00.000Z"); // 18:30 Cairo
    const evening = buildCallbackChoices(afterSix, false);
    expect(evening.map((choice) => choice.key)).toEqual(["hour", "tomorrow12"]);
    expect(evening.every((choice) => choice.date.getTime() > afterSix.getTime())).toBe(true);
  });

  it("formats a numeric Cairo timestamp", () => {
    expect(formatCairoNumeric("2026-01-15T16:05:00.000Z")).toBe("2026-01-15 18:05");
  });
});
