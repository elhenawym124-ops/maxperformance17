// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import ChannelRoutingPage from "../ChannelRoutingPage";

// Mock i18next
const mockLanguage = { current: "ar" };
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "aiHub.channelRouting.title": "توجيه القنوات",
        "aiHub.channelRouting.save": "حفظ",
        "aiHub.channelRouting.reset": "تراجع",
        "aiHub.channelRouting.retry": "إعادة المحاولة",
        "aiHub.channelRouting.agentPause": "إيقاف مؤقت",
        "aiHub.channelRouting.cardTitle": "القنوات",
        "aiHub.channelRouting.channel": "القناة",
        "aiHub.channelRouting.agent": "الوكيل",
        "aiHub.channelRouting.reply": "الرد",
        "aiHub.channelRouting.selectPlaceholder": "اختر وكيلاً...",
        "aiHub.channelRouting.noRouting": "بدون وكيل",
        "aiHub.channelRouting.autoReply": "رد تلقائي",
        "aiHub.channelRouting.emptyState": "لا يوجد وكيل مفعّل بعد",
        "aiHub.channelRouting.groupMessaging": "قنوات المحادثة",
        "aiHub.channelRouting.groupWorkspace": "قنوات مساحة العمل",
        "aiHub.channelRouting.channelSettings": "إعدادات القناة",
        "aiHub.channelRouting.modified": "تم التعديل",
        "aiHub.channelRouting.saved": "تم الحفظ",
      };
      return translations[key] || key;
    },
    i18n: {
      get language() {
        return mockLanguage.current;
      },
    },
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../../utils/tokenManager", () => ({
  default: {
    createAuthHeaders: () => ({ Authorization: "Bearer test-token" }),
  },
}));

vi.mock("../../../utils/urlHelper", () => ({
  buildApiUrl: (path: string) => `http://localhost:5000/api${path.startsWith("/") ? path : `/${path}`}`,
}));

describe("ChannelRoutingPage - Executive Assistant (Dashboard) Channel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLanguage.current = "ar";
  });

  afterEach(() => {
    cleanup();
  });

  const setupFetchMock = (agents: Array<Record<string, unknown>> = []) => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      const urlStr = String(url);
      if (urlStr.includes("/agent-manager/agents")) {
        return {
          ok: true,
          json: async () => ({ success: true, agents }),
        };
      }
      if (urlStr.includes("/agent-manager/auto-reply")) {
        return {
          ok: true,
          json: async () => ({ success: true, autoReplyEnabled: true }),
        };
      }
      if (urlStr.includes("/agent-manager/channel-reply")) {
        return {
          ok: true,
          json: async () => ({ success: true, channels: {} }),
        };
      }
      if (urlStr.includes("/agent-manager/pause")) {
        return {
          ok: true,
          json: async () => ({ success: true, paused: false, pauseReason: null }),
        };
      }
      if (urlStr.includes("/agent-manager/whatsapp-sessions")) {
        return {
          ok: true,
          json: async () => ({ success: true, sessions: [] }),
        };
      }
      if (urlStr.includes("/agent-manager/reply-policy")) {
        return {
          ok: true,
          json: async () => ({ success: true, channels: {} }),
        };
      }
      return {
        ok: true,
        json: async () => ({ success: true }),
      };
    }) as unknown as typeof fetch;
  };

  it("renders DASHBOARD row with Arabic label, description, and empty agent alert when no agent is assigned", async () => {
    mockLanguage.current = "ar";
    setupFetchMock([
      { id: "agent-1", name: "وكيل خدمة العملاء", role: "CUSTOMER_SUPPORT", status: "ACTIVE", allowedChannels: ["MESSENGER"], allowedTools: [] },
    ]);

    render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(screen.getByText("المساعد التنفيذي")).toBeInTheDocument();
    });

    expect(
      screen.getByText("الوكيل اللي بتربطه هنا هو نفسه اللي بيرد في المساعد التنفيذي (Ctrl+J)")
    ).toBeInTheDocument();

    expect(
      screen.getByText("مفيش وكيل متعيّن - الرد الافتراضي: المساعد التنفيذي لإدارة المتجر (كريم)")
    ).toBeInTheDocument();
  });

  it("does NOT show the empty agent alert when an agent is assigned to DASHBOARD", async () => {
    mockLanguage.current = "ar";
    setupFetchMock([
      {
        id: "agent-exec",
        name: "كريم التنفيذي",
        role: "EXECUTIVE",
        status: "ACTIVE",
        allowedChannels: ["DASHBOARD"],
        allowedTools: [],
      },
    ]);

    render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(screen.getByText("المساعد التنفيذي")).toBeInTheDocument();
    });

    expect(
      screen.getByText("الوكيل اللي بتربطه هنا هو نفسه اللي بيرد في المساعد التنفيذي (Ctrl+J)")
    ).toBeInTheDocument();

    expect(
      screen.queryByText("مفيش وكيل متعيّن - الرد الافتراضي: المساعد التنفيذي لإدارة المتجر (كريم)")
    ).not.toBeInTheDocument();
  });

  it("renders English label, description, and alert when language is en", async () => {
    mockLanguage.current = "en";
    setupFetchMock([
      { id: "agent-1", name: "Support Agent", role: "SUPPORT", status: "ACTIVE", allowedChannels: [], allowedTools: [] },
    ]);

    render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(screen.getByText("Executive assistant")).toBeInTheDocument();
    });

    expect(
      screen.getByText("The agent you link here is the one responding in Executive Assistant (Ctrl+J)")
    ).toBeInTheDocument();

    expect(
      screen.getByText("No agent assigned - Default responder: Executive Store Assistant (Karim)")
    ).toBeInTheDocument();
  });

  it("keeps all 8 channels in the surface", async () => {
    mockLanguage.current = "ar";
    setupFetchMock([]);

    const { container } = render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(container.querySelectorAll("[data-channel]").length).toBe(8);
    });

    expect(screen.getByText("ماسنجر")).toBeInTheDocument();
    expect(screen.getByText("واتساب")).toBeInTheDocument();
    expect(screen.getByText("انستغرام")).toBeInTheDocument();
    expect(screen.getByText("تيليجرام")).toBeInTheDocument();
    expect(screen.getByText("شات الموقع")).toBeInTheDocument();
    expect(screen.getByText("المساعد التنفيذي")).toBeInTheDocument();
    expect(screen.getByText("استوديو التسويق")).toBeInTheDocument();
    expect(screen.getByText("استوديو المخزون")).toBeInTheDocument();
  });

  it("verifies the exact sequence order of the 8 channels", async () => {
    mockLanguage.current = "ar";
    setupFetchMock([]);

    const { container } = render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(container.querySelectorAll("[data-channel]").length).toBe(8);
    });

    const order = Array.from(container.querySelectorAll("[data-channel]")).map((row) =>
      row.getAttribute("data-channel")
    );

    expect(order).toEqual([
      "MESSENGER",
      "WHATSAPP",
      "INSTAGRAM",
      "TELEGRAM",
      "WEB_CHAT",
      "DASHBOARD",
      "MARKETING_STUDIO",
      "INVENTORY_STUDIO",
    ]);
  });

  it("shows the WhatsApp channel as a group with one row per connected number", async () => {
    mockLanguage.current = "ar";
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      const urlStr = String(url);
      if (urlStr.includes("/agent-manager/whatsapp-sessions")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            sessions: [
              { id: "s1", name: "01028656808", phoneNumber: "201028656808", status: "CONNECTED", agentId: null, autoReply: true, aiEnabled: true, isDefault: true },
            ],
          }),
        };
      }
      if (urlStr.includes("/agent-manager/agents")) {
        return { ok: true, json: async () => ({ success: true, agents: [] }) };
      }
      if (urlStr.includes("/agent-manager/pause")) {
        return { ok: true, json: async () => ({ success: true, paused: false, pauseReason: null }) };
      }
      if (urlStr.includes("/agent-manager/channel-reply")) {
        return { ok: true, json: async () => ({ success: true, channels: {} }) };
      }
      return { ok: true, json: async () => ({ success: true }) };
    }) as unknown as typeof fetch;

    const { container } = render(<ChannelRoutingPage />);

    await waitFor(() => {
      expect(container.querySelectorAll("[data-session]").length).toBe(1);
    });

    // The channel-level row is replaced by a group header, the number is printed once.
    expect(container.querySelector('[data-channel="WHATSAPP"]')).toHaveAttribute("data-group", "true");
    expect(screen.getAllByText("201028656808").length).toBe(1);
    expect(screen.getByText("متصل")).toBeInTheDocument();
  });
});
