// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  ageGroups,
  groupForAge,
  plainLevelName,
  registrationSearch,
  settingRows,
  type AcademyLevel,
} from "../academy-sketch/academyData";

const level = (n: number, ageFrom: number | null, ageTo: number | null, price = 1200): AcademyLevel => ({
  level: n, name: `Level ${n} - Scratch`, price, ageFrom, ageTo, hours: 8, months: 3,
});

describe("academy levels by age", () => {
  const groups = ageGroups([
    level(10, 15, 17, 1000), level(1, 6, 9), level(2, 6, 9), level(6, 12, 15, 1400), level(16, null, null),
  ]);

  it("puts levels of the same ages together, in order, each group in its own colour", () => {
    expect(groups.map((g) => [g.ageFrom, g.ageTo, g.levels.map((l) => l.level)])).toEqual([
      [6, 9, [1, 2]], [12, 15, [6]], [15, 17, [10]],
    ]);
    expect(new Set(groups.map((g) => g.tone)).size).toBe(3);
  });

  it("finds the group of an age, the older one on a shared age, and none in a gap", () => {
    expect(groupForAge(groups, 9)?.ageFrom).toBe(6);
    expect(groupForAge(groups, 15)?.ageFrom).toBe(15);
    expect(groupForAge(groups, 10)).toBeNull();
  });
});

describe("academy settings", () => {
  it("reads one entry per line", () => {
    expect(settingRows("Code | يكتب الكود\n\n Pitch |")).toEqual([["Code", "يكتب الكود"], ["Pitch", ""]]);
    expect(settingRows(undefined)).toEqual([]);
  });

  it("drops the level number from a level name", () => {
    expect(plainLevelName("Level 3 - Scratch Intro")).toBe("Scratch Intro");
    expect(plainLevelName("المستوى 4 — ألعاب")).toBe("ألعاب");
    expect(plainLevelName("Level 7")).toBe("Level 7");
  });

  it("keeps a campaign and a preview in the booking address", () => {
    expect(registrationSearch("?utm_source=fb", { type: "camp", event: "e1" })).toBe("?utm_source=fb&type=camp&event=e1");
    expect(registrationSearch("", { age: "9" })).toBe("?age=9");
  });
});
