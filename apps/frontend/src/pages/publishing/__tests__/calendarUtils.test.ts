import { describe, expect, it } from "vitest";
import {
  buildMonthMatrix,
  dayKey,
  groupPostsByDay,
  movePostToDay,
  monthRange,
} from "../calendarUtils";
import type { SocialPost } from "../../../services/socialPublishingService";

const post = (overrides: Partial<SocialPost>): SocialPost => ({
  id: "p1",
  body: "test",
  linkUrl: null,
  mediaUrls: [],
  status: "SCHEDULED",
  scheduledAt: null,
  publishedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  targets: [],
  ...overrides,
});

describe("calendarUtils", () => {
  it("builds complete weeks that start on Saturday", () => {
    const days = buildMonthMatrix(new Date(2026, 11, 1), new Date(2026, 11, 2));
    expect(days.length % 7).toBe(0);
    expect(days[0].date.getDay()).toBe(6);
    expect(days.every((day) => day.key.length === 10)).toBe(true);
  });

  it("groups posts by their scheduled day", () => {
    const grouped = groupPostsByDay([
      post({ id: "a", scheduledAt: new Date(2026, 11, 2, 10, 0).toISOString() }),
      post({ id: "b", scheduledAt: new Date(2026, 11, 2, 18, 0).toISOString() }),
      post({ id: "c", scheduledAt: new Date(2026, 11, 3, 9, 0).toISOString() }),
    ]);
    expect(Object.keys(grouped)).toHaveLength(2);
    expect(grouped["2026-12-02"].map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("keeps the original time when moving a post to another day", () => {
    const moved = movePostToDay(
      post({ scheduledAt: new Date(2026, 11, 2, 14, 30).toISOString() }),
      new Date(2026, 11, 10),
    );
    const date = new Date(moved);
    expect(date.getDate()).toBe(10);
    expect(date.getHours()).toBe(14);
    expect(date.getMinutes()).toBe(30);
  });

  it("returns a full month range", () => {
    const range = monthRange(new Date(2026, 11, 15));
    expect(dayKey(new Date(range.from))).toBe("2026-12-01");
    expect(dayKey(new Date(range.to))).toBe("2026-12-31");
  });
});
