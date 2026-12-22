// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const listAgentChatSessions = vi.fn();
vi.mock("../../pages/admin/ai-agent-sandbox/services/sandboxApi", () => ({
  sandboxApi: { listAgentChatSessions: (...args: unknown[]) => listAgentChatSessions(...args) },
}));

import { UnifiedAgentChat } from "./UnifiedAgentChat";

const session = {
  id: "agentchat_real",
  title: "محادثة موجودة",
  updatedAt: "2026-12-20T12:00:00.000Z",
  messageCount: 1,
  preview: "",
  messages: [{ id: "m1", role: "user", text: "رسالة قديمة", createdAt: "2026-12-20T12:00:00.000Z" }],
};

const Url = () => <output data-testid="url">{useLocation().search}</output>;
const chat = (agentId: string) => (
  <>
    <UnifiedAgentChat agentId={agentId} agentName="ليلى" />
    <Url />
  </>
);
const url = () => screen.getByTestId("url").textContent;

const open = (chatId: string) =>
  render(<MemoryRouter initialEntries={[`/?agent=a1&chat=${chatId}`]}>{chat("a1")}</MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  listAgentChatSessions.mockReset().mockResolvedValue({ sessions: [session] });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ approvals: [] }) }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("UnifiedAgentChat ?chat= link", () => {
  it("opens the linked conversation", async () => {
    open("agentchat_real");
    expect(await screen.findByText("رسالة قديمة")).toBeTruthy();
    expect(url()).toContain("chat=agentchat_real");
  });

  it("says a dead link is dead instead of opening another conversation", async () => {
    open("agentchat_gone");
    expect(await screen.findByText("المحادثة غير موجودة")).toBeTruthy();
    expect(screen.queryByText("رسالة قديمة")).toBeNull();
    expect(url()).toContain("chat=agentchat_gone");

    fireEvent.click(screen.getByRole("button", { name: "آخر محادثة" }));
    expect(await screen.findByText("رسالة قديمة")).toBeTruthy();
    await waitFor(() => expect(url()).toContain("chat=agentchat_real"));
  });

  it("a load failure is not reported as a missing conversation, and can be retried", async () => {
    listAgentChatSessions.mockRejectedValueOnce(new Error("Failed to fetch"));
    open("agentchat_real");
    expect(await screen.findByText("تعذر تحميل المحادثة")).toBeTruthy();
    expect(screen.queryByText("المحادثة غير موجودة")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(await screen.findByText("رسالة قديمة")).toBeTruthy();
  });

  it("the link is not re-applied to the next agent picked", async () => {
    const view = open("agentchat_gone");
    await screen.findByText("المحادثة غير موجودة");
    view.rerender(<MemoryRouter initialEntries={["/"]}>{chat("a2")}</MemoryRouter>);
    expect(await screen.findByText("رسالة قديمة")).toBeTruthy();
    expect(screen.queryByText("المحادثة غير موجودة")).toBeNull();
    expect(listAgentChatSessions).toHaveBeenLastCalledWith("a2", undefined);
  });
});
