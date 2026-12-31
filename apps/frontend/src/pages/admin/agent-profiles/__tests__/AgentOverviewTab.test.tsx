// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import AgentOverviewTab from "../AgentOverviewTab";
import { AgentProfilesSidebar } from "../AgentProfilesSidebar";

const mockT = (key: string, fallback?: string | object, opts?: Record<string, unknown>) => {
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

const profile = {
  success: true,
  agent: {
    id: "a1",
    name: "ياسمين",
    role: "SUPPORT",
    category: "support",
    icon: "🤖",
    description: "",
    model: "deepseek-flash",
    status: "ACTIVE",
    templateSlug: "whatsapp-support-agent",
    channels: ["whatsapp", "facebook"],
    config: { soul_tone: "friendly", reasoning_effort: "low", soul_escalation: "لمدير المتجر" },
  },
  files: { "SOUL.md": "x", "AGENTS.md": "rules", "TOOLS.md": "", "PERSONA.md": "" },
  allowedTools: ["t1", "t2", "t3"],
  skills: [{ id: "s1", requiresHumanApproval: true } as never],
  skillIds: ["s1"],
  template: { slug: "whatsapp-support-agent", version: "1.8.0", allowedTools: ["t1", "t2", "t3", "t4"], allowedSkills: ["s1"] },
  update: {
    available: true,
    templateVersion: "1.8.0",
    instanceVersion: "1.0.7",
    addedTools: ["t4"],
    removedTools: [],
    addedSkills: [],
    removedSkills: [],
  },
  guardrails: { requireExplicitConfirmation: true },
  personaIsCustom: false,
  modelPolicy: null,
} as never;

describe("AgentOverviewTab — anatomy sheet", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => cleanup());

  test("renders the seven pillars with instance-truth numbers", () => {
    render(
      <MemoryRouter>
        <AgentOverviewTab profile={profile} onNavigate={() => {}} />
      </MemoryRouter>,
    );

    for (const label of ["الهوية", "مستوى التفكير", "القدرات", "قواعد الرد", "الحدود", "القنوات", "التصعيد"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByText(/deepseek/i)).not.toBeInTheDocument();
    expect(screen.getByText("سريع وموجز")).toBeInTheDocument();

    // Instance truth: 3 tools · 1 skill — not the template's 4. The approval
    // word comes from the agent's own policy, not from skill flags.
    const capabilities = screen.getAllByText(
      (_, el) => el?.textContent === "3 أداة · 1 مهارة · موافقة قبل التنفيذ",
    );
    expect(capabilities.length).toBeGreaterThan(0);
    expect(screen.getByText("واتساب · فيسبوك")).toBeInTheDocument();
    expect(screen.getByText("موافقة قبل القرارات الحساسة")).toBeInTheDocument();
    expect(screen.getByText("لمدير المتجر")).toBeInTheDocument();
  });

  test("readiness chips state the instance truth instead of the empty fallback", () => {
    render(
      <MemoryRouter>
        <AgentOverviewTab profile={profile} onNavigate={() => {}} />
      </MemoryRouter>,
    );

    // 3 tools · 1 skill · 2 channels — a ready agent must never read as empty
    expect(screen.getByText("3 أداة جاهزة")).toBeInTheDocument();
    expect(screen.getByText("1 مهارة جاهزة")).toBeInTheDocument();
    expect(screen.getByText("2 قناة مربوطة")).toBeInTheDocument();
    expect(screen.queryByText("بدون أدوات")).not.toBeInTheDocument();
    expect(screen.queryByText("بدون مهارات")).not.toBeInTheDocument();
    // The pending template update is the banner's job — it must not repeat here
    expect(screen.queryByText("تحديث القالب متاح")).not.toBeInTheDocument();
  });

  test("prefers runtimeTools count over stale allowedTools snapshot when provided", () => {
    const runtimeProfile = {
      ...(profile as unknown as Record<string, unknown>),
      runtimeTools: ["t1", "t2", "t3", "t4", "t5", "t6"],
    } as never;

    render(
      <MemoryRouter>
        <AgentOverviewTab profile={runtimeProfile} onNavigate={() => {}} />
      </MemoryRouter>,
    );

    const capabilities = screen.getAllByText(
      (_, el) => el?.textContent === "6 أداة · 1 مهارة · موافقة قبل التنفيذ",
    );
    expect(capabilities.length).toBeGreaterThan(0);
    expect(screen.getByText("6 أداة جاهزة")).toBeInTheDocument();
  });
});

describe("AgentProfilesSidebar — conversations only", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => cleanup());

  const baseSidebarProps = {
    profile,
    onOpenChat: () => {},
    chatNav: null,
  };

  test("does not render the agent team list above the conversations", () => {
    render(
      <MemoryRouter>
        <AgentProfilesSidebar {...baseSidebarProps} />
      </MemoryRouter>,
    );
    const aside = document.querySelector("aside") as HTMLElement;
    expect(aside?.className).toContain("w-64");
    expect(within(aside).queryByText("فريق الايجنت")).not.toBeInTheDocument();
    expect(within(aside).queryByPlaceholderText("بحث...")).not.toBeInTheDocument();
    expect(within(aside).getByText("محادثة جديدة")).toBeInTheDocument();
    expect(within(aside).getByText("المحادثات")).toBeInTheDocument();
  });

  test("collapsed rail keeps the new chat action without agent avatars", () => {
    render(
      <MemoryRouter>
        <AgentProfilesSidebar
          {...baseSidebarProps}
          collapsed
          onToggleCollapsed={() => {}}
        />
      </MemoryRouter>,
    );
    const aside = document.querySelector("aside") as HTMLElement;
    expect(aside?.className).toContain("w-14");
    expect(aside?.className).not.toContain("w-64");
    expect(within(aside).getByRole("button", { name: "محادثة جديدة" })).toBeInTheDocument();
    expect(within(aside).queryByText("ياسمين")).not.toBeInTheDocument();
  });
});
