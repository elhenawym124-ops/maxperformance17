// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../../../hooks/useCompanyBranding", async (original) => ({
  ...(await original<typeof import("../../../hooks/useCompanyBranding")>()),
  useCompanyBranding: () => ({ logo: null, name: null, accent: null }),
}));

import EducationPartnerLoginPage from "../EducationPartnerLoginPage";
import EducationPartnerPortalPage from "../EducationPartnerPortalPage";

const basePortal = {
  companyName: "أكاديمية النور",
  partner: {
    name: "كريم",
    kind: "MARKETER" as const,
    code: "KRM",
    commissionType: "PERCENTAGE" as const,
    commissionValue: 10,
    contractStatus: "ACTIVE" as const,
    contractEnd: null,
    isActive: true,
    couponCode: null,
  },
  balance: { due: 500, pending: 0, earned: 500, paid: 0, students: 2 },
  students: [],
  commissions: [],
  payouts: [],
  demoDays: [],
  account: { username: "karim" },
  payoutRequest: null,
  lastAccount: null,
};

type Call = { url: string; init?: RequestInit };
let calls: Call[];

const respond = (handler: (call: Call) => { status?: number; body: unknown }) => {
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init };
    calls.push(call);
    const { status = 200, body } = handler(call);
    return { ok: status < 400, status, json: async () => body } as Response;
  }) as unknown as typeof fetch;
};

const authOf = (call?: Call) =>
  (call?.init?.headers as Record<string, string> | undefined)?.Authorization;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/education/partner" element={<EducationPartnerPortalPage />} />
        <Route path="/education/partner/login" element={<EducationPartnerLoginPage />} />
        <Route path="/education/partner/:token" element={<EducationPartnerPortalPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  calls = [];
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PartnerPayoutRequest", () => {
  it("prefills from lastAccount, sends method and account with Bearer header, and reloads", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    let meData: Record<string, unknown> = {
      ...basePortal,
      lastAccount: { method: "WALLET", account: "01012345678" },
    };

    respond(({ url, init }) => {
      if (url.endsWith("/payout-request") && init?.method === "POST") {
        meData = {
          ...basePortal,
          payoutRequest: {
            id: "req-1",
            amount: 500,
            method: "WALLET",
            account: "01099999999",
            status: "PENDING",
            reason: null,
            createdAt: "2026-06-10T12:00:00.000Z",
          },
        };
        return { status: 201, body: { success: true, data: meData["payoutRequest"] } };
      }
      return { body: { success: true, data: meData } };
    });

    renderAt("/education/partner");
    fireEvent.click(await screen.findByRole("button", { name: "اطلب صرف مستحقك" }));

    expect(screen.getByLabelText("طريقة الصرف")).toHaveValue("WALLET");
    const accountInput = screen.getByLabelText("رقم المحفظة");
    expect(accountInput).toHaveValue("01012345678");
    expect(accountInput).toHaveAttribute("dir", "ltr");

    // Another method never keeps the account of the one before.
    fireEvent.change(screen.getByLabelText("طريقة الصرف"), { target: { value: "INSTAPAY" } });
    expect(screen.getByLabelText("عنوان إنستاباي أو رقم الموبايل")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("طريقة الصرف"), { target: { value: "WALLET" } });
    expect(screen.getByLabelText("رقم المحفظة")).toHaveValue("01012345678");

    fireEvent.change(screen.getByLabelText("رقم المحفظة"), { target: { value: "01099999999" } });
    fireEvent.click(screen.getByRole("button", { name: "ابعت الطلب" }));

    await waitFor(() => expect(screen.getByText(/وصل للمركز/)).toBeInTheDocument());

    const post = calls.find((c) => c.url.endsWith("/payout-request") && c.init?.method === "POST");
    expect(authOf(post)).toBe("Bearer tok-1");
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      method: "WALLET",
      account: "01099999999",
    });
    expect(calls.filter((c) => c.url.endsWith("education/partner-portal/me")).length).toBe(2);
  });

  it("hides the account field for CASH and omits account from the request body", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    respond(({ url, init }) =>
      url.endsWith("/payout-request") && init?.method === "POST"
        ? { status: 201, body: { success: true, data: { id: "req-1" } } }
        : { body: { success: true, data: basePortal } },
    );

    renderAt("/education/partner");
    fireEvent.click(await screen.findByRole("button", { name: "اطلب صرف مستحقك" }));
    expect(screen.getByLabelText("عنوان إنستاباي أو رقم الموبايل")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("طريقة الصرف"), { target: { value: "CASH" } });
    expect(screen.queryByLabelText("عنوان إنستاباي أو رقم الموبايل")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ابعت الطلب" }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith("/payout-request") && c.init?.method === "POST")).toBe(true),
    );
    const post = calls.find((c) => c.url.endsWith("/payout-request") && c.init?.method === "POST");
    expect(authOf(post)).toBe("Bearer tok-1");
    expect(JSON.parse(String(post?.init?.body))).toEqual({ method: "CASH" });
  });

  it("requires two presses to cancel a pending request", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    let hasPending = true;
    respond(({ url, init }) => {
      if (url.endsWith("/payout-request") && init?.method === "DELETE") {
        hasPending = false;
        return { body: { success: true } };
      }
      return {
        body: {
          success: true,
          data: {
            ...basePortal,
            payoutRequest: hasPending
              ? {
                  id: "req-1",
                  amount: 500,
                  method: "INSTAPAY",
                  account: "karim@instapay",
                  status: "PENDING",
                  reason: null,
                  createdAt: "2026-06-10T12:00:00.000Z",
                }
              : null,
          },
        },
      };
    });

    renderAt("/education/partner");
    expect(await screen.findByText(/طلب صرف/)).toBeInTheDocument();
    expect(screen.getByText(/وصل للمركز/)).toBeInTheDocument();
    expect(screen.getByText("2026-06-10")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "إلغاء الطلب" }));
    expect(calls.some((c) => c.init?.method === "DELETE")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "تأكيد الإلغاء" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "اطلب صرف مستحقك" })).toBeInTheDocument());

    const del = calls.find((c) => c.init?.method === "DELETE");
    expect(authOf(del)).toBe("Bearer tok-1");
    expect(del?.url).toContain("education/partner-portal/me/payout-request");
  });

  it("shows rejection reason and allows requesting again when due > 0", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    respond(() => ({
      body: {
        success: true,
        data: {
          ...basePortal,
          payoutRequest: {
            id: "req-1",
            amount: 500,
            method: "WALLET",
            account: "01012345678",
            status: "REJECTED",
            reason: "رقم المحفظة غير صحيح",
            createdAt: "2026-06-10T12:00:00.000Z",
          },
        },
      },
    }));

    renderAt("/education/partner");
    expect(await screen.findByText("المركز رفض طلب الصرف")).toBeInTheDocument();
    expect(screen.getByText("رقم المحفظة غير صحيح")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "اطلب صرف مستحقك" })).toBeInTheDocument();
  });

  it("shows only the sign-in link on private-link mode when due > 0, and nothing when due is 0", async () => {
    const { account: _account, payoutRequest: _pr, lastAccount: _la, ...linkData } = basePortal;
    respond(() => ({ body: { success: true, data: linkData } }));

    renderAt("/education/partner/valid-token-1234567890");
    const link = await screen.findByRole("link", { name: "ادخل بحسابك لطلب الصرف" });
    expect(link).toHaveAttribute("href", "/education/partner/login");
    expect(screen.queryByRole("button", { name: "اطلب صرف مستحقك" })).not.toBeInTheDocument();

    cleanup();
    respond(() => ({
      body: { success: true, data: { ...linkData, balance: { ...linkData.balance, due: 0 } } },
    }));
    renderAt("/education/partner/valid-token-1234567890");
    expect(await screen.findByRole("heading", { name: "كريم" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ادخل بحسابك لطلب الصرف" })).not.toBeInTheDocument();
  });

  it("signs out on 401 when submitting a payout request", async () => {
    localStorage.setItem("educationPartnerToken", "tok-expired");
    respond(({ init }) =>
      init?.method === "POST"
        ? { status: 401, body: { success: false } }
        : { body: { success: true, data: basePortal } },
    );

    renderAt("/education/partner");
    fireEvent.click(await screen.findByRole("button", { name: "اطلب صرف مستحقك" }));
    fireEvent.change(screen.getByLabelText("عنوان إنستاباي أو رقم الموبايل"), {
      target: { value: "karim@instapay" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ابعت الطلب" }));

    expect(await screen.findByLabelText("اسم المستخدم")).toBeInTheDocument();
    expect(localStorage.getItem("educationPartnerToken")).toBeNull();
  });
});
