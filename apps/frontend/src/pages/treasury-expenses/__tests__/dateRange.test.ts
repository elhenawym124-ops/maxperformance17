import { presetRange } from "../dateRange";

describe("treasury filter presets use Cairo days", () => {
  // 30 December 00:15 in Cairo, still 29 December in UTC
  const afterMidnight = new Date("2026-12-29T22:15:00.000Z");

  it("counts the new day just after midnight", () => {
    expect(presetRange("today", 0, afterMidnight)).toEqual({ startDate: "2026-12-30", endDate: "2026-12-30" });
    expect(presetRange("this_month", 0, afterMidnight)).toEqual({ startDate: "2026-12-01", endDate: "2026-12-30" });
  });

  it("starts the week on Sunday or Monday", () => {
    expect(presetRange("this_week", 0, afterMidnight).startDate).toBe("2026-12-27");
    expect(presetRange("this_week", 1, afterMidnight).startDate).toBe("2026-12-28");
    const sunday = new Date("2026-12-27T10:00:00.000Z");
    expect(presetRange("this_week", 0, sunday).startDate).toBe("2026-12-27");
    expect(presetRange("this_week", 1, sunday).startDate).toBe("2026-12-21");
  });

  it("opens the new month and year on their first Cairo minutes", () => {
    expect(presetRange("this_month", 0, new Date("2026-12-31T22:05:00.000Z"))).toEqual({
      startDate: "2027-01-01",
      endDate: "2027-01-01",
    });
    // Summer time: UTC+3
    expect(presetRange("this_month", 0, new Date("2026-06-30T21:05:00.000Z")).startDate).toBe("2026-07-01");
  });
});
