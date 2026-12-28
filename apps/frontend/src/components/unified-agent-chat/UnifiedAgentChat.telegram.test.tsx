// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const mockUser = vi.hoisted(() => ({ current: { id: "u1", role: "OWNER" } as { id: string; role: string } | null }));

vi.mock("../../hooks/useAuthSimple", () => ({
  useOptionalAuth: () => (mockUser.current ? { user: mockUser.current } : undefined),
}));

vi.mock("../../pages/admin/ai-agent-sandbox/services/sandboxApi", () => ({
  sandboxApi: { listAgentChatSessions: async () => ({ sessions: [] }), stopAgentChat: vi.fn() },
}));

import { UnifiedAgentChat } from "./UnifiedAgentChat";

describe("UnifiedAgentChat secure Telegram setup", () => {
  const rawToken = "123456789:ABCdefGHIjklMNOpqrsTUVwxyz_123456";
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    mockUser.current = { id: "u1", role: "OWNER" };
    fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("agent/telegram-link/setup-bot")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            hasBot: true,
            linked: false,
            botUsername: "h2m_bot",
            botName: "H2M Bot",
            botRunning: true,
            channelStatus: "pending_owner_start",
            url: "https://t.me/h2m_bot?start=link_ABCDEF2345",
            manualCommand: "ربط المساعد ABCDEF2345",
          }),
        };
      }
      if (String(url).includes("agent/telegram-link")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            hasBot: false,
            linked: false,
            botUsername: null,
            channelStatus: "disconnected",
          }),
        };
      }
      return { ok: true, json: async () => ({ approvals: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("blocks plain-text BotFather tokens from being sent to chat and opens the masked owner setup card", async () => {
    render(
      <MemoryRouter>
        <UnifiedAgentChat agentId="a1" agentName="ريم" />
      </MemoryRouter>,
    );

    const textbox = await screen.findByRole("textbox");
    fireEvent.change(textbox, { target: { value: rawToken } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /إرسال/ })));

    // Never hit chat/stream or echo token in chat timeline
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/chat/stream"))).toBe(false);
    expect(screen.queryByText(rawToken)).toBeNull();
    expect(screen.getByText(/تم منع إرسال توكن بوت تليجرام كنص/)).toBeTruthy();

    // Masked password input is shown and submits directly to /setup-bot
    const tokenInput = (await screen.findByLabelText("توكن بوت تليجرام")) as HTMLInputElement;
    expect(tokenInput.type).toBe("password");

    fireEvent.change(tokenInput, { target: { value: rawToken } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /تحقق وحفظ التوكن مشفراً/ }));
    });

    await waitFor(() => {
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("agent/telegram-link/setup-bot"))).toBe(true);
    });
    expect(await screen.findByText(/فتح البوت في تليجرام/)).toBeTruthy();
    expect(tokenInput.value).toBe("");
  });

  it("restricts the secure setup form to company OWNERs only", async () => {
    mockUser.current = { id: "u2", role: "STAFF" };
    render(
      <MemoryRouter>
        <UnifiedAgentChat agentId="a1" agentName="ريم" />
      </MemoryRouter>,
    );

    const textbox = await screen.findByRole("textbox");
    fireEvent.change(textbox, { target: { value: rawToken } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /إرسال/ })));

    expect(await screen.findByText(/لمالك الشركة \(OWNER\) فقط/)).toBeTruthy();
    expect(screen.queryByLabelText("توكن بوت تليجرام")).toBeNull();
  });
});
