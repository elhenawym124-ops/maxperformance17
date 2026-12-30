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
