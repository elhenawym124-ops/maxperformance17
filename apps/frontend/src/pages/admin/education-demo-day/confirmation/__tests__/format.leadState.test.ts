import { leadNames, leadState, localPhone, phoneSearchKey, splitNote } from "../format";
import type { QueueItem } from "../types";

const now = Date.parse("2026-01-15T12:00:00.000Z");
const cycle = { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false };

const lead = (overrides: Partial<QueueItem> = {}): QueueItem =>
  ({
    kind: "DEMO_REQUEST",
    id: "1",
    studentName: "سارة",
    guardianName: "أحمد",
    phone: "01099887766",
    status: "NEW",
    callAttempts: 0,
    noAnswerCount: 0,
    lastCallResult: null,
    lastCallAttemptAt: null,
    firstContactAt: null,
    nextCallbackAt: null,
    maxNoAnswerReached: false,
    slaBreached: false,
    confirmedAt: null,
    leadAssignedAt: "2026-01-15T11:55:00.000Z",
    createdAt: "2026-01-12T12:00:00.000Z",
    ...overrides,
  }) as QueueItem;

describe("leadState", () => {
  it("counts a new lead from the day it came, not from its distribution", () => {
    const state = leadState(lead(), cycle, now, true);
    expect(state).toEqual({ label: "New", detail: "3 days ago", tone: "new" });
  });

  it("puts a due callback first, also on a confirmed lead", () => {
    const due = { nextCallbackAt: "2026-01-13T12:00:00.000Z" };
    expect(leadState(lead(due), cycle, now, true)).toMatchObject({ tone: "danger", detail: "2 days ago" });
    expect(leadState(lead({ ...due, status: "PHONE_CONFIRMED" }), cycle, now, true).tone).toBe("danger");
  });

  it("shows a future callback calmly with its time", () => {
    const state = leadState(lead({ nextCallbackAt: "2026-01-16T10:00:00.000Z" }), cycle, now, true);
    expect(state.tone).toBe("plain");
    expect(state.detail).toContain("12:00");
  });

  it("shows unanswered calls against the limit", () => {
    const called = { lastCallResult: "unreached", callAttempts: 2, noAnswerCount: 2, lastCallAttemptAt: "2026-01-15T10:00:00.000Z" };
    expect(leadState(lead(called), cycle, now, true)).toEqual({ label: "No answer 2/3", detail: "2 hours ago", tone: "plain" });
    expect(leadState(lead({ ...called, maxNoAnswerReached: true }), cycle, now, true).tone).toBe("danger");
  });

  it("does not call a lead new after a WhatsApp contact", () => {
    expect(leadState(lead({ firstContactAt: "2026-01-15T11:00:00.000Z" }), cycle, now, true).label).toBe("Contacted");
  });
});

describe("lead texts", () => {
  it("leads with the parent while the child's name is missing", () => {
    expect(leadNames({ studentName: "بانتظار اسم الطفل", guardianName: "منى" }, false)).toEqual({
      title: "منى",
      subtitle: "بانتظار اسم الطفل",
    });
    expect(leadNames({ studentName: "بانتظار اسم الطفل", guardianName: null }, false).title).toBe("بانتظار اسم الطفل");
    expect(leadNames({ studentName: "سارة", guardianName: "أحمد" }, false)).toEqual({ title: "سارة", subtitle: "أحمد" });
  });

  it("shows an Egyptian number the way it is dialled and keeps foreign ones", () => {
    expect(localPhone("+201012345678")).toBe("01012345678");
    expect(localPhone("01012345678")).toBe("01012345678");
    expect(localPhone("+966501234567")).toBe("+966501234567");
    expect(phoneSearchKey("+201012345678")).toBe(phoneSearchKey("01012345678"));
  });

  it("takes the urgent tag out of the note", () => {
    expect(splitNote("[عاجل] كلمته بكرة")).toEqual({ urgent: true, text: "كلمته بكرة" });
    expect(splitNote("عادي")).toEqual({ urgent: false, text: "عادي" });
  });
});
