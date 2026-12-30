// @vitest-environment jsdom
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StorefrontSettingsProvider, useStorefrontSettings } from "../StorefrontSettingsProvider";

const update = vi.fn(async (data: unknown) => ({ data: { gtmEnabled: false, walletPaymentSettings: {}, ...(data as object) } }));
vi.mock("../../services/storefrontSettingsService", () => ({
  storefrontSettingsService: {
    getSettings: async () => ({ data: { gtmEnabled: false, walletPaymentSettings: {} } }),
    updateSettings: (data: unknown) => update(data),
  },
}));

it("sends only what was changed, once", async () => {
  const { result } = renderHook(() => useStorefrontSettings(), { wrapper: StorefrontSettingsProvider });
  await waitFor(() => expect(result.current.settings).not.toBeNull());
  await act(() => result.current.handleSave());
  expect(update).not.toHaveBeenCalled();
  act(() => result.current.updateSetting("gtmEnabled", true));
  await act(() => result.current.handleSave());
  expect(update.mock.calls).toEqual([[{ gtmEnabled: true }]]);
  expect(result.current.settings).toMatchObject({ gtmEnabled: true });
  await act(() => result.current.handleSave());
  expect(update).toHaveBeenCalledTimes(1);
});

it("cancels only what was not saved", async () => {
  update.mockClear();
  const { result } = renderHook(() => useStorefrontSettings(), { wrapper: StorefrontSettingsProvider });
  await waitFor(() => expect(result.current.settings).not.toBeNull());
  act(() => result.current.updateSetting("gtmEnabled", true));
  await act(() => result.current.handleSave());
  act(() => result.current.updateSetting("gtmContainerId", "GTM-X"));
  act(() => result.current.handleReset());
  expect(result.current.settings).toEqual({ gtmEnabled: true, walletPaymentSettings: {} });
  await act(() => result.current.handleSave());
  expect(update).toHaveBeenCalledTimes(1);
});
