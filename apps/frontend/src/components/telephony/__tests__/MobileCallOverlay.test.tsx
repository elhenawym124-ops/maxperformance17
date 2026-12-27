import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileCallOverlay } from "../MobileCallOverlay";

const native = vi.hoisted(() => vi.fn());
vi.mock("../../../config/environment", () => ({ isCapacitorNative: native }));
vi.mock("../../../services/telephonyService", () => ({ MaxPTelephony: { dialCustomer: vi.fn() } }));

const cover = (state: "hidden" | "visible") =>
  act(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  });

describe("MobileCallOverlay", () => {
  beforeEach(() => {
    render(<MobileCallOverlay />);
  });
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(document, "visibilityState");
  });
  const dial = () =>
    act(() => {
      window.dispatchEvent(new CustomEvent("telephony:incoming_dial", { detail: { sessionId: "s", orderId: "o", customerPhone: "010" } }));
    });

  it("closes once the phone's call screen covers the app", () => {
    native.mockReturnValue(true);
    dial();
    expect(screen.getByText("010")).toBeTruthy();
    cover("hidden");
    cover("visible");
    expect(screen.queryByText("010")).toBeNull();
  });

  it("stays in a browser, where the number still has to be tapped", () => {
    native.mockReturnValue(false);
    dial();
    cover("hidden");
    cover("visible");
    expect(screen.getByText("010")).toBeTruthy();
  });
});
