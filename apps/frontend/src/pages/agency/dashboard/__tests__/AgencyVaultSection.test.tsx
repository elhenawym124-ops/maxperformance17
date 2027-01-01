// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock("../../../../services/apiClient", () => ({ apiClient: api }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { AgencyVaultSection } from "../AgencyVaultSection";

const password = {
  id: "v1", clientId: null, clientName: null, scope: "AGENCY", label: "لوحة العميل", credentialType: "PASSWORD",
  credentialTypeLabel: "كلمة مرور", username: "client@example.test", targetUrl: "https://client.example.test/login",
  secretMasked: "••••", status: "ACTIVE", usageCount: 0,
};
const serve = (data: object) =>
  api.get.mockResolvedValue({ data: { success: true, data: { credentials: [password], requests: [], canReveal: true, ...data } } });

beforeEach(() => {
  vi.clearAllMocks();
  serve({});
  api.post.mockResolvedValue({ data: { success: true, data: { password: " My Pass 1 " } } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("passwords in the agency vault", () => {
  it("shows a password after the account password, and hides it again after 30 seconds", async () => {
    render(<AgencyVaultSection />);
    fireEvent.click(await screen.findByRole("button", { name: /إظهار كلمة السر/ }));
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("باسورد حسابك"), { target: { value: "mine" } });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "إظهار" })); });
    expect(api.post).toHaveBeenCalledWith("/agency/vault/v1/reveal", { accountPassword: "mine" }, expect.anything());
    expect(screen.queryByLabelText("باسورد حسابك")).toBeNull();
    expect(document.body.textContent).toContain(" My Pass 1 ");
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(document.body.textContent).not.toContain("My Pass 1");
  });

  it("says so when the account password is wrong, and shows nothing", async () => {
    api.post.mockRejectedValue({ response: { data: { message: "باسورد حسابك غلط" } } });
    render(<AgencyVaultSection />);
    fireEvent.click(await screen.findByRole("button", { name: /إظهار كلمة السر/ }));
    fireEvent.change(screen.getByLabelText("باسورد حسابك"), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "إظهار" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("باسورد حسابك غلط"));
    expect(screen.getByLabelText("باسورد حسابك")).toBeTruthy();
  });

  it("offers no such button to anyone else", async () => {
    serve({ canReveal: false });
    render(<AgencyVaultSection />);
    await screen.findByText("لوحة العميل");
    expect(screen.queryByRole("button", { name: /إظهار كلمة السر/ })).toBeNull();
  });

  it("asks before deleting one", async () => {
    render(<AgencyVaultSection />);
    fireEvent.click(await screen.findByRole("button", { name: "حذف" }));
    expect(api.post).not.toHaveBeenCalled();
    const buttons = await screen.findAllByRole("button", { name: "حذف" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/agency/vault/v1/revoke", expect.anything()));
  });

  it("drops a deleted password from the list and opens only web links", async () => {
    serve({ credentials: [{ ...password, id: "gone", label: "قديمة", status: "REVOKED" }, { ...password, targetUrl: "javascript:alert(1)" }] });
    render(<AgencyVaultSection />);
    await screen.findByText("لوحة العميل");
    expect(screen.queryByText("قديمة")).toBeNull();
    expect(document.querySelector("a")).toBeNull();
  });

  it("saves a requested password exactly as typed", async () => {
    serve({ credentials: [], requests: [{ id: "r1", label: "حساب الموقع", credentialType: "PASSWORD", clientId: null, clientName: null }] });
    render(<AgencyVaultSection />);
    fireEvent.click(await screen.findByRole("button", { name: "إدخال" }));
    fireEvent.change(screen.getByLabelText("كلمة السر"), { target: { value: " a b c 1 " } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/agency/vault", expect.objectContaining({
      label: "حساب الموقع", credentialType: "PASSWORD", secret: " a b c 1 ", requestId: "r1",
    })));
  });

  it("does not call a vault it could not read empty", async () => {
    api.get.mockRejectedValue(new Error("down"));
    render(<AgencyVaultSection />);
    expect(await screen.findByText(/تعذر تحميل الخزنة/)).toBeTruthy();
  });
});
