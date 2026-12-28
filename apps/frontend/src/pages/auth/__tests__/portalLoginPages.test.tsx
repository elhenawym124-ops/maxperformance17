// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import ClientLoginPage from "../ClientLoginPage";
import ParentLoginPage from "../ParentLoginPage";
import WholesaleLoginPage from "../WholesaleLoginPage";

const login = vi.fn();
const post = vi.fn();

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ login, isAuthenticated: false, isLoading: false, user: null }),
}));
vi.mock("../../../hooks/useCompanyBranding", () => ({
  useCompanyBranding: () => ({ logo: null, name: "شركة الشحن", accent: "", loading: false }),
}));
vi.mock("../../../services/apiClient", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: { data: { hasPassword: false } } }), post: (...args: unknown[]) => post(...args) },
}));
vi.mock("../../../storefront/components/TikTokLoginButton", () => ({ default: () => null }));

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;
const open = (page: React.ReactElement, at: string) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      {page}
      <Where />
    </MemoryRouter>,
  );
const fill = (id: string, value: string) =>
  fireEvent.change(document.getElementById(id)!, { target: { value } });

describe("portal sign-in pages", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("takes a shipping client to the client portal, with none of the staff options", async () => {
    login.mockResolvedValue({ id: "u1", role: "SHIPPING_CLIENT", companyId: "c1" });
    open(<ClientLoginPage />, "/client-portal/login");

    expect(screen.getByText("بوابة العميل", { selector: "h2" })).toBeTruthy();
    expect(screen.queryByText("إنشاء حساب جديد")).toBeNull();
    // A relative link would open the company's store on its own address
    expect(screen.getByText("نسيت كلمة المرور؟").getAttribute("href")).toBe("https://maxp.online/auth/forgot-password");

    fill("email", "client@example.test");
    fill("password", "secret");
    fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/client-portal/shipping"), { timeout: 2500 });
  });

  // The parent app opens on this page every time
  it("takes a parent who is still signed in straight to the portal", async () => {
    const token = (exp: number) => `a.${btoa(JSON.stringify({ companyId: "c1", exp }))}.c`;
    localStorage.setItem("parentToken", token(Date.now() / 1000 + 600));
    open(<ParentLoginPage />, "/parent/login");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/parent/dashboard"));

    cleanup();
    localStorage.setItem("parentToken", token(Date.now() / 1000 - 600));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    open(<ParentLoginPage />, "/parent/login");
    fireEvent.change(document.querySelector("input[name=email]")!, { target: { value: "p@example.test" } });
    fireEvent.change(document.querySelector("input[name=password]")!, { target: { value: "secret" } });
    fireEvent.submit(document.querySelector("form")!);
    expect(await screen.findByText(/تأكد من الإنترنت/)).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/parent/login");
    vi.unstubAllGlobals();
  });

  it("takes a distributor to the wholesale orders", async () => {
    localStorage.setItem("storefront_companyId", "c1");
    post.mockResolvedValue({ data: { success: true, data: { token: "a.e30.c" } } });
    open(<WholesaleLoginPage />, "/wholesale-portal/login");

    expect(screen.getByText("بوابة الموزع", { selector: "h2" })).toBeTruthy();
    fill("phone", "01000000000");
    fireEvent.submit(document.querySelector("form")!);
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/wholesale-portal/orders"));
  });
});
