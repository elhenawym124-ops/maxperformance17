import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom";
import StatusAlertsSettings from "../StatusAlertsSettings";

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();

jest.mock("../../../services/api", () => ({
  apiClient: {
    get: (...args: any[]) => mockGet(...args),
    put: (...args: any[]) => mockPut(...args),
    post: (...args: any[]) => mockPost(...args),
  },
}));

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    info: jest.fn(),
  },
}));

const settingsPayload = {
  enabled: true,
  events: { newOrder: false, statusChange: true },
  messageFields: { items: true, totals: true, address: true, payment: true, orderLink: true },
  statuses: ["SHIPPED"],
  channels: { inApp: true, whatsapp: true, telegram: false },
  recipients: { roles: ["OWNER"], userIds: [], phones: [], telegramChatIds: [] },
  windowMinutes: 5,
};

const logsPayload = [
  {
    id: "log-1",
    channel: "whatsapp",
    recipient: "201012345678",
    status: "FAILED",
    reason: "outside_24h_window",
    createdAt: "2026-11-29T10:00:00.000Z",
  },
  {
    id: "log-2",
    channel: "telegram",
    recipient: "-100123456",
    status: "SENT",
    reason: null,
    createdAt: "2026-11-29T09:00:00.000Z",
  },
];

function installApiMocks() {
  mockGet.mockImplementation(async (url: string) => {
    if (String(url).includes("/order-status-alerts/logs")) {
      return { data: { success: true, data: logsPayload } };
    }
    if (String(url).includes("/order-workflow/statuses")) {
      return {
        data: {
          success: true,
          data: [
            { code: "SHIPPED", name: "تم الشحن", color: "#6366F1", isTerminal: false },
          ],
        },
      };
    }
    return {
      data: {
        success: true,
        data: settingsPayload,
        meta: {
          statuses: [
            { code: "SHIPPED", name: "تم الشحن", color: "#6366F1", isTerminal: false },
            { code: "CANCELLED", name: "ملغي", color: "#EF4444", isTerminal: true },
          ],
          teamUsers: [],
          channelStatus: {
            inApp: { available: true },
            whatsapp: { available: true, phoneNumber: "201000000001" },
            telegram: { available: true, mode: "BOT" },
          },
        },
      },
    };
  });

  mockPut.mockImplementation(async (_url: string, body: any) => ({
    data: { success: true, data: { ...settingsPayload, ...body } },
  }));

  mockPost.mockResolvedValue({
    data: {
      success: true,
      data: {
        inApp: true,
        whatsapp: { success: true, reason: null },
        telegram: { success: false, reason: "no_telegram_chat_ids" },
      },
    },
  });
}

describe("StatusAlertsSettings — order forwarding sections", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    installApiMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders events, message content, and delivery log sections", async () => {
    render(<StatusAlertsSettings />);

    await waitFor(() => {
      expect(screen.getByText("الأحداث المُنبَّه عليها")).toBeInTheDocument();
    });
    expect(screen.getByText("محتوى رسالة الطلب الجديد")).toBeInTheDocument();
    expect(screen.getByText("آخر محاولات الإرسال")).toBeInTheDocument();
    expect(screen.getByTestId("event-new-order-toggle")).toHaveAttribute("aria-checked", "false");
    expect(await screen.findByText("واتساب", { selector: "span" })).toBeTruthy();
  });

  it("enables the new-order event and persists it", async () => {
    render(<StatusAlertsSettings />);

    const toggle = await screen.findByTestId("event-new-order-toggle");
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(mockPut).toHaveBeenCalledWith(
        "/order-status-alerts",
        expect.objectContaining({
          events: expect.objectContaining({ newOrder: true }),
          messageFields: expect.objectContaining({ items: true }),
        }),
      );
    });
  });

  it("hides the totals line from the preview when its field is toggled off", async () => {
    render(<StatusAlertsSettings />);

    const preview = await screen.findByTestId("new-order-message-preview");
    expect(preview.textContent).toContain("الإجمالي");

    fireEvent.click(screen.getByTestId("message-field-totals"));

    await waitFor(() => {
      expect(screen.getByTestId("new-order-message-preview").textContent).not.toContain("الإجمالي");
    });
    expect(mockPut).toHaveBeenCalledWith(
      "/order-status-alerts",
      expect.objectContaining({
        messageFields: expect.objectContaining({ totals: false }),
      }),
    );
  });

  it("shows delivery log rows with channel, recipient, and failure reason", async () => {
    render(<StatusAlertsSettings />);

    await waitFor(() => {
      expect(screen.getAllByTestId("order-alert-log-row")).toHaveLength(2);
    });
    expect(screen.getByText("201012345678")).toBeInTheDocument();
    expect(screen.getByText("-100123456")).toBeInTheDocument();
    expect(screen.getByText(/خارج نافذة 24 ساعة/)).toBeInTheDocument();
    expect(screen.getByText("تم الإرسال")).toBeInTheDocument();
  });

  it("sends a new-order sample when the dedicated test button is used", async () => {
    render(<StatusAlertsSettings />);

    fireEvent.click(await screen.findByTestId("test-new-order-alert-btn"));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/order-status-alerts/test",
        expect.objectContaining({
          event: "newOrder",
          events: expect.objectContaining({ newOrder: true }),
        }),
      );
    });
  });
});
