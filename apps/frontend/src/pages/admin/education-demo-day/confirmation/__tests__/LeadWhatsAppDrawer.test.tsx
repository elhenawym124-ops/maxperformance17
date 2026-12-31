// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LeadWhatsAppDrawer } from "../LeadWhatsAppDrawer";
import type { QueueItem } from "../types";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const lead: QueueItem = {
  kind: "DEMO_REQUEST",
  id: "req_wa_1",
  studentName: "ياسين طارق",
  guardianName: "طارق حسن",
  phone: "01012345678",
  age: 11,
  branchId: "b1",
  branchName: "فرع مدينة نصر",
  locationType: "OFFLINE",
  sourceChannel: "WHATSAPP",
  status: "NEW",
  assignedToId: "emp_1",
  assignedToName: "هدى",
  leadAssignedAt: null,
  firstContactAt: null,
  callAttempts: 0,
  noAnswerCount: 0,
  lastCallResult: null,
  lastCallAttemptAt: null,
  nextCallbackAt: null,
  nextAllowedNoAnswerAt: null,
  maxNoAnswerReached: false,
  slaBreached: false,
  confirmedAt: null,
  demoDayId: "ev_1",
  demoDayTitle: "فعالية — يوم تجريبي مجاني",
  demoDayAt: "2027-01-10T15:00:00.000Z",
  conversationId: "conv_99",
  customerId: "cust_1",
  createdAt: null,
};

describe("LeadWhatsAppDrawer", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("whatsapp/sessions")) {
        return {
          ok: true,
          json: async () => ({
            sessions: [{ id: "sess_1", status: "CONNECTED", provider: "BAILEYS", phoneNumber: "201099999999" }],
          }),
        };
      }
      if (url.includes("whatsapp/conversations?")) {
        return { ok: true, json: async () => ({ conversations: [] }) };
      }
      if (url.includes("whatsapp/messages/send") && init?.method === "POST") {
        return { ok: true, json: async () => ({ success: true }) };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads quick education templates, fills message composer, sends via platform WhatsApp, and notifies parent", async () => {
    const onMessageSent = vi.fn();
    render(
      <MemoryRouter>
        <LeadWhatsAppDrawer
          lead={lead}
          open
          isEn={false}
          onClose={vi.fn()}
          onMessageSent={onMessageSent}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText("ياسين طارق")).toBeInTheDocument();
    expect(await screen.findByText("201099999999")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /القوالب/ }));
    fireEvent.click(screen.getByRole("button", { name: /تأكيد الحجز والتواصل/ }));

    const input = screen.getByPlaceholderText("اكتب رسالة واتساب...") as HTMLTextAreaElement;
    expect(input.value).toContain("ياسين طارق");
    expect(input.value).toContain("فعالية — يوم تجريبي مجاني");

    fireEvent.click(screen.getByRole("button", { name: "إرسال الرسالة" }));

    await waitFor(() => expect(onMessageSent).toHaveBeenCalledWith(lead));
    const sendCall = fetchMock.mock.calls.find(([u]) => String(u).includes("whatsapp/messages/send"));
    expect(sendCall).toBeTruthy();
    expect(JSON.parse(String(sendCall?.[1]?.body))).toMatchObject({
      sessionId: "sess_1",
      to: "201012345678",
    });
  });
});
