// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mockT = (
  key: string,
  fallback?: string | object,
  opts?: Record<string, unknown>,
) => {
  let text = typeof fallback === "string" ? fallback : key;
  if (opts && typeof text === "string") {
    for (const [k, v] of Object.entries(opts)) {
      text = text.replace(new RegExp(`{{${k}}}`, "g"), String(v));
    }
  }
  return text;
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("../types", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, tryApiFetch: apiMock };
});

import AgentChannelsTab from "../AgentChannelsTab";

// jsdom ships no PointerEvent; Base UI's Switch reads it on click.
if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  class PointerEventPolyfill extends MouseEvent {}
  Object.defineProperty(window, "PointerEvent", {
    writable: true,
    value: PointerEventPolyfill,
  });
  Object.defineProperty(globalThis, "PointerEvent", {
    writable: true,
    value: PointerEventPolyfill,
  });
}

const profile = {
  success: true,
  agent: {
    id: "a1",
    name: "كريم",
    role: "STORE_MANAGER",
    icon: "🤖",
    description: "",
    model: "deepseek-flash",
    status: "ACTIVE",
    templateSlug: "store-manager-agent",
    channels: ["whatsapp", "storefront"],
    config: {},
  },
  files: { "SOUL.md": "", "AGENTS.md": "", "TOOLS.md": "", "PERSONA.md": "" },
  allowedTools: [],
  skills: [],
  skillIds: [],
} as never;

const renderTab = (onSaved = vi.fn()) =>
  render(
    <MemoryRouter>
      <AgentChannelsTab
        profile={profile}
        agentId="a1"
        companyId="c1"
        onSaved={onSaved}
      />
    </MemoryRouter>,
  );

const lastPutBody = () => {
  const call = apiMock.mock.calls.find(
    ([path, init]) =>
      path === "/agent-manager/agents/a1" &&
      (init as RequestInit | undefined)?.method === "PUT",
  );
  expect(call).toBeTruthy();
  return JSON.parse(String((call?.[1] as RequestInit).body)) as {
    allowedChannels: string[];
  };
};

describe("AgentChannelsTab", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "PUT") return { success: true };
      if (path.startsWith("/companies/")) {
        return { data: { users: [{ phone: "01000000000", role: "OWNER" }] } };
      }
      if (path.startsWith("/agent-manager/agents")) {
        return {
          agents: [
            { id: "a1", name: "كريم", allowedChannels: ["whatsapp"] },
            { id: "a2", name: "زياد", allowedChannels: ["messenger"] },
          ],
        };
      }
      return null;
    });
  });

  afterEach(() => cleanup());

  test("saves the manager WhatsApp channel and keeps unknown channels", async () => {
    const onSaved = vi.fn();
    renderTab(onSaved);

    fireEvent.click(
      screen.getByRole("switch", { name: "واتساب المدير" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /حفظ/ }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = lastPutBody();
    expect(body.allowedChannels).toEqual(
      expect.arrayContaining(["whatsapp", "whatsapp_admin", "storefront"]),
    );
  });

  test("asks before taking a channel owned by another agent", async () => {
    renderTab();

    // Owners load asynchronously — the channel must read as taken first.
    await screen.findByText(/عند زياد/);
    fireEvent.click(screen.getByRole("switch", { name: "ماسنجر" }));

    expect(
      await screen.findByText("القناة مسجلة على وكيل آخر"),
    ).toBeInTheDocument();
    expect(apiMock).not.toHaveBeenCalledWith(
      "/agent-manager/agents/a1",
      expect.objectContaining({ method: "PUT" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "انقلها هنا" }));
    fireEvent.click(screen.getByRole("button", { name: /حفظ/ }));

    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith(
        "/agent-manager/agents/a1",
        expect.objectContaining({ method: "PUT" }),
      ),
    );
    expect(lastPutBody().allowedChannels).toEqual(
      expect.arrayContaining(["messenger"]),
    );
  });
});
