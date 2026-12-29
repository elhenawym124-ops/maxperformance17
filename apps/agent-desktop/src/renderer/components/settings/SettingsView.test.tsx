import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@shared/contract";
import type { AppState } from "@/hooks/useAppState";
import type { UpdaterState } from "@/hooks/useUpdater";
import { SettingsView } from "./SettingsView";

const idleUpdater = { stage: "idle", checking: false } as UpdaterState;

it("saves a new shortcut with a mouse click", async () => {
  Object.assign(window, { electronAPI: { app: { getPlatform: async () => "test" } } });
  const updateSettings = vi.fn(async () => {});
  const app = { settings: DEFAULT_SETTINGS, user: null, branding: null, version: "0", updateSettings } as unknown as AppState;
  render(<SettingsView app={app} updater={idleUpdater} section="general" onSectionChange={() => {}} onOpenWhatsNew={() => {}} />);

  const field = screen.getByLabelText("اختصار السؤال السريع");
  await userEvent.clear(field);
  await userEvent.type(field, "Ctrl+Shift+M");
  await userEvent.click(screen.getByRole("button", { name: "حفظ" }));
  expect(updateSettings).toHaveBeenCalledWith({ globalShortcut: "Ctrl+Shift+M" });
});

it("says a local server was added only when the user allowed it", async () => {
  Object.assign(window, { electronAPI: { app: { getPlatform: async () => "test" } } });
  const success = vi.spyOn(toast, "success");
  const updateSettings = vi.fn(async () => false);
  const app = { settings: DEFAULT_SETTINGS, user: null, branding: null, version: "0", updateSettings } as unknown as AppState;
  render(<SettingsView app={app} updater={idleUpdater} section="local-servers" onSectionChange={() => {}} onOpenWhatsNew={() => {}} />);

  const name = screen.getByPlaceholderText("الاسم (مثلًا: ERP)");
  await userEvent.type(name, "مخزن");
  await userEvent.click(screen.getByRole("button", { name: "إضافة خادم محلي" }));
  expect(updateSettings).toHaveBeenCalledOnce();
  expect(success).not.toHaveBeenCalled();
  expect(name).toHaveValue("مخزن");

  updateSettings.mockResolvedValue(true);
  await userEvent.click(screen.getByRole("button", { name: "إضافة خادم محلي" }));
  expect(success).toHaveBeenCalledOnce();
  expect(name).toHaveValue("");
});

it("opens the error log from the about section", async () => {
  const showLog = vi.fn(async () => ({ success: true }));
  Object.assign(window, { electronAPI: { app: { getPlatform: async () => "test", showLog } } });
  const app = { settings: DEFAULT_SETTINGS, user: null, branding: null, version: "0", updateSettings: vi.fn() } as unknown as AppState;
  render(<SettingsView app={app} updater={idleUpdater} section="about" onSectionChange={() => {}} onOpenWhatsNew={() => {}} />);

  await userEvent.click(screen.getByRole("button", { name: "فتح الملف" }));
  expect(showLog).toHaveBeenCalledOnce();
});

it("switches sections via the side nav and renders only the active section", async () => {
  Object.assign(window, { electronAPI: { app: { getPlatform: async () => "test" } } });
  const onSectionChange = vi.fn();
  const app = { settings: DEFAULT_SETTINGS, user: null, branding: null, version: "0", updateSettings: vi.fn() } as unknown as AppState;
  const { rerender } = render(
    <SettingsView app={app} updater={idleUpdater} section="account" onSectionChange={onSectionChange} onOpenWhatsNew={() => {}} />,
  );

  await userEvent.click(screen.getByRole("button", { name: "التحديثات" }));
  expect(onSectionChange).toHaveBeenCalledWith("updates");

  rerender(
    <SettingsView app={app} updater={idleUpdater} section="updates" onSectionChange={onSectionChange} onOpenWhatsNew={() => {}} />,
  );
  expect(screen.getByRole("button", { name: "فحص الآن" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "تسجيل الخروج" })).toBeNull();
});
