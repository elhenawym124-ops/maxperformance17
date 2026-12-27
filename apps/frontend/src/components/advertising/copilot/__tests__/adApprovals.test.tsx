import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdApprovalCard } from "../AdApprovalCard";
import { collectKnownNames, describeAdAction } from "../describeAdAction";
import { isAwaitingApproval, useAdApprovals } from "../useAdApprovals";
import type { Message, ToolCall } from "../types";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../../../services/apiClient", () => ({ apiClient: api }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

const waiting = (id: string, action_type: string, action_args: Record<string, unknown>): ToolCall => ({
  tool: action_type,
  status: "awaiting_approval",
  draft_id: id,
  action_type,
  action_args,
  result: { message: "ACTION_PENDING_APPROVAL: No error occurred." },
});
const message = (id: string, toolCalls: ToolCall[]): Message => ({ id, sender: "agent", text: "", timestamp: "2026-12-25T00:00:00Z", toolCalls });
const budget = waiting("c:t:facebook_ad_update_budget:1", "facebook_ad_update_budget", { campaign_id: "111", daily_budget: 1500 });

const onOutcome = vi.fn();
function Chat({ messages, enabled = true }: { messages: Message[]; enabled?: boolean }) {
  const approvals = useAdApprovals({ threadId: "thread", messages, enabled, onOutcome });
  const known = collectKnownNames(messages);
  return (
    <>
      {messages.flatMap((m) => m.toolCalls ?? []).filter(isAwaitingApproval).map((call) => (
        <AdApprovalCard
          key={call.draft_id}
          action={describeAdAction(call, known)}
          status={approvals.statusOf(call.draft_id!)}
          deciding={approvals.decidingId === call.draft_id}
          disabled={approvals.decidingId !== null}
          onDecide={(approved) => approvals.decide(call.draft_id!, approved)}
        />
      ))}
    </>
  );
}
const show = async (messages: Message[]) => {
  render(<Chat messages={messages} />);
  await act(async () => {});
};
const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ data: { approvals: [{ draft_id: budget.draft_id }] } });
});

afterEach(cleanup);

describe("what the card says", () => {
  const known = collectKnownNames([
    message("1", [
      { tool: "facebook_ad_get_decision", status: "success", result: { campaigns: [{ id: "111", name: "حملة كوتشي" }] } },
      { tool: "facebook_ad_create_full_draft", status: "success", result: { drafts: [{ draft_id: "d1", headline: "خصم الشتاء", budget_amount: 300 }] } },
    ]),
  ]);

  it.each([
    [budget, "تعديل ميزانية حملة", ["حملة كوتشي", "1,500"]],
    [waiting("2", "facebook_ad.update_status", { campaign_id: "111", status: "PAUSED" }), "إيقاف حملة", ["حملة كوتشي"]],
    [waiting("3", "facebook_ad_update_status", { campaign_id: "999", status: "ACTIVE" }), "تشغيل حملة", ["999"]],
    [waiting("4", "facebook_ad_publish_draft", { draft_id: "d1" }), "نشر إعلان على فيسبوك", ["خصم الشتاء", "300"]],
    [waiting("5", "facebook_ad_create_full_draft", { angles: [{ headline: "أ", budget_amount: 250 }] }), "تجهيز مسودات إعلان", ["أ", "250"]],
    [waiting("6", "facebook_ad_create_full_draft", { publish_now: true, angles: [] }), "تجهيز إعلان ونشره على فيسبوك", []],
    [waiting("7", "facebook_ad_schedule_review", { schedule_type: "DAILY", target_time: "08:30" }), "جدولة مراجعة الحملات", ["08:30"]],
    [waiting("7b", "facebook_ad_schedule_review", { schedule_type: "DAILY", target_time: "10:00", focus: "META_UPDATES" }), "جدولة ملخص تحديثات Meta الرسمية", ["10:00"]],
    [waiting("7c", "facebook_ad_schedule_review", { schedule_type: "WEEKLY", day_of_week: "SUNDAY", target_time: "09:00", focus: "META_UPDATES" }), "جدولة ملخص تحديثات Meta الرسمية", ["الأحد", "09:00"]],
    [waiting("8", "something_new", { secret: "x" }), "إجراء محتاج موافقتك", []],
  ])("%#", (call, title, values) => {
    const action = describeAdAction(call as ToolCall, known);
    expect(action.title).toBe(title);
    expect(action.rows.map((row) => row.value)).toEqual(values);
  });
});

describe("deciding", () => {
  it("approves, and adds the outcome with the drafts it made", async () => {
    api.post.mockResolvedValue({ data: { approvalStatus: "ok", note: "اتنفذ", drafts: [{ draft_id: "d9" }] } });
    await show([message("1", [budget])]);
    await click("موافق");

    expect(api.post).toHaveBeenCalledWith(
      `/agent-approvals/${encodeURIComponent(budget.draft_id!)}/approve`, { threadId: "thread" }, expect.anything(),
    );
    expect(screen.getByText("اتنفذ")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(onOutcome.mock.calls[0][0]).toMatchObject({ sender: "agent", text: "اتنفذ", toolCalls: [{ result: { drafts: [{ draft_id: "d9" }] } }] });
  });

  it("does not call a failed run done", async () => {
    api.post.mockResolvedValue({ data: { approvalStatus: "error", note: "فشل" } });
    await show([message("1", [budget])]);
    await click("موافق");
    expect(screen.getByText("ماتنفذش")).toBeTruthy();
  });

  it("rejects", async () => {
    api.post.mockResolvedValue({ data: { note: "تم الرفض" } });
    await show([message("1", [budget])]);
    await click("رفض");
    expect(api.post.mock.calls[0][0]).toContain("/reject");
    expect(screen.getByText("مرفوض")).toBeTruthy();
  });

  it("closes a card that was decided elsewhere", async () => {
    api.get.mockResolvedValue({ data: { approvals: [] } });
    await show([message("1", [budget])]);
    expect(screen.getByText("اتاخد فيه قرار")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the buttons when the list cannot be read", async () => {
    api.get.mockRejectedValue(new Error("offline"));
    await show([message("1", [budget])]);
    expect(screen.getByRole("button", { name: "موافق" })).toBeTruthy();
  });

  it("after no answer, asks again what is still waiting instead of offering the same action", async () => {
    api.post.mockRejectedValue(new Error("timeout"));
    await show([message("1", [budget])]);
    api.get.mockResolvedValue({ data: { approvals: [] } });
    await click("موافق");
    expect(toastError.mock.calls[0][0]).toContain("ماوصلناش نتيجة");
    await waitFor(() => expect(screen.getByText("اتاخد فيه قرار")).toBeTruthy());
    expect(onOutcome).not.toHaveBeenCalled();
  });

  it("shows why the server refused", async () => {
    api.post.mockRejectedValue({ response: { status: 403, data: { message: "متاح للمدير" } } });
    await show([message("1", [budget])]);
    await click("موافق");
    expect(toastError).toHaveBeenCalledWith("متاح للمدير");
    expect(screen.getByRole("button", { name: "موافق" })).toBeTruthy();
  });
});
