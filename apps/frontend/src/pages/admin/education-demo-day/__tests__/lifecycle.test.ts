import { demoDayTiming, phaseBadge, resolveDemoDayPhase, sortByPhase } from "../lifecycle";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-11T12:00:00.000Z").getTime();

const event = (overrides: Record<string, unknown> = {}) =>
  ({
    status: "SCHEDULED",
    scheduledAt: new Date(NOW + 2 * DAY + 3 * HOUR).toISOString(),
    durationMinutes: 45,
    ...overrides,
  }) as any;

describe("demo day lifecycle", () => {
  it("marks a past session as ended even though the stored status is still SCHEDULED", () => {
    const ended = event({ scheduledAt: new Date(NOW - 3 * HOUR).toISOString() });
    expect(resolveDemoDayPhase(ended, NOW)).toBe("ENDED");
    expect(demoDayTiming(ended, NOW, false).text).toBe("انتهت قبل ساعتين و15 دقيقة");
  });

  it("counts down to the appointment in days and hours", () => {
    expect(demoDayTiming(event(), NOW, false)).toMatchObject({
      phase: "SCHEDULED",
      text: "باقي يومين و3 ساعات",
      urgent: false,
    });
    expect(demoDayTiming(event(), NOW, true).text).toBe("In 2 days 3 hours");
  });

  it("keeps a session live inside its duration and shows the time left", () => {
    const live = event({ scheduledAt: new Date(NOW - 20 * 60_000).toISOString() });
    expect(demoDayTiming(live, NOW, false)).toMatchObject({ phase: "LIVE", text: "باقي 25 دقيقة", urgent: true });
  });

  it("keeps the data of a session that has no usable time instead of calling it ended", () => {
    expect(resolveDemoDayPhase(event({ scheduledAt: null }), NOW)).toBe("UNSCHEDULED");
    expect(resolveDemoDayPhase(event({ scheduledAt: "not-a-date" }), NOW)).toBe("UNSCHEDULED");
    expect(demoDayTiming(event({ scheduledAt: null }), NOW, false).text).toBeNull();
    expect(phaseBadge("UNSCHEDULED", false).label).toBe("موعد غير محدد");
  });

  it("respects cancelled and manually completed sessions", () => {
    expect(demoDayTiming(event({ status: "CANCELLED" }), NOW, false)).toMatchObject({ phase: "CANCELLED", text: null });
    expect(resolveDemoDayPhase(event({ status: "COMPLETED" }), NOW)).toBe("ENDED");
  });

  it("marks a session starting today as urgent", () => {
    expect(demoDayTiming(event({ scheduledAt: new Date(NOW + 3 * HOUR).toISOString() }), NOW, false)).toMatchObject({
      text: "باقي 3 ساعات",
      urgent: true,
    });
  });

  it("orders the schedule live → upcoming → untimed → ended → cancelled", () => {
    const list = [
      { id: "ended-old", status: "SCHEDULED", scheduledAt: new Date(NOW - 5 * DAY).toISOString(), durationMinutes: 45 },
      { id: "cancelled", status: "CANCELLED", scheduledAt: new Date(NOW + 5 * DAY).toISOString(), durationMinutes: 45 },
      { id: "upcoming", status: "SCHEDULED", scheduledAt: new Date(NOW + 2 * DAY).toISOString(), durationMinutes: 45 },
      { id: "live", status: "SCHEDULED", scheduledAt: new Date(NOW - 10 * 60_000).toISOString(), durationMinutes: 45 },
      { id: "untimed", status: "SCHEDULED", scheduledAt: null, durationMinutes: 45 },
      { id: "ended-new", status: "SCHEDULED", scheduledAt: new Date(NOW - 2 * HOUR).toISOString(), durationMinutes: 45 },
    ] as any[];
    expect(sortByPhase(list, NOW).map((e) => e.id)).toEqual([
      "live",
      "upcoming",
      "untimed",
      "ended-new",
      "ended-old",
      "cancelled",
    ]);
  });
});
