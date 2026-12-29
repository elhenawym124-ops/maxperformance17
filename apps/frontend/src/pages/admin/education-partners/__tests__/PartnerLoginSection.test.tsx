// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../partnersApi", () => ({ savePartnerLogin: vi.fn() }));

import { PartnerLoginSection, randomPassword } from "../PartnerLoginSection";
import { savePartnerLogin } from "../partnersApi";
import type { Partner, PartnerLogin } from "../types";

const partner = { id: "p1", name: "كريم", phone: "+20 101 234 5678", code: "KRM" } as Partner;
const login: PartnerLogin = { username: "karim", isActive: true, lastLoginAt: null };
const save = vi.mocked(savePartnerLogin);

beforeEach(() => {
  save.mockReset();
  save.mockImplementation(async (_id, payload) => ({ ...login, username: payload.username ?? "karim" }));
});
afterEach(cleanup);

describe("PartnerLoginSection", () => {
  it("creates the sign-in from the phone number and shows it once with a WhatsApp message", async () => {
    const onChanged = vi.fn();
    render(<PartnerLoginSection partner={partner} login={null} isEn={false} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب دخول" }));
    expect(screen.getByLabelText("اسم المستخدم")).toHaveValue("01012345678");
    fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: "Secret-77" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("Secret-77")).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith("p1", { username: "01012345678", password: "Secret-77" });
    expect(onChanged).toHaveBeenCalled();
    const href = screen.getByRole("link", { name: "واتساب" }).getAttribute("href") ?? "";
    expect(href).toContain("wa.me/201012345678");
    expect(decodeURIComponent(href)).toContain("/education/partner/login");
  });

  it("a new name does not send a password; stopping takes two presses", async () => {
    render(<PartnerLoginSection partner={partner} login={login} isEn={false} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "تعديل الاسم" }));
    fireEvent.change(screen.getByLabelText("اسم المستخدم"), { target: { value: "karim2" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("p1", { username: "karim2" }));
    save.mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "إيقاف الدخول" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الإيقاف" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("p1", { isActive: false }));
  });

  it("keeps the form open with the reason when saving fails", async () => {
    save.mockRejectedValueOnce(new Error("اسم المستخدم ده مستخدم لشريك تاني"));
    render(<PartnerLoginSection partner={partner} login={null} isEn={false} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "إنشاء حساب دخول" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("مستخدم لشريك تاني");
    expect(screen.getByLabelText("كلمة المرور")).toBeInTheDocument();
  });

  it("makes passwords without look-alike characters", () => {
    for (let i = 0; i < 50; i += 1) expect(randomPassword()).toMatch(/^[^0O1lIioS5B]{10}$/);
  });
});
