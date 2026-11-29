import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom";
import { WorkspaceForwardOrderModal } from "../components/inspector/WorkspaceForwardOrderModal";

const mockPost = jest.fn();

jest.mock("../../../../services/api", () => ({
  apiClient: {
    post: (...args: any[]) => mockPost(...args),
  },
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "ar" }, t: (key: string) => key }),
}));

const order = {
  id: "ord-1",
  orderNumber: "ORD-1042",
  customerName: "أحمد محمد",
  customerPhone: "01001234567",
  status: "PENDING",
} as any;

describe("WorkspaceForwardOrderModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPost.mockResolvedValue({
      data: {
        success: true,
        data: {
          whatsapp: { success: true, sent: 1, attempted: 1 },
          telegram: { success: false, reason: "no_telegram_chat_ids", sent: 0, attempted: 0 },
        },
      },
    });
  });

  afterEach(() => cleanup());

  it("sends the order to WhatsApp by default and shows per-channel results", async () => {
    render(<WorkspaceForwardOrderModal order={order} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /^إرسال$/ }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/order-status-alerts/send/ORD-1042",
        { channels: { whatsapp: true, telegram: false } },
      );
    });
    expect(await screen.findByText(/تم الإرسال/)).toBeInTheDocument();
  });

  it("adds Telegram to the payload when selected and surfaces the failure reason", async () => {
    render(<WorkspaceForwardOrderModal order={order} onClose={jest.fn()} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "تيليجرام" }));
    fireEvent.click(screen.getByRole("button", { name: /^إرسال$/ }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/order-status-alerts/send/ORD-1042",
        { channels: { whatsapp: true, telegram: true } },
      );
    });
    expect(await screen.findByText(/لا يوجد Chat ID لتيليجرام/)).toBeInTheDocument();
  });

  it("shows the API error message when the request fails", async () => {
    mockPost.mockRejectedValue({
      response: { data: { message: "غير مصرح لك بإرسال تنبيهات الطلبات" } },
    });

    render(<WorkspaceForwardOrderModal order={order} onClose={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^إرسال$/ }));

    expect(await screen.findByText("غير مصرح لك بإرسال تنبيهات الطلبات")).toBeInTheDocument();
  });

  it("renders nothing when no order is selected", () => {
    const { container } = render(<WorkspaceForwardOrderModal order={null} onClose={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
