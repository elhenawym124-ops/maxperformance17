import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalBelongsTo } from "./approvalRows";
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

beforeEach(() => localStorage.clear());

/** A stream the test drives by hand: emit frames, then end it or cut it. */
function controllableStream() {
  let emit: ((event: ChatStreamEvent) => void) | null = null;
  let finish: (() => void) | null = null;
  let cut: ((error: Error) => void) | null = null;
  const stream = vi.fn(
    (_request: unknown, onEvent: (event: ChatStreamEvent) => void) =>
      new Promise<void>((resolve, reject) => {
        emit = onEvent;
        finish = resolve;
        cut = reject;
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
    cut: async (flags: { fallback?: boolean; uncertain?: boolean } = {}) => {
      await act(async () => {
        cut?.(Object.assign(new Error("net::ERR_CONNECTION_RESET"), flags));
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
    sendFeedback: vi.fn(async () => ({ guardrailSaved: true })),
    stopTurn: vi.fn(async () => true),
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
    await control.emit({ type: "tool_call_end", call_id: "c1", status: "success" });
    expect(lastAgentMessage(hook).toolCalls?.[0].status).toBe("success");
    await control.emit({ type: "run_finished", reply: "وجدت ٣ أوردرات", tool_calls: [] });
    await control.end();
    expect(lastAgentMessage(hook).text).toBe("وجدت ٣ أوردرات");
  });

  it("stop() stops the agent on the server and waits for its last word", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    send(hook, "غيّر السعر");
    await control.emit({ type: "session_ready", sessionId: "s-1" });
    await control.emit({ type: "run_started", thread_id: "s-1" });
    await act(async () => hook.result.current.stop());

    expect(transport.stopTurn).toHaveBeenCalledExactlyOnceWith("agent-1", "s-1");
    expect(hook.result.current.stopping).toBe(true);
    expect(hook.result.current.sending).toBe(true);

    await control.emit({ type: "run_finished", reply: "تم إيقاف الرد.", status: "stopped" });
    await control.end();
    expect(lastAgentMessage(hook).text).toBe("تم إيقاف الرد.");
    expect(hook.result.current.stopping).toBe(false);
    expect(hook.result.current.sending).toBe(false);
  });

  it("a stop pressed before the turn starts is sent as soon as it does", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    send(hook, "اكتب");
    await act(async () => hook.result.current.stop());
    expect(transport.stopTurn).not.toHaveBeenCalled();
    await control.emit({ type: "run_started", thread_id: "s-9" });
    expect(transport.stopTurn).toHaveBeenCalledExactlyOnceWith("agent-1", "s-9");
  });

  it("a failed stop can be pressed again", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    transport.stopTurn = vi.fn().mockRejectedValueOnce(new Error("502")).mockResolvedValue(true);
    const hook = await mount(transport);

    send(hook, "اكتب");
    await control.emit({ type: "run_started", thread_id: "s-1" });
    await act(async () => hook.result.current.stop());
    expect(hook.result.current.stopping).toBe(false);
    await act(async () => hook.result.current.stop());
    expect(transport.stopTurn).toHaveBeenCalledTimes(2);
  });

  it("a turn cut after it started is checked, never offered as a resend", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    send(hook, "سؤال جديد");
    await control.emit({ type: "session_ready", sessionId: "s-1" });
    await control.emit({ type: "text_delta", delta: "جزء" });
    await control.cut();

    expect(transport.send).not.toHaveBeenCalled();
    expect(hook.result.current.failedText).toBeNull();
    expect(hook.result.current.interrupted).toBe(true);
    expect(lastAgentMessage(hook).text).toContain("جزء");

    // The agent finished on the server meanwhile: the check shows its reply.
    const answered = {
      ...sessions[0],
      messages: [
        ...sessions[0].messages,
        { id: "m-8", role: "user" as const, text: "سؤال جديد", createdAt: null },
        { id: "m-9", role: "agent" as const, text: "الرد الكامل", createdAt: null },
      ],
    };
    vi.mocked(transport.listSessions).mockResolvedValue([answered, sessions[1]]);
    await act(async () => hook.result.current.checkInterrupted());
    expect(lastAgentMessage(hook).text).toBe("الرد الكامل");
    expect(hook.result.current.interrupted).toBe(false);
  });

  it("offers the resend once the server shows the message never arrived", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "لم تصل");
    await control.cut({ uncertain: true });
    expect(hook.result.current.interrupted).toBe(true);
    await act(async () => hook.result.current.checkInterrupted());
    expect(hook.result.current.interrupted).toBe(false);
    expect(hook.result.current.failedText).toBe("لم تصل");
  });

  it("offers the resend at once when the message never left the machine", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "بدون إنترنت");
    await control.cut();
    expect(hook.result.current.failedText).toBe("بدون إنترنت");
    expect(hook.result.current.interrupted).toBe(false);
    expect(lastAgentMessage(hook).text).toBe("تعذر إرسال الرسالة للوكيل");
  });

  it("opening another conversation mid-turn never redirects the next message", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    act(() => hook.result.current.newSession());
    send(hook, "محادثة جديدة");
    act(() => hook.result.current.selectSession(sessions[1]));
    await control.emit({ type: "session_ready", sessionId: "s-new" });
    expect(hook.result.current.activeId).toBe("s-2");
    await control.emit({ type: "run_error", error: "الوكيل مشغول" });
    await control.end();
    expect(hook.result.current.failedText).toBeNull();

    send(hook, "رد على الثانية");
    expect(control.stream).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: "s-2", message: "رد على الثانية" }),
      expect.any(Function),
    );
  });

  it("shows the finished reply when the user left the conversation and came back", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    send(hook, "سؤال");
    await control.emit({ type: "session_ready", sessionId: "s-1" });
    act(() => hook.result.current.selectSession(sessions[1]));
    act(() => hook.result.current.selectSession(sessions[0]));
    vi.mocked(transport.listSessions).mockResolvedValue([
      { ...sessions[0], messages: [{ id: "m-9", role: "agent", text: "الرد النهائي", createdAt: null }] },
    ]);
    await control.emit({ type: "run_finished", reply: "الرد النهائي", status: "ok" });
    await control.end();
    await waitFor(() => expect(lastAgentMessage(hook)?.text).toBe("الرد النهائي"));
  });

  it("sends a correction as the rule it becomes, and says when it was not saved", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    let saved: boolean | undefined;
    await act(async () => {
      saved = await hook.result.current.sendFeedback("m-2", "down", "راجع السعر أولًا");
    });
    expect(saved).toBe(true);
    expect(transport.sendFeedback).toHaveBeenCalledWith({
      agentId: "agent-1",
      rating: "down",
      userPrompt: "مرحبا",
      agentReply: "أهلاً بك",
      correction: "راجع السعر أولًا",
    });

    vi.mocked(transport.sendFeedback).mockResolvedValue({ guardrailSaved: false });
    await act(async () => {
      saved = await hook.result.current.sendFeedback("m-2", "down", "راجع السعر أولًا");
    });
    expect(saved).toBe(false);
  });

  it("picks up approvals raised while the chat is open", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);
    vi.mocked(transport.listPendingApprovals).mockResolvedValue([
      { id: "d-1", tool: "", action_type: "product_update_price", agentId: "agent-1" },
      { id: "d-2", tool: "", action_type: "product_update_price", agentId: "agent-2" },
    ]);

    await act(async () => hook.result.current.reloadPending());
    expect(hook.result.current.pending.map((item) => item.id)).toEqual(["d-1"]);
    expect(approvalBelongsTo({ id: "d-3", tool: "", action_type: "order_cancel" }, "agent-1")).toBe(false);
  });

  it("records a decision in the conversation that raised it", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);

    send(hook, "غيّر السعر");
    await control.emit({ type: "session_ready", sessionId: "s-1" });
    await control.emit({ type: "approval_required", draft_id: "d-1", action_type: "product_update_price" });
    await control.emit({ type: "run_finished", reply: "مستني موافقتك", status: "awaiting_approval" });
    await control.end();
    act(() => hook.result.current.selectSession(sessions[1]));
    await act(async () => {
      await hook.result.current.decideApproval(hook.result.current.pending[0], true);
    });
    expect(transport.decideApproval).toHaveBeenCalledWith(expect.objectContaining({ id: "d-1", threadId: "s-1" }));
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

  it("shows a stopped turn without a reply as a note, not a failure", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));

    send(hook, "غيّر السعر");
    await control.emit({ type: "run_finished", reply: "", status: "stopped" });
    await control.end();

    expect(lastAgentMessage(hook)).toMatchObject({ role: "note", text: "أوقفت هذا الطلب", streaming: false });
    expect(hook.result.current.failedText).toBeNull();
  });

  it("puts a failed turn's attachment back in the composer", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));
    const attachment = {
      id: "att_1",
      type: "image" as const,
      mimeType: "image/png",
      name: "screen.png",
      dataUrl: "data:image/png;base64,AAAA",
    };
    act(() => hook.result.current.setAttachments([attachment]));

    send(hook, "شوف الشاشة");
    expect(hook.result.current.attachments).toEqual([]);
    await control.emit({ type: "run_error", error: "الوكيل مشغول" });
    await control.end();

    expect(hook.result.current.failedText).toBe("شوف الشاشة");
    expect(hook.result.current.attachments).toEqual([attachment]);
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

  it("keeps what was typed while the conversations were loading", async () => {
    const transport = makeTransport(controllableStream());
    let load: (list: AgentChatSession[]) => void = () => {};
    transport.listSessions = vi.fn(() => new Promise<AgentChatSession[]>((resolve) => (load = resolve)));
    const { result } = renderHook(() => useAgentChat({ agentId: "agent-typing", agentName: "أليكس", transport }));

    act(() => result.current.setInput("راجع الحملات"));
    await act(async () => load(sessions));

    expect(result.current.activeId).toBe("s-1");
    expect(result.current.input).toBe("راجع الحملات");
  });

  it("keeps a turn on screen when it was sent before the history loaded", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    // The list answers late: the user types faster than the network.
    let answerList: ((list: AgentChatSession[]) => void) | null = null;
    vi.mocked(transport.listSessions).mockImplementationOnce(
      () => new Promise<AgentChatSession[]>((resolve) => { answerList = resolve; }),
    );
    const hook = renderHook(() =>
      useAgentChat({ agentId: "agent-1", agentName: "منى", transport, storagePrefix: "test" }),
    );
    expect(hook.result.current.historyReady).toBe(false);

    send(hook, "سؤال سريع");
    await act(async () => {
      answerList?.(sessions);
    });
    await waitFor(() => expect(hook.result.current.historyReady).toBe(true));

    await control.emit({ type: "session_ready", sessionId: "s-new" });
    await control.emit({ type: "text_delta", delta: "رد" });
    await control.emit({ type: "run_finished", reply: "رد", status: "ok" });
    await control.end();

    expect(hook.result.current.activeId).toBe("s-new");
    expect(hook.result.current.messages.map((message) => message.text)).toEqual(["سؤال سريع", "رد"]);
  });

  it("reports a failed rename or delete instead of rejecting", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);
    vi.mocked(transport.renameSession).mockRejectedValueOnce(new Error("Request failed with status code 502"));
    vi.mocked(transport.deleteSession).mockRejectedValueOnce(new Error("Request failed with status code 502"));

    await expect(hook.result.current.renameSession("s-1", "عنوان جديد")).resolves.toBeUndefined();
    expect(hook.result.current.sessions[0].title).toBe("أول محادثة");
    await expect(hook.result.current.deleteSession("s-1")).resolves.toBeUndefined();
    expect(hook.result.current.sessions).toHaveLength(2);
  });

  it("restores attachments on user turns from the session history", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const png = "data:image/png;base64,AAAA";
    vi.mocked(transport.listSessions).mockResolvedValue([
      {
        ...sessions[0],
        messages: [
          {
            id: "m-img",
            role: "user",
            text: "شوف الشاشة",
            attachments: [
              { id: "att_1", type: "image", mimeType: "image/png", name: "screen.png", dataUrl: png },
              { id: "att_2", type: "pdf", mimeType: "application/pdf", name: "invoice.pdf", dataUrl: "" },
            ],
          },
          { id: "m-answer", role: "agent", text: "تم التحليل" },
        ],
      },
    ]);

    const hook = await mount(transport);
    const [userMessage] = hook.result.current.messages;
    expect(userMessage.attachments).toEqual([
      { id: "att_1", type: "image", mimeType: "image/png", name: "screen.png", dataUrl: png },
      { id: "att_2", type: "pdf", mimeType: "application/pdf", name: "invoice.pdf", dataUrl: "" },
    ]);
  });

  it("does not attach a restored approval to whichever chat happens to be open", async () => {
    const control = controllableStream();
    const transport = makeTransport(control);
    const hook = await mount(transport);
    vi.mocked(transport.listPendingApprovals).mockResolvedValue([
      { id: "d-restored", tool: "", action_type: "product_update_price", agentId: "agent-1" },
    ]);

    await act(async () => hook.result.current.reloadPending());
    await act(async () => {
      await hook.result.current.decideApproval(hook.result.current.pending[0], true);
    });

    expect(transport.decideApproval).toHaveBeenCalledWith(
      expect.objectContaining({ id: "d-restored", threadId: undefined }),
    );
  });

  it("does not carry an unsent draft or file into another conversation", async () => {
    const control = controllableStream();
    const hook = await mount(makeTransport(control));
    act(() => {
      hook.result.current.setInput("مسودة لم ترسل");
      hook.result.current.setAttachments([
        { id: "att_draft", type: "image", mimeType: "image/png", name: "draft.png", dataUrl: "data:image/png;base64,AAAA" },
      ]);
    });

    act(() => {
      hook.result.current.selectSession(sessions[1]);
    });

    expect(hook.result.current.activeId).toBe("s-2");
    expect(hook.result.current.input).toBe("");
    expect(hook.result.current.attachments).toEqual([]);
  });

  it("keeps an unsent draft for when its conversation is opened again, also from another agent", async () => {
    const transport = makeTransport(controllableStream());
    const open = () => renderHook(() => useAgentChat({ agentId: "a-draft", agentName: "وكيل", transport }));
    const first = open();
    await waitFor(() => expect(first.result.current.historyReady).toBe(true));
    act(() => first.result.current.setInput("مسودة"));
    act(() => first.result.current.applySession(first.result.current.sessions[1]));
    expect(first.result.current.input).toBe("");
    act(() => first.result.current.applySession(first.result.current.sessions[0]));
    expect(first.result.current.input).toBe("مسودة");
    first.unmount();
    const second = open();
    await waitFor(() => expect(second.result.current.input).toBe("مسودة"));
  });

  it("shows an approval's outcome from the history as a note, and a failed run as an error", async () => {
    const transport = makeTransport(controllableStream());
    const outcome = (id: string, text: string) => ({ id, role: "agent" as const, text: `[بوابة الموافقات] ${text}`, createdAt: null });
    transport.listSessions = vi.fn(async () => [
      { ...sessions[0], messages: [outcome("1", "تم التنفيذ"), outcome("2", "تم اعتماد «رسائل» لكن التنفيذ فشل (القناة)")] },
    ]);
    const { result } = renderHook(() => useAgentChat({ agentId: "a-notes", agentName: "وكيل", transport }));
    await waitFor(() => expect(result.current.messages.map((m) => m.role)).toEqual(["note", "error"]));
  });

  describe("a decision", () => {
    const row = { id: "d-1", tool: "", action_type: "order_cancel", action_args: {}, agentId: "a-dec", reasoning: "طلب العميل", expiresAt: "2030-01-01T00:00:00Z" };
    const open = async (decision: object, listed: object[][]) => {
      const transport = makeTransport(controllableStream());
      const lists = vi.fn();
      listed.forEach((rows) => lists.mockResolvedValueOnce(rows));
      transport.listPendingApprovals = lists;
      transport.decideApproval = vi.fn(async () => decision as { success: boolean });
      const hook = renderHook(() => useAgentChat({ agentId: "a-dec", agentName: "وكيل", transport }));
      await waitFor(() => expect(hook.result.current.historyReady && hook.result.current.pending.length).toBe(1));
      await act(async () => void (await hook.result.current.decideApproval(hook.result.current.pending[0], true)));
      return hook.result.current;
    };

    it("carries the agent's reason and when the request closes", async () => {
      const { pending } = await open({ success: false, error: "لا" }, [[row]]);
      expect(pending[0]).toMatchObject({ reason: "طلب العميل", expiresAt: row.expiresAt });
    });

    it("without an answer is looked up: gone from the queue means it was taken", async () => {
      const chat = await open({ success: false, uncertain: true, error: "x" }, [[row], []]);
      expect(chat.pending).toEqual([]);
      expect(chat.messages[chat.messages.length - 1]).toMatchObject({ role: "note" });
    });

    it("without an answer stays open while the server still lists it", async () => {
      const chat = await open({ success: false, uncertain: true, error: "x" }, [[row], [row]]);
      expect(chat.pending).toHaveLength(1);
    });

    it("that failed to run is shown as an error", async () => {
      const chat = await open({ success: true, failed: true, note: "التنفيذ فشل" }, [[row], [row]]);
      expect(chat.messages[chat.messages.length - 1]).toMatchObject({ role: "error", text: "التنفيذ فشل" });
      expect(chat.pending).toHaveLength(1);
    });
  });

  describe("resuming after approval", () => {
    async function raisePending(draftIds: string[]) {
      const control = controllableStream();
      const transport = makeTransport(control);
      const hook = await mount(transport);

      send(hook, "نفّذ المهمة");
      await control.emit({ type: "session_ready", sessionId: "s-1" });
      for (const draftId of draftIds) {
        await control.emit({ type: "approval_required", draft_id: draftId, action_type: "discount_create" });
      }
      await control.emit({ type: "run_finished", reply: "مستني موافقتك", status: "awaiting_approval" });
      await control.end();
      vi.mocked(transport.stream).mockClear();
      return { hook, transport };
    }

    it("sends «كمّل بعد الاعتماد» once for an approved request in the open chat and preserves composer draft", async () => {
      const { hook, transport } = await raisePending(["d-1"]);
      const approval = hook.result.current.pending[0];
      const attachment = {
        id: "att_draft",
        type: "image" as const,
        mimeType: "image/png",
        name: "draft.png",
        dataUrl: "data:image/png;base64,AAAA",
      };
      act(() => {
        hook.result.current.setInput("مسودة قيد الكتابة");
        hook.result.current.setAttachments([attachment]);
      });

      await act(async () => {
        await hook.result.current.decideApproval(approval, true);
      });

      expect(transport.stream).toHaveBeenCalledTimes(1);
      expect(transport.stream).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: "s-1",
          message: "كمّل بعد الاعتماد",
          attachments: undefined,
        }),
        expect.any(Function),
      );
      expect(hook.result.current.input).toBe("مسودة قيد الكتابة");
      expect(hook.result.current.attachments).toEqual([attachment]);
      expect(hook.result.current.messages.some((m) => m.role === "user" && m.text === "كمّل بعد الاعتماد")).toBe(true);

      // Deciding the same approval id again must never send the resume prompt twice.
      await act(async () => {
        await hook.result.current.decideApproval(approval, true);
      });
      expect(transport.stream).toHaveBeenCalledTimes(1);
    });

    it("sends nothing on rejection", async () => {
      const { hook, transport } = await raisePending(["d-1"]);
      await act(async () => {
        await hook.result.current.decideApproval(hook.result.current.pending[0], false);
      });
      expect(transport.stream).not.toHaveBeenCalled();
    });

    it("sends nothing on a failed run", async () => {
      const { hook, transport } = await raisePending(["d-1"]);
      transport.decideApproval = vi.fn(async () => ({ success: true, failed: true, note: "فشل" }));
      transport.listPendingApprovals = vi.fn(async () => []);
      await act(async () => {
        await hook.result.current.decideApproval(hook.result.current.pending[0], true);
      });
      expect(transport.stream).not.toHaveBeenCalled();
    });

    it("sends nothing when the approval belongs to another conversation", async () => {
      const { hook, transport } = await raisePending(["d-1"]);
      const approval = hook.result.current.pending[0];
      act(() => hook.result.current.selectSession(sessions[1]));
      await act(async () => {
        await hook.result.current.decideApproval(approval, true);
      });
      expect(transport.stream).not.toHaveBeenCalled();
    });

    it("waits until the last pending approval of the conversation is approved", async () => {
      const { hook, transport } = await raisePending(["d-1", "d-2"]);
      const [first, second] = hook.result.current.pending;

      await act(async () => {
        await hook.result.current.decideApproval(first, true);
      });
      expect(transport.stream).not.toHaveBeenCalled();

      await act(async () => {
        await hook.result.current.decideApproval(second, true);
      });
      expect(transport.stream).toHaveBeenCalledTimes(1);
      expect(transport.stream).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: "s-1", message: "كمّل بعد الاعتماد" }),
        expect.any(Function),
      );
    });
  });
});
