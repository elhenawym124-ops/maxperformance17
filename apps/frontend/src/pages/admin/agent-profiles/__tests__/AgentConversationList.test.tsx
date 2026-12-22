// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AgentChatNav, UnifiedChatSession } from "@/components/unified-agent-chat/types";
import { AgentConversationList } from "../AgentConversationList";

const session = (id: string, title: string): UnifiedChatSession => ({
  id,
  title,
  preview: "",
  updatedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  messageCount: 3,
});

const buildNav = (over: Partial<AgentChatNav> = {}): AgentChatNav => ({
  ready: true,
  sessions: [session("s1", "مراجعة الردود"), session("s2", "قاعدة الشحن")],
  activeId: "s1",
  open: vi.fn(),
  rename: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),
  ...over,
});

describe("AgentConversationList", () => {
  afterEach(() => cleanup());

  test("opens a conversation and marks the current one only while the chat is showing", () => {
    const onOpen = vi.fn();
    const nav = buildNav();
    const { rerender } = render(<AgentConversationList nav={nav} chatOpen onOpen={onOpen} />);
    expect(screen.getByRole("button", { name: "مراجعة الردود" })).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "قاعدة الشحن" }));
    expect(onOpen).toHaveBeenCalledWith(nav.sessions[1]);

    rerender(<AgentConversationList nav={nav} chatOpen={false} onOpen={onOpen} />);
    expect(screen.getByRole("button", { name: "مراجعة الردود" })).not.toHaveAttribute("aria-current");
  });

  test("filters by title", () => {
    render(<AgentConversationList nav={buildNav()} chatOpen onOpen={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "بحث في المحادثات" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "الشحن" } });
    expect(screen.queryByText("مراجعة الردود")).not.toBeInTheDocument();
    expect(screen.getByText("قاعدة الشحن")).toBeInTheDocument();
  });

  test("shows the empty line only after the list has loaded", async () => {
    const { rerender } = render(<AgentConversationList nav={null} chatOpen onOpen={() => {}} />);
    expect(screen.queryByText("لا توجد محادثات")).not.toBeInTheDocument();
    rerender(<AgentConversationList nav={buildNav({ sessions: [] })} chatOpen onOpen={() => {}} />);
    await waitFor(() => expect(screen.getByText("لا توجد محادثات")).toBeInTheDocument());
  });
});
