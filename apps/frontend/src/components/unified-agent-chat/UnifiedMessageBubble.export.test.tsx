import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("./exportAgentReply", () => ({ exportAgentReply: jest.fn(async () => "saved") }));
jest.mock("@/services/reportVisualExportService", () => ({
  exportVisualReport: jest.fn(),
  exportVisualReportBinary: jest.fn(),
  isExportableReportMessage: (text: string) => text.startsWith("## تقرير"),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

import { exportAgentReply } from "./exportAgentReply";
import { UnifiedMessageBubble } from "./UnifiedMessageBubble";
import type { UnifiedChatMessage } from "./types";

const mockedExport = exportAgentReply as jest.MockedFunction<typeof exportAgentReply>;

const message: UnifiedChatMessage = {
  id: "m1",
  role: "agent",
  text: "عندك طلبان جديدان محتاجان تأكيد.",
  at: "2026-12-27T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  mockedExport.mockClear();
});

describe("UnifiedMessageBubble export actions", () => {
  it("exports an agent reply as an image or PDF", async () => {
    render(<UnifiedMessageBubble message={message} agentName="ليلى" />);
    fireEvent.click(screen.getByRole("button", { name: "تصدير الرد كصورة" }));
    await waitFor(() =>
      expect(mockedExport).toHaveBeenCalledWith(
        { agentName: "ليلى", text: message.text, at: message.at },
        "png",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "تصدير الرد PDF" }));
    await waitFor(() =>
      expect(mockedExport).toHaveBeenCalledWith(
        { agentName: "ليلى", text: message.text, at: message.at },
        "pdf",
      ),
    );
  });

  it("does not offer export on the user's own message", () => {
    render(<UnifiedMessageBubble message={{ ...message, id: "u1", role: "user" }} agentName="ليلى" />);
    expect(screen.queryByRole("button", { name: "تصدير الرد كصورة" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تصدير الرد PDF" })).toBeNull();
  });

  it("offers the report export instead of the reply export on a report", () => {
    render(<UnifiedMessageBubble message={{ ...message, text: "## تقرير المبيعات\n| يوم | طلبات |\n|---|---|\n| السبت | 4 |" }} agentName="ليلى" />);
    expect(screen.getByRole("button", { name: "تصدير التقرير كصورة PNG" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "إرسال التقرير إلى صندوق التاجر" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تصدير الرد كصورة" })).toBeNull();
  });
});
