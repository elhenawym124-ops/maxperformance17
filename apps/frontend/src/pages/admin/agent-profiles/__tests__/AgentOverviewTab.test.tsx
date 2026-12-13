// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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

const agents = [
  { id: "a1", name: "ياسمين", role: "SUPPORT", category: "support", status: "ACTIVE" },
  { id: "a2", name: "زياد", role: "MEDIA_BUYER", category: "marketing", status: "ACTIVE" },
  { id: "a3", name: "أكرم", role: "PRODUCT_CREATOR", category: "operations", status: "ACTIVE" },
] as never;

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

    for (const label of ["الهوية", "العقل", "القدرات", "قواعد الرد", "الحدود", "القنوات", "التصعيد"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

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
});

describe("AgentProfilesSidebar — category grouping", () => {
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
    agents,
    filteredAgents: agents,
    agentsLoading: false,
    selectedId: "a1",
    onSelectAgent: () => {},
    searchQuery: "",
    onSearchChange: () => {},
    agentsListTab: "active" as const,
    onTabChange: () => {},
    onOpenCreate: () => {},
    setTab: () => {},
  };

  test("collapsed rail frees the content width and still selects agents", () => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <AgentProfilesSidebar
          {...baseSidebarProps}
          collapsed
          onToggleCollapsed={() => {}}
          onSelectAgent={onSelect}
        />
      </MemoryRouter>,
    );
    const aside = document.querySelector("aside");
    expect(aside?.className).toContain("w-14");
    expect(aside?.className).not.toContain("w-64");
    // Initials avatars stay clickable; role codes are never shown
    expect(screen.queryByText("SUPPORT")).not.toBeInTheDocument();
    const yasmine = screen.getByTitle("ياسمين · دعم فني");
    yasmine.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("a1");
  });

  test("groups agents under Arabic category headers in manifest order", () => {
    render(
      <MemoryRouter>
        <AgentProfilesSidebar
          agents={agents}
          filteredAgents={agents}
          agentsLoading={false}
          selectedId="a1"
          onSelectAgent={() => {}}
          searchQuery=""
          onSearchChange={() => {}}
          agentsListTab="active"
          onTabChange={() => {}}
          onOpenCreate={() => {}}
          setTab={() => {}}
        />
      </MemoryRouter>,
    );

    const headers = screen.getAllByText(/خدمة العملاء|التسويق والإعلانات|الطلبات والشحن والمخزون/);
    expect(headers.length).toBeGreaterThanOrEqual(3);
    // Arabic role labels instead of codes
    expect(screen.getByText("دعم فني")).toBeInTheDocument();
    expect(screen.queryByText("SUPPORT")).not.toBeInTheDocument();
  });
});
