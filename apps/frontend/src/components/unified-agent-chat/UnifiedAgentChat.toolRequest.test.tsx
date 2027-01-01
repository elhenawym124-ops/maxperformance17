// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const listAgentChatSessions = vi.hoisted(() => vi.fn());
vi.mock("../../pages/admin/ai-agent-sandbox/services/sandboxApi", () => ({
  sandboxApi: { listAgentChatSessions, stopAgentChat: vi.fn() },
}));

import { UnifiedAgentChat } from "./UnifiedAgentChat";

const session = {
  id: "s1",
  title: "محادثة تجريبية",
  updatedAt: "2026-12-30T10:00:00.000Z",
  messageCount: 1,
  preview: "مرحبا",
  messages: [{ id: "m1", role: "user", text: "صدّر الطلبات", createdAt: "2026-12-30T10:00:00.000Z" }],
};

function makeToolApproval(overrides: Record<string, unknown> = {}) {
  return {
    id: "ap_1",
    action_type: "update_agent_capabilities",
    agentId: "a1",
    action_args: {
      action: "add",
      tools: ["orders_export"],
      reason: "لتصدير الطلبات",
      note: "مؤقتة",
      duration: "task",
      thread_id: "s1",
      agent_id: "a1",
      company_id: "c1",
      ...(overrides.action_args as Record<string, unknown> | undefined),
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== "action_args")),
  };
}

function streamResponse(cards: string[] = []) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const id of cards) {
          const card = { type: "approval_required", draft_id: id, action_type: "order_cancel", action_args: { order_number: id } };
          controller.enqueue(new TextEncoder().encode(`event: approval_required\ndata: ${JSON.stringify(card)}\n\n`));
        }
        const chunk = `event: run_finished\ndata: ${JSON.stringify({
          type: "run_finished",
          status: "ok",
          reply: "كمّلت المهمة",
          tool_calls: [],
        })}\n\n`;
        controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
let approveOk: boolean;
let approvalStatus: string;
let approvalsList: unknown[];
let cardsInReply: string[];

beforeEach(() => {
  cardsInReply = [];
  localStorage.clear();
  approveOk = true;
  approvalStatus = "ok";
  approvalsList = [makeToolApproval()];
  listAgentChatSessions.mockReset().mockResolvedValue({ sessions: [session] });
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("/chat/stream")) return streamResponse(cardsInReply.splice(0));
    if (u.includes("/approve") || u.includes("/reject")) {
      return {
        ok: approveOk,
        status: approveOk ? 200 : 500,
        json: async () => (approveOk ? { success: true, approvalStatus } : { success: false, message: "فشل الاعتماد" }),
      };
    }
    return { ok: true, json: async () => ({ approvals: approvalsList }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const streamCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/chat/stream"));
const decideCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("/approve") || String(url).includes("/reject"));

async function mountChat() {
  render(
    <MemoryRouter>
      <UnifiedAgentChat agentId="a1" agentName="ليلى" />
    </MemoryRouter>,
  );
  await screen.findByText("صدّر الطلبات");
}

describe("UnifiedAgentChat tool request auto-resume", () => {
  it("sends the resume message once after approve, passes duration, and keeps composer draft untouched", async () => {
    await mountChat();
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "مسودة المستخدم" } });

    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "للمهمة دي بس" })));

    await waitFor(() => expect(streamCalls()).toHaveLength(1));
    expect(decideCalls()).toHaveLength(1);
    const decideBody = JSON.parse(String(decideCalls()[0][1]?.body));
    expect(decideBody.duration).toBe("task");

    const streamBody = JSON.parse(String(streamCalls()[0][1]?.body));
    expect(streamBody.message).toBe("كمّل بعد الاعتماد");
    expect(streamBody.attachments).toBeUndefined();
    expect(box.value).toBe("مسودة المستخدم");
  });

  it("does not send after reject", async () => {
    await mountChat();
    fireEvent.click(await screen.findByRole("button", { name: "رفض" }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "تأكيد الرفض" })));

    await waitFor(() => expect(decideCalls()).toHaveLength(1));
    expect(streamCalls()).toHaveLength(0);
  });

  it("does not send after a failed approve", async () => {
    approveOk = false;
    await mountChat();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "ضيفها دايمًا" })));

    await waitFor(() => expect(decideCalls()).toHaveLength(1));
    expect(streamCalls()).toHaveLength(0);
  });

  it("does not send when the approval went through but the tool was not added", async () => {
    approvalStatus = "error";
    await mountChat();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "للمهمة دي بس" })));

    await waitFor(() => expect(decideCalls()).toHaveLength(1));
    expect(streamCalls()).toHaveLength(0);
  });

  it("goes on once after the last card of this chat is approved, whatever the action", async () => {
    approvalsList = [];
    cardsInReply = ["ap_x", "ap_y"];
    await mountChat();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "الغي الطلبين" } });
    await act(async () => void fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /اعتماد وتنفيذ/ })).toHaveLength(2));
    expect(streamCalls()).toHaveLength(1);

    await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: /اعتماد وتنفيذ/ })[0]));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /اعتماد وتنفيذ/ })).toHaveLength(1));
    expect(streamCalls()).toHaveLength(1);

    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /اعتماد وتنفيذ/ })));
    await waitFor(() => expect(streamCalls()).toHaveLength(2));
    expect(JSON.parse(String(streamCalls()[1][1]?.body)).message).toBe("كمّل بعد الاعتماد");
  });

  it("does not send for a card from the list whose chat is unknown", async () => {
    approvalsList = [
      {
        id: "ap_other",
        action_type: "order_cancel",
        agentId: "a1",
        action_args: { order_number: "100", thread_id: "s1" },
      },
    ];
    await mountChat();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /اعتماد وتنفيذ/ })));

    await waitFor(() => expect(decideCalls()).toHaveLength(1));
    expect(streamCalls()).toHaveLength(0);
  });

  it("does not send for another conversation's tool request", async () => {
    approvalsList = [makeToolApproval({ action_args: { thread_id: "other_session" } })];
    await mountChat();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "للمهمة دي بس" })));

    await waitFor(() => expect(decideCalls()).toHaveLength(1));
    expect(streamCalls()).toHaveLength(0);
  });
});
