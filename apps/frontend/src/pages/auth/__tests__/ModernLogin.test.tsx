// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import ModernLogin from "../ModernLogin";

const fetchMock = vi.fn();
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ login: vi.fn(), isAuthenticated: false, isLoading: false, user: null }),
}));

describe("ModernLogin signup link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  });

  it.each([
    ["a normal browser", false],
    ["the MaxP Android app", true],
  ])("shows the signup link in %s", (_name, native) => {
    if (native) {
      (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    }
    render(<MemoryRouter><ModernLogin /></MemoryRouter>);

    expect(screen.getByText("إنشاء حساب جديد").getAttribute("href")).toBe("/auth/register");
    // Google refuses to sign people in inside the app, so it is offered in the browser only
    expect(fetchMock).toHaveBeenCalledTimes(native ? 0 : 1);
  });
});
