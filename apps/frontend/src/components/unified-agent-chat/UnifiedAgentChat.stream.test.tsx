// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const stopAgentChat = vi.hoisted(() => vi.fn());
vi.mock("../../pages/admin/ai-agent-sandbox/services/sandboxApi", () => ({
  sandboxApi: { listAgentChatSessions: async () => ({ sessions: [] }), stopAgentChat },
}));

import { UnifiedAgentChat } from "./UnifiedAgentChat";

let server: ReadableStreamDefaultController<Uint8Array>;
const push = (type: string, data: Record<string, unknown> = {}) =>
  act(async () => {
    server.enqueue(new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const steps = () => screen.queryAllByRole("listitem").map((li) => `${li.textContent}:${li.dataset.status}`);

const stopButton = () => screen.getByRole("button", { name: /إيقاف/ }) as HTMLButtonElement;
const press = () => act(async () => void fireEvent.click(stopButton()));

beforeEach(async () => {
  localStorage.clear();
  stopAgentChat.mockReset().mockResolvedValue({ success: true, stopped: true });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      String(url).includes("/chat/stream")
        ? new Response(new ReadableStream({ start: (controller) => void (server = controller) }), {
            headers: { "content-type": "text/event-stream" },
          })
        : { ok: true, json: async () => ({ approvals: [] }) },
    ),
  );
  render(
    <MemoryRouter>
      <UnifiedAgentChat agentId="a1" agentName="ليلى" />
    </MemoryRouter>,
  );
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "سؤالي" } });
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: /إرسال/ })));
  await waitFor(() => expect(server).toBeTruthy());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("UnifiedAgentChat live turn", () => {
  it("marks each tool as it starts and ends, even when they overlap", async () => {
    await push("tool_call_start", { tool: "order_search", call_id: "1" });
    await push("tool_call_start", { tool: "inventory_check", call_id: "2" });
    expect(steps().map((s) => s.split(":")[1])).toEqual(["running", "running"]);

    await push("tool_call_end", { tool: "order_search", call_id: "1", status: "success" });
    expect(steps().map((s) => s.split(":")[1])).toEqual(["success", "running"]);
    expect(screen.getByText(/جاري تنفيذ/)).toBeTruthy();

    await push("tool_call_end", { tool: "inventory_check", call_id: "2", status: "error" });
    expect(steps().map((s) => s.split(":")[1])).toEqual(["success", "error"]);
    expect(screen.queryByText(/جاري تنفيذ/)).toBeNull();
  });

  it("grows the reply, starts over on replace, and folds the steps when done", async () => {
    await push("text_delta", { delta: "ثانية هراجع", replace: true });
    expect(screen.getByText("ثانية هراجع")).toBeTruthy();
    await push("text_delta", { delta: "", replace: true });
    expect(screen.queryByText("ثانية هراجع")).toBeNull();

    await push("tool_call_start", { tool: "order_search", call_id: "1" });
    await push("tool_call_end", { tool: "order_search", call_id: "1", status: "success" });
    await push("text_delta", { delta: "عندك طلب", replace: true });
    await push("text_delta", { delta: " جديد" });
    expect(screen.getByText("عندك طلب جديد")).toBeTruthy();

    await push("run_finished", { status: "ok", reply: "عندك طلب واحد جديد", tool_calls: [{ tool: "order_search" }] });
    expect(screen.getByText("عندك طلب واحد جديد")).toBeTruthy();
    expect(steps()).toEqual([]);
    expect(screen.getByText("نفّذ أداة واحدة")).toBeTruthy();
  });

  it("a refused draft does not stay on screen as the reply", async () => {
    await push("text_delta", { delta: "مسودة مرفوضة", replace: true });
    await push("run_finished", { status: "error", reply: "", error: "الرد اترفض", tool_calls: [] });
    expect(screen.queryByText("مسودة مرفوضة")).toBeNull();
    expect(screen.getByText("الرد اترفض")).toBeTruthy();
  });

  it("offers a retry when the connection drops mid-reply", async () => {
    await push("text_delta", { delta: "نص ناقص", replace: true });
    await act(async () => server.close());
    expect(await screen.findByRole("button", { name: /إعادة الإرسال/ })).toBeTruthy();
    expect(screen.getByText("نص ناقص")).toBeTruthy();
    expect(screen.getByText(/انقطع الاتصال قبل اكتمال الرد/)).toBeTruthy();
  });

  it("stops the agent itself and only says so once it has stopped", async () => {
    await push("run_started", { thread_id: "s1" });
    await push("text_delta", { delta: "عندك طلب", replace: true });
    await press();
    expect(stopAgentChat).toHaveBeenCalledExactlyOnceWith("a1", "s1");
    expect(stopButton().disabled).toBe(true);

    // A change that had already started is finished and still shown.
    await push("tool_call_start", { tool: "order_confirm", call_id: "1" });
    await push("tool_call_end", { tool: "order_confirm", call_id: "1", status: "success" });
    await push("run_finished", {
      status: "stopped",
      reply: "عندك طلب\n\nتم إيقاف الرد.",
      tool_calls: [{ tool: "order_confirm", status: "success" }],
    });
    await act(async () => server.close());
    expect(screen.getByText("تم إيقاف الرد.")).toBeTruthy();
    expect(screen.getByText("نفّذ أداة واحدة")).toBeTruthy();
    expect(screen.getByRole("button", { name: /إرسال/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /إعادة الإرسال/ })).toBeNull();
  });

  it("a stop pressed before the agent starts is sent when it does", async () => {
    await press();
    expect(stopAgentChat).not.toHaveBeenCalled();
    await push("run_started", { thread_id: "s1" });
    expect(stopAgentChat).toHaveBeenCalledExactlyOnceWith("a1", "s1");
  });

  it("a stop that fails can be pressed again and the reply keeps coming", async () => {
    stopAgentChat.mockRejectedValueOnce(new Error("502"));
    await push("run_started", { thread_id: "s1" });
    await press();
    expect(stopButton().disabled).toBe(false);
    await push("text_delta", { delta: "لسه شغال", replace: true });
    expect(screen.getByText("لسه شغال")).toBeTruthy();
    await press();
    expect(stopAgentChat).toHaveBeenCalledTimes(2);
  });

  it("never shows a technical error when the message cannot be sent", async () => {
    await push("run_finished", { status: "ok", reply: "تم", tool_calls: [] });
    await act(async () => server.close());
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("connect ECONNREFUSED 127.0.0.1:8000"); }));
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "تاني" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /إرسال/ })));
    expect(await screen.findByText("تعذر إرسال الرسالة للوكيل")).toBeTruthy();
    expect(screen.queryByText(/ECONNREFUSED/)).toBeNull();
  });
});
