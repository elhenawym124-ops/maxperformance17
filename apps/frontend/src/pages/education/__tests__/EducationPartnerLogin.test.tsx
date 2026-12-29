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

const portal = {
  companyName: "أكاديمية النور",
  partner: {
    name: "كريم", kind: "MARKETER", code: "KRM", commissionType: "PERCENTAGE", commissionValue: 10,
    contractStatus: "ACTIVE", contractEnd: null, isActive: true, couponCode: null,
  },
  balance: { due: 70, pending: 0, earned: 70, paid: 0, students: 0 },
  students: [], commissions: [], payouts: [], demoDays: [],
  account: { username: "karim" },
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
const authOf = (call?: Call) => (call?.init?.headers as Record<string, string> | undefined)?.Authorization;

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
const fillAndSend = async () => {
  fireEvent.change(await screen.findByLabelText("اسم المستخدم"), { target: { value: "karim" } });
  fireEvent.change(screen.getByLabelText("كلمة المرور"), { target: { value: "long-enough" } });
  fireEvent.click(screen.getByRole("button", { name: "دخول" }));
};

beforeEach(() => {
  calls = [];
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("partner sign-in", () => {
  it("signs in, opens the partner's page with the session, and never keeps the password", async () => {
    respond(({ url }) =>
      url.includes("/login")
        ? { body: { success: true, data: { token: "tok-1", username: "karim", partner: { id: "p1", name: "كريم" }, company: { id: "c1", name: "النور" } } } }
        : { body: { success: true, data: portal } },
    );
    renderAt("/education/partner/login");
    await fillAndSend();
    expect(await screen.findByRole("heading", { name: "كريم" })).toBeInTheDocument();
    const me = calls.find((c) => c.url.endsWith("education/partner-portal/me"));
    expect(authOf(me)).toBe("Bearer tok-1");
    expect(JSON.stringify({ ...localStorage })).not.toContain("long-enough");
  });

  it("asks which center when the account is in two", async () => {
    respond(({ init }) =>
      String(init?.body).includes("companyId")
        ? { status: 401, body: { success: false, message: "x" } }
        : { body: { success: false, requiresCompanySelection: true, companies: [{ companyId: "c1", companyName: "النور" }, { companyId: "c2", companyName: "المستقبل" }] } },
    );
    renderAt("/education/partner/login");
    await fillAndSend();
    fireEvent.click(await screen.findByText("المستقبل"));
    await waitFor(() => expect(calls.some((c) => String(c.init?.body).includes('"companyId":"c2"'))).toBe(true));
  });

  it("shows the server's reason, also when there were too many tries", async () => {
    respond(() => ({ status: 401, body: { success: false, message: "اسم المستخدم أو كلمة المرور غير صحيحة" } }));
    renderAt("/education/partner/login");
    await fillAndSend();
    expect(await screen.findByText("اسم المستخدم أو كلمة المرور غير صحيحة")).toBeInTheDocument();
    respond(() => ({ status: 429, body: { success: false, error: { code: "RATE_LIMIT_EXCEEDED", message: "تجاوزت الحد" } } }));
    fireEvent.click(screen.getByRole("button", { name: "دخول" }));
    expect(await screen.findByText("تجاوزت الحد")).toBeInTheDocument();
  });
});

describe("partner page, signed in", () => {
  it("goes to sign-in without a session, and when the session is over", async () => {
    respond(() => ({ status: 401, body: { success: false } }));
    renderAt("/education/partner");
    expect(await screen.findByLabelText("اسم المستخدم")).toBeInTheDocument();
    cleanup();
    localStorage.setItem("educationPartnerToken", "old");
    renderAt("/education/partner");
    expect(await screen.findByLabelText("اسم المستخدم")).toBeInTheDocument();
    expect(localStorage.getItem("educationPartnerToken")).toBeNull();
  });

  it("changes the password and keeps the new session", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    respond(({ init }) => (init?.method === "PUT" ? { body: { success: true, data: { token: "tok-2" } } } : { body: { success: true, data: portal } }));
    renderAt("/education/partner");
    fireEvent.click(await screen.findByRole("button", { name: "تغيير كلمة المرور" }));
    fireEvent.change(screen.getByLabelText("كلمة المرور الحالية"), { target: { value: "long-enough" } });
    fireEvent.change(screen.getByLabelText("كلمة المرور الجديدة"), { target: { value: "even-longer-1" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("تم تغيير كلمة المرور")).toBeInTheDocument();
    expect(localStorage.getItem("educationPartnerToken")).toBe("tok-2");
  });

  it("the private link sends no session and shows no account buttons", async () => {
    localStorage.setItem("educationPartnerToken", "tok-1");
    const { account: _account, ...linkData } = portal;
    respond(() => ({ body: { success: true, data: linkData } }));
    renderAt("/education/partner/valid-token-1234567890");
    expect(await screen.findByRole("heading", { name: "كريم" })).toBeInTheDocument();
    expect(authOf(calls[0])).toBeUndefined();
    expect(screen.queryByRole("button", { name: "خروج" })).not.toBeInTheDocument();
  });
});
