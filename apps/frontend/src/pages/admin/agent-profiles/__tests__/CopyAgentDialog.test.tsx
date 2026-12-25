// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
vi.mock("@/services/apiClient", () => ({ apiClient: { get, post } }));
const toast = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const i18n = vi.hoisted(() => ({
  t: (key: string, fallback?: string | Record<string, unknown>) =>
    typeof fallback === "object" ? String(fallback["defaultValue"] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(fallback[name])) : (fallback ?? key),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => i18n }));

import CopyAgentDialog from "../CopyAgentDialog";

const FLORA = { id: "b", name: "فلورا" };
const preview = (more = {}) => ({ data: { data: { name: "ندى", monthlyPrice: 0, review: ["القميص بـ 350 جنيه"], leftBehind: { skills: 1, rules: 2 }, blocked: null, ...more } } });
const onClose = vi.fn();
const Where = () => <output>{useLocation().pathname + useLocation().search}</output>;
const open = (companies = [FLORA]) =>
  render(
    <MemoryRouter>
      <CopyAgentDialog agentId="a1" companies={companies} onClose={onClose} />
      <Where />
    </MemoryRouter>,
  );
const submit = (name = "نسخ") => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  [get, post, toast.success, onClose].forEach((mock) => mock.mockReset());
  get.mockResolvedValue(preview());
  post.mockResolvedValue({ data: { data: { id: "new", name: "ندى فلورا" } } });
});
afterEach(cleanup);

it("shows what to change, and copies it the way it was reworded under the chosen name", async () => {
  open();
  expect(await screen.findByDisplayValue("القميص بـ 350 جنيه")).toBeTruthy();
  expect(screen.getByText(/مهارات خاصة بالشركة \(1\)، وقواعد حماية \(2\)/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("الاسم *"), { target: { value: " ندى فلورا " } });
  fireEvent.change(screen.getByLabelText("القميص بـ 350 جنيه"), { target: { value: "السعر من الكتالوج" } });
  fireEvent.click(submit());
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(post).toHaveBeenCalledWith(
    "/agent/agents/a1/copy/b",
    { name: "ندى فلورا", monthlyPrice: 0, edits: [{ line: "القميص بـ 350 جنيه", text: "السعر من الكتالوج" }] },
    expect.anything(),
  );

  toast.success.mock.calls[0]![1].action.onClick();
  await waitFor(() => expect(screen.getByRole("status", { hidden: true }).textContent).toBe("/admin/agent-profiles?agent=new&tab=settings&switchCompany=b"));
});

it("asks for the company first when there are several", () => {
  open([FLORA, { id: "c", name: "تالا" }]);
  expect(get).not.toHaveBeenCalled();
  expect(submit().disabled).toBe(true);
});

it("names the subscription and whose wallet pays before the button that starts it", async () => {
  get.mockResolvedValue(preview({ monthlyPrice: 490 }));
  open();
  expect(await screen.findByText("اشتراك شهري من محفظة فلورا")).toBeTruthy();
  expect(screen.getByText(/490/)).toBeTruthy();
  fireEvent.click(submit("نسخ وبدء الاشتراك"));
  await waitFor(() => expect(post.mock.calls[0]![1].monthlyPrice).toBe(490));
});

it("shows the new price, and pays nothing, when it changed meanwhile", async () => {
  get.mockResolvedValueOnce(preview()).mockResolvedValueOnce(preview({ monthlyPrice: 600 }));
  post.mockRejectedValue({ response: { data: { code: "PRICE_CHANGED", message: "تغير سعر الاشتراك، راجعه قبل النسخ" } } });
  open();
  await screen.findByDisplayValue("القميص بـ 350 جنيه");
  fireEvent.click(submit());
  expect(await screen.findByText(/600/)).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("تغير سعر الاشتراك، راجعه قبل النسخ");
  expect(onClose).not.toHaveBeenCalled();
});

it("says why it cannot be copied there", async () => {
  get.mockResolvedValue(preview({ blocked: "الشركة عندها وكيل شحن بالفعل" }));
  open();
  expect((await screen.findByRole("alert")).textContent).toBe("الشركة عندها وكيل شحن بالفعل");
  expect(submit().disabled).toBe(true);
  cleanup();
  get.mockRejectedValue({ response: { data: { message: "نسخ الوكلاء متاح للمالك أو المدير في الشركتين" } } });
  open();
  expect((await screen.findByRole("alert")).textContent).toContain("متاح للمالك أو المدير");
});
