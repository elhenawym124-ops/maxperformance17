import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAgentChat } from "./useAgentChat";
import type { AgentChatSession, ChatStreamEvent, ChatTransport } from "@shared/contract";

const sessions: AgentChatSession[] = [
  {
    id: "s-1",
    title: "أول محادثة",
    updatedAt: new Date().toISOString(),
    messageCount: 2,
    preview: "مرحبا",
    messages: [
      { id: "m-1", role: "user", text: "مرحبا", createdAt: null },
      { id: "m-2", role: "agent", text: "أهلاً بك", createdAt: null },
    ],
  },
  {
    id: "s-2",
    title: "محادثة ثانية",
    updatedAt: new Date().toISOString(),
    messageCount: 1,
    preview: "سؤال",
    messages: [{ id: "m-3", role: "user", text: "سؤال", createdAt: null }],
  },
];

/** A stream the test drives by hand: emit frames, then end it (or abort it). */
function controllableStream() {
  let emit: ((event: ChatStreamEvent) => void) | null = null;
  let finish: (() => void) | null = null;
  const stream = vi.fn(
    (_request: unknown, onEvent: (event: ChatStreamEvent) => void, signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        emit = onEvent;
        finish = resolve;
        signal.addEventListener("abort", () => resolve());
      }),
  );
  return {
    stream,
    emit: async (event: ChatStreamEvent) => {
      await act(async () => {
        emit?.(event);
      });
    },
    end: async () => {
      await act(async () => {
        finish?.();
      });
    },
  };
}

function makeTransport(control: ReturnType<typeof controllableStream>): ChatTransport {
  return {
    listSessions: vi.fn(async () => sessions),
    renameSession: vi.fn(async () => {}),
    deleteSession: vi.fn(async () => {}),
    listPendingApprovals: vi.fn(async () => []),
    decideApproval: vi.fn(async () => ({ success: true })),
    sendFeedback: vi.fn(async () => {}),
    stream: control.stream,
    send: vi.fn(async () => ({ success: true, reply: "رد بديل", sessionId: "s-new" })),
  };
}

async function mount(transport: ChatTransport) {
  const hook = renderHook(() =>
    useAgentChat({ agentId: "agent-1", agentName: "منى", transport, storagePrefix: "test" }),
  );
  await waitFor(() => expect(hook.result.current.historyReady).toBe(true));
  return hook;
}

function send(hook: { result: { current: ReturnType<typeof useAgentChat> } }, text: string) {
  act(() => {
    void hook.result.current.sendMessage(text);
  });
}

function lastAgentMessage(hook: { result: { current: ReturnType<typeof useAgentChat> } }) {
  const messages = hook.result.current.messages;
  return messages[messages.length - 1];
}

describe("useAgentChat", () => {
  it("appends text deltas and finalizes on run_finished", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);
    localStorage.setItem("test-session:agent-1", "");

    send(hook, "أهلاً");
    expect(lastAgentMessage(hook).streaming).toBe(true);
    await control.emit({ type: "text_delta", delta: "سلام" });
    await control.emit({ type: "text_delta", delta: " عليكم" });
    expect(lastAgentMessage(hook).text).toBe("سلام عليكم");
    await control.emit({ type: "run_finished", reply: "سلام عليكم", status: "ok" });
    await control.end();

    const final = lastAgentMessage(hook);
    expect(final.text).toBe("سلام عليكم");
    expect(final.streaming).toBe(false);
    expect(final.role).toBe("agent");
    expect(hook.result.current.sending).toBe(false);
  });

  it("tracks live tool steps by call_id", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "ابحث");
    await control.emit({ type: "tool_call_start", tool: "orders_search", call_id: "c1" });
    expect(lastAgentMessage(hook).toolCalls?.[0]).toMatchObject({ name: "orders_search", status: "running" });
    expect(hook.result.current.activeToolName).toBe("orders_search");
    await control.emit({ type: "tool_call_end", call_id: "c1", status: "success" });
    expect(lastAgentMessage(hook).toolCalls?.[0].status).toBe("success");
    await control.emit({ type: "run_finished", reply: "وجدت ٣ أوردرات", tool_calls: [] });
    await control.end();
    expect(lastAgentMessage(hook).text).toBe("وجدت ٣ أوردرات");
  });

  it("stop() aborts the turn and ignores late frames", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "اكتب");
    await control.emit({ type: "text_delta", delta: "جزء أول" });
    act(() => {
      hook.result.current.stop();
    });
    expect(hook.result.current.sending).toBe(false);

    await control.emit({ type: "text_delta", delta: " متأخر" });
    expect(lastAgentMessage(hook).text).toBe("جزء أول");
    await control.end();
    expect(lastAgentMessage(hook).text).toBe("جزء أول");
  });

  it("surfaces run_error as an error message", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "مرحبا");
    await control.emit({ type: "run_error", error: "الوكيل مشغول" });
    await control.end();

    expect(lastAgentMessage(hook)).toMatchObject({ role: "error", text: "الوكيل مشغول", streaming: false });
    expect(hook.result.current.failedText).toBe("مرحبا");
  });

  it("falls back to the non-stream route when the stream is not usable", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    transport.stream = vi.fn(async () => {
      throw Object.assign(new Error("not a stream"), { fallback: true });
    });
    const hook = await mount(transport);

    await act(async () => {
      await hook.result.current.sendMessage("سؤال");
    });

    expect(transport.send).toHaveBeenCalledTimes(1);
    expect(lastAgentMessage(hook)).toMatchObject({ role: "agent", text: "رد بديل", streaming: false });
    expect(hook.result.current.activeId).toBe("s-new");
  });

  it("loads a session's transcript when it is selected", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    await waitFor(() => expect(hook.result.current.sessions).toHaveLength(2));
    act(() => {
      hook.result.current.selectSession(sessions[1]);
    });
    expect(hook.result.current.activeId).toBe("s-2");
    expect(hook.result.current.messages.map((message) => message.id)).toEqual(["m-3"]);
  });
});
