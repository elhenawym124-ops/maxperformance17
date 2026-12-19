// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { TurboTicketListPanel } from "../TurboTicketListPanel";
import { TurboShipmentConversationPanel } from "../TurboShipmentConversationPanel";
import { apiClient } from "../../../../services/apiClient";
import type { TurboShipmentConversationItem } from "../types";

vi.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({
    user: {
      firstName: "منة",
      company: { name: "Swan" },
    },
  }),
}));

vi.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sampleConv: TurboShipmentConversationItem = {
  id: "39370588",
  code: "39370588",
  last_message_text: "تأجيل إلى (20-12-2026) والسبب هو (العميل لا يستجيب للتواصل)",
  last_message_at: "2026-12-19T10:00:00.000Z",
  un_read_messages_count: 1,
  is_seen: false,
  status_label: "قيد التنفيذ",
  area_name: "مصر الجديدة",
  collected_amount: 651,
  storeName: "Swan",
  matchedOrderSummary: {
    id: "ord-1",
    orderNumber: "SWN-101",
    status: "SHIPPED",
  },
};

describe("Turbo Shipment Conversations UI", () => {
  it("switches to shipment conversations mode and selects a shipment row", () => {
    const onChangeMode = vi.fn();
    const onSelectShipmentConversation = vi.fn();

    render(
      <TurboTicketListPanel
        tickets={[]}
        selectedTicketId={null}
        onSelectTicket={vi.fn()}
        onOpenNewTicket={vi.fn()}
        unreadCount={2}
        shipmentUnreadCount={5}
        mode="shipments"
        onChangeMode={onChangeMode}
        shipmentConversations={[sampleConv]}
        selectedShipmentCode={null}
        onSelectShipmentConversation={onSelectShipmentConversation}
        shipmentReadFilter="unread"
        onChangeShipmentReadFilter={vi.fn()}
        loading={false}
        onRefresh={vi.fn()}
        page={1}
        total={1}
        perPage={15}
        onPageChange={vi.fn()}
        statusFilter="all"
        onChangeStatusFilter={vi.fn()}
        searchQuery=""
        onChangeSearchQuery={vi.fn()}
      />
    );

    expect(screen.getByText("محادثات الشحنات")).toBeInTheDocument();
    expect(screen.getByText("محادثات الشكاوى")).toBeInTheDocument();
    expect(screen.getByText("#39370588")).toBeInTheDocument();
    expect(screen.getByText(/مصر الجديدة/)).toBeInTheDocument();
    expect(screen.getByText(/المبلغ المورد: 651/)).toBeInTheDocument();
    expect(screen.getByText("طلب #SWN-101")).toBeInTheDocument();

    fireEvent.click(screen.getByText("#39370588"));
    expect(onSelectShipmentConversation).toHaveBeenCalledWith(
      expect.objectContaining({ code: "39370588" })
    );

    fireEvent.click(screen.getByText("محادثات الشكاوى"));
    expect(onChangeMode).toHaveBeenCalledWith("tickets");
  });

  it("renders shipment conversation messages, closed state, and sends replies", async () => {
    const onRefresh = vi.fn();
    (apiClient.post as any).mockResolvedValue({ data: { success: true } });

    const { rerender } = render(
      <TurboShipmentConversationPanel
        conversation={sampleConv}
        messages={[
          {
            id: 1,
            message: "الرقم مشغول باستمرار",
            sender_name: "المندوب",
            created_at: "2026-12-19T10:05:00Z",
            your_message: 0,
            attachment: "https://cdn.turbo-eg.com/proof.png",
          },
        ]}
        canSend={true}
        matchedOrder={null}
        loading={false}
        onRefresh={onRefresh}
        onBackToList={vi.fn()}
      />
    );

    expect(screen.getByText("شحنة #39370588")).toBeInTheDocument();
    expect(screen.getByText("الرقم مشغول باستمرار")).toBeInTheDocument();

    const input = screen.getByPlaceholderText("اكتب رسالتك للمندوب أو فرع تربو...");
    fireEvent.change(input, { target: { value: "برجاء التوصيل مساءً" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/turbo/shipment-conversations/39370588/send",
        { message: "برجاء التوصيل مساءً" }
      );
    });
    expect(onRefresh).toHaveBeenCalled();

    rerender(
      <TurboShipmentConversationPanel
        conversation={sampleConv}
        messages={[]}
        canSend={false}
        matchedOrder={null}
        loading={false}
        onRefresh={onRefresh}
        onBackToList={vi.fn()}
      />
    );

    expect(screen.getByText(/المحادثة مغلقة على هذه الشحنة/)).toBeInTheDocument();
  });
});
