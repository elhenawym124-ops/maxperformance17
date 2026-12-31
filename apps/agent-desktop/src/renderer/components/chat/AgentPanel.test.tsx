import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { AgentRecord } from "@shared/contract";
import { AgentPanel } from "./AgentPanel";

vi.mock("@/components/schedules/useSchedules", () => ({
  scheduleKey: () => "k",
  useSchedules: () => ({ schedules: [], saving: null, setEnabled: vi.fn() }),
}));

const instructions = vi.fn();
const saveFiles = vi.fn(async () => ({ success: true }));
const files = { SOUL: "أنا ندى", AGENTS: "نسّق", TOOLS: "أدوات", PERSONA: "المتجر" };

const panel = (id: string) => (
  <AgentPanel agent={{ id, name: id } as AgentRecord} name={id} job="مبيعات" mood="ready" onOpenSchedules={() => {}}>
    <span />
  </AgentPanel>
);
const open = () => userEvent.click(screen.getByRole("button", { name: /تعديل ملفات التعليمات/ }));
const save = () => screen.getByRole("button", { name: "حفظ التعليمات" });

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(window, { electronAPI: { agents: { instructions, saveFiles }, control: {} } });
});

it("never saves instructions that did not load, and loads them on a retry", async () => {
  instructions.mockResolvedValueOnce({ success: false, error: "الخادم لا يستجيب" });
  render(panel("ندى"));
  await open();
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذر تحميل ملفات التعليمات");
  expect(save()).toBeDisabled();
  expect(screen.queryByRole("textbox")).toBeNull();

  instructions.mockResolvedValueOnce({ success: true, files });
  await userEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("أنا ندى"));
  await userEvent.click(save());
  expect(saveFiles).toHaveBeenCalledWith("ندى", expect.objectContaining({ files: expect.objectContaining({ "SOUL.md": "أنا ندى" }) }));
});

it("does not put one agent's instructions on another", async () => {
  let answer: (value: unknown) => void = () => {};
  instructions.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  const view = render(panel("ندى"));
  await open();
  instructions.mockResolvedValueOnce({ success: false, error: "x" });
  view.rerender(panel("كريم"));
  await userEvent.click(screen.getByRole("button", { name: "إلغاء" }));
  await open();
  answer({ success: true, files });
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(save()).toBeDisabled();
});

it("shows Full Permissions switch in AgentPanel, opens dialog to enable, and turns off with one click", async () => {
  const listAutomatic = vi.fn().mockResolvedValue({
    success: true,
    policies: [{ id: "pol-full-1", companyId: "c1", agentId: "ندى", tool: "*", dailyLimit: null, allowAllTools: true, enabled: true }],
    rules: [],
    missing: [],
  });
  const toggleTrustPolicy = vi.fn().mockResolvedValue({ success: true });
  const createTrustPolicy = vi.fn().mockResolvedValue({
    success: true,
    policy: { id: "pol-full-2", companyId: "c1", agentId: "ندى", tool: "*", dailyLimit: null, allowAllTools: false, enabled: true },
  });
  Object.assign(window, {
    electronAPI: {
      agents: { instructions, saveFiles },
      control: { listAutomatic, toggleTrustPolicy, createTrustPolicy },
    },
  });

  render(panel("ندى"));
  const toggle = await screen.findByRole("switch", { name: "إيقاف كامل الصلاحيات لـ ندى" });
  expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(screen.getByText("مفعّل بلا استثناء")).toBeInTheDocument();

  await userEvent.click(toggle);
  await waitFor(() => expect(toggleTrustPolicy).toHaveBeenCalledWith("pol-full-1", false));
  const enableToggle = await screen.findByRole("switch", { name: "تفعيل كامل الصلاحيات لـ ندى" });
  await userEvent.click(enableToggle);
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "تفعيل كامل الصلاحيات" }));
  await waitFor(() =>
    expect(createTrustPolicy).toHaveBeenCalledWith(
      { tool: "*", agentId: "ندى", allowAllTools: false, unlimitedDaily: true, dailyLimit: null },
      undefined,
    ),
  );
});

it("loads and saves split customer/manager reasoning and DeepSeek V4 performance settings", async () => {
  const runtimeConfig = vi.fn().mockResolvedValue({
    success: true,
    model: "deepseek-flash",
    config: { soul_tone: "friendly" },
    modelPolicy: {
      customer_reasoning_effort: "low",
      manager_reasoning_effort: "medium",
      parallel_tool_calls: true,
      tool_loading_mode: "auto",
      visual_match_vision: true,
      auto_flag_unbacked_promise: true,
    },
  });
  Object.assign(window, {
    electronAPI: {
      agents: { instructions, runtimeConfig, saveFiles },
      control: {},
    },
  });

  render(panel("ياسمين"));
  await userEvent.click(screen.getByRole("button", { name: /إعدادات الذكاء والتفكير/ }));
  const customerSelect = await screen.findByLabelText("تفكير قنوات العملاء");
  const managerSelect = screen.getByLabelText("تفكير شات المدير");
  expect(customerSelect).toHaveValue("low");
  expect(managerSelect).toHaveValue("medium");

  await userEvent.selectOptions(customerSelect, "medium");
  await userEvent.selectOptions(managerSelect, "high");
  await userEvent.click(screen.getByRole("button", { name: "حفظ الإعدادات" }));

  await waitFor(() =>
    expect(saveFiles).toHaveBeenCalledWith(
      "ياسمين",
      expect.objectContaining({
        config: expect.objectContaining({
          soul_tone: "friendly",
          customer_reasoning_effort: "medium",
          manager_reasoning_effort: "high",
          parallel_tool_calls: true,
          tool_loading_mode: "auto",
          visual_match_vision: true,
          auto_flag_unbacked_promise: true,
        }),
      }),
    ),
  );
});

it("collapses known auto-reply channels, hides unknown channel keys, and omits raw model & duplicate credits", async () => {
  const getChannels = vi.fn().mockResolvedValue({
    success: true,
    channels: {
      whatsapp: true,
      messenger: false,
      instagram: true,
      internal_unmapped_channel: true,
    },
  });
  Object.assign(window, {
    electronAPI: {
      agents: { instructions, saveFiles },
      control: { getChannels },
    },
  });

  render(
    <AgentPanel
      agent={{ id: "a-omar", name: "عمر", model: "deepseek-v4.1-flash" } as AgentRecord}
      name="عمر"
      job="القائد التنفيذي الشامل"
      mood="ready"
      onOpenSchedules={() => {}}
    >
      <span />
    </AgentPanel>,
  );

  // Raw model slug and duplicate credits card are removed
  expect(screen.queryByText(/deepseek-v4\.1-flash/i)).toBeNull();
  expect(screen.queryByText("رصيد الذكاء الاصطناعي")).toBeNull();

  // Known channels collapsed behind a single row showing 2/3 (unknown key excluded)
  const channelsToggle = await screen.findByRole("button", { name: /قنوات الرد الآلي/ });
  expect(channelsToggle).toHaveAttribute("aria-expanded", "false");
  expect(channelsToggle).toHaveTextContent("2/3");
  expect(screen.queryByText("واتساب")).toBeNull();

  await userEvent.click(channelsToggle);
  expect(screen.getByText("واتساب")).toBeInTheDocument();
  expect(screen.getByText("ماسنجر")).toBeInTheDocument();
  expect(screen.getByText("إنستجرام")).toBeInTheDocument();
  expect(screen.queryByText("قناة أخرى")).toBeNull();
});

it("opens guided Arabic instructions mode with quick chips and MERCHANT_RULES.md support, and collapses advanced AI perf controls", async () => {
  instructions.mockResolvedValueOnce({
    success: true,
    files: { ...files, MERCHANT_RULES: "- لا خصومات بدون اعتماد" },
  });
  const runtimeConfig = vi.fn().mockResolvedValue({
    success: true,
    config: { customer_reasoning_effort: "low", manager_reasoning_effort: "high" },
    modelPolicy: null,
  });
  Object.assign(window, {
    electronAPI: {
      agents: { instructions, runtimeConfig, saveFiles },
      control: {},
    },
  });

  render(panel("ندى"));
  await open();
  expect(await screen.findByRole("tab", { name: "تعديل مبسّط" })).toHaveAttribute("aria-selected", "true");
  await userEvent.click(screen.getByRole("tab", { name: "قواعد متجرك الخاصة" }));
  expect(screen.getByRole("textbox")).toHaveValue("- لا خصومات بدون اعتماد");
  await userEvent.click(screen.getByRole("button", { name: /لا تعد العميل بخصم/ }));
  await userEvent.click(save());

  await waitFor(() =>
    expect(saveFiles).toHaveBeenCalledWith(
      "ندى",
      expect.objectContaining({
        files: expect.objectContaining({
          "MERCHANT_RULES.md": expect.stringContaining("لا تعد العميل بخصم"),
        }),
      }),
    ),
  );

  // AI settings hides technical controls until "إعدادات الأداء المتقدمة" is expanded
  await userEvent.click(screen.getByRole("button", { name: /إعدادات الذكاء والتفكير/ }));
  await screen.findByLabelText("تفكير قنوات العملاء");
  expect(screen.queryByLabelText("وضع تحميل الأدوات")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /إعدادات الأداء المتقدمة/ }));
  expect(screen.getByLabelText("وضع تحميل الأدوات")).toBeInTheDocument();
});
