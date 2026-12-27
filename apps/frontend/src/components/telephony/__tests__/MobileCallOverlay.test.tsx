import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileCallOverlay } from "../MobileCallOverlay";

const native = vi.hoisted(() => vi.fn());
vi.mock("../../../config/environment", () => ({ isCapacitorNative: native }));
vi.mock("../../../services/telephonyService", () => ({ MaxPTelephony: { dialCustomer: vi.fn() } }));

const listeners = new Set<() => void>();
const addListener = (_event: string, run: () => void) => {
  listeners.add(run);
  return Promise.resolve({ remove: () => listeners.delete(run) });
};
const callCoversTheApp = () => act(() => listeners.forEach((run) => run()));

describe("MobileCallOverlay", () => {
  beforeEach(() => {
    (window as any).Capacitor = { Plugins: { App: { addListener } } };
  });
  afterEach(() => {
    cleanup();
    delete (window as any).Capacitor;
    listeners.clear();
  });
  const dial = () => {
    render(<MobileCallOverlay />);
    act(() => {
      window.dispatchEvent(new CustomEvent("telephony:incoming_dial", { detail: { sessionId: "s", orderId: "o", customerPhone: "010" } }));
    });
  };

  it("closes once the phone's call screen covers the app", () => {
    native.mockReturnValue(true);
    dial();
    expect(screen.getByText("010")).toBeTruthy();
    callCoversTheApp();
    expect(screen.queryByText("010")).toBeNull();
  });

  it("stays in a browser, where the number still has to be tapped", () => {
    native.mockReturnValue(false);
    dial();
    callCoversTheApp();
    expect(screen.getByText("010")).toBeTruthy();
  });
});
