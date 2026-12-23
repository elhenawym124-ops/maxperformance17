import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@shared/contract";
import type { AppState } from "@/hooks/useAppState";
import type { UpdaterState } from "@/hooks/useUpdater";
import { SettingsDialog } from "./SettingsDialog";

it("saves a new shortcut with a mouse click", async () => {
  Object.assign(window, { electronAPI: { app: { getPlatform: async () => "test" } } });
  const updateSettings = vi.fn(async () => {});
  const app = { settings: DEFAULT_SETTINGS, user: null, branding: null, version: "0", updateSettings } as unknown as AppState;
  render(<SettingsDialog open onClose={() => {}} app={app} updater={{ stage: "idle", checking: false } as UpdaterState} />);

  const field = screen.getByLabelText("اختصار الإظهار السريع");
  await userEvent.clear(field);
  await userEvent.type(field, "Ctrl+Shift+M");
  await userEvent.click(screen.getByRole("button", { name: "حفظ" }));
  expect(updateSettings).toHaveBeenCalledWith({ globalShortcut: "Ctrl+Shift+M" });
});
