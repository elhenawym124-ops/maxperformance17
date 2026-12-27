import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const exportAgentReply = vi.hoisted(() => vi.fn(async () => "saved" as const));
vi.mock("./exportAgentReply", () => ({ exportAgentReply }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import type { UnifiedChatMessage } from "./types";

const message: UnifiedChatMessage = {
  id: "m1",
  role: "agent",
  text: "عندك طلبان جديدان محتاجان تأكيد.",
  at: "2026-12-27T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  exportAgentReply.mockClear();
});

describe("UnifiedMessageBubble export actions", () => {
  it("exports an agent reply as an image or PDF", async () => {
    render(<UnifiedMessageBubble message={message} agentName="ليلى" />);
    fireEvent.click(screen.getByRole("button", { name: "تصدير الرد كصورة" }));
    await waitFor(() =>
      expect(exportAgentReply).toHaveBeenCalledWith(
        { agentName: "ليلى", text: message.text, at: message.at },
        "png",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "تصدير الرد PDF" }));
    await waitFor(() =>
      expect(exportAgentReply).toHaveBeenCalledWith(
        { agentName: "ليلى", text: message.text, at: message.at },
        "pdf",
      ),
    );
  });

  it("does not offer export on the user's own message", () => {
    render(<UnifiedMessageBubble message={{ ...message, id: "u1", role: "user" }} />);
    expect(screen.queryByRole("button", { name: "تصدير الرد كصورة" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تصدير الرد PDF" })).toBeNull();
  });
});
