/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import MyWorkPage from "../MyWorkPage";

const auth = vi.hoisted(() => ({ companies: [] as Array<{ id: string; name: string }> }));
const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { companyId: "a", role: "AGENT", companies: auth.companies }, switchCompany: vi.fn() }),
}));
vi.mock("../../../services/apiClient", () => ({ apiClient: { get, post } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ar" } }) }));

const order = {
  id: "o1", orderNumber: "SW-7", companyId: "b", companyName: "فلورا", customerName: "منى", customerPhone: "", customer: { name: "منى", phone: "" },
  status: "PENDING", total: 250, currency: "EGP", createdAt: new Date().toISOString(), isGuest: false,
  permissions: { canView: true, canEdit: true, canChangeStatus: true, canCancel: true },
};
const none = { allowed: true, total: 0, companies: [], items: [], missing: [] };
let answers: Record<string, unknown>;

const show = (address = "/my-work") =>
  render(
    <MemoryRouter initialEntries={[address]}>
      <Routes>
        <Route path="/" element={<p>home</p>} />
        <Route path="/my-work" element={<MyWorkPage />} />
        <Route path="/my-work/orders" element={<MyWorkPage tab="orders" />} />
      </Routes>
    </MemoryRouter>,
  );
const section = (name: string) => screen.findByRole("region", { name });

beforeEach(() => {
  auth.companies = [{ id: "a", name: "سوان" }, { id: "b", name: "فلورا" }];
  answers = {
    "/my-work/messages": {
      ...none, total: 5, companies: [{ id: "a", name: "سوان", count: 0 }, { id: "b", name: "فلورا", count: 5 }],
      items: [{ id: "wa_9", title: "سارة", detail: "فين الأوردر", at: new Date().toISOString(), companyId: "b", companyName: "فلورا" }],
    },
    "/my-work/approvals": { ...none, allowed: false },
    "/my-work/tasks": none,
    "/my-companies/orders": { totalOrders: 1, totalsByCompany: [{ companyId: "b", companyName: "فلورا", count: 1 }], orders: [order], pageInfo: {} },
  };
  get.mockReset();
  get.mockImplementation(async (url: string) => {
    if (answers[url] instanceof Error) throw answers[url];
    return { data: { success: true, data: answers[url] } };
  });
  post.mockReset();
  post.mockResolvedValue({ data: { success: true } });
});
afterEach(cleanup);

test("shows only the work the person may do, whatever their role", async () => {
  show();
  expect(await screen.findByText("سارة")).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("region", { name: "موافقات الوكلاء" })).toBeNull());
  expect(within(await section("مهامي المتأخرة والنهارده")).getByText("مفيش حاجة مستنية")).toBeTruthy();
});

test("each row opens in its own company", async () => {
  show();
  const message = new URL((await screen.findByText("سارة")).closest("a")!.href);
  expect(message.pathname).toBe("/unified-inbox");
  expect(Object.fromEntries(message.searchParams)).toEqual({ folder: "unreplied", c: "wa_9", co: "b", switchCompany: "b" });
  const waiting = new URL((await screen.findByText("منى")).closest("a")!.href);
  expect(`${waiting.pathname}${waiting.search}`).toBe("/orders?search=SW-7&switchCompany=b");
});

test("a failure is never shown as nothing waiting", async () => {
  answers["/my-work/tasks"] = new Error("down");
  show();
  const tasks = within(await section("مهامي المتأخرة والنهارده"));
  expect(await tasks.findByText("تعذر التحميل")).toBeTruthy();
  expect(tasks.queryByText("مفيش حاجة مستنية")).toBeNull();
  answers["/my-work/tasks"] = none;
  fireEvent.click(tasks.getByRole("button", { name: "حاول تاني" }));
  expect(await tasks.findByText("مفيش حاجة مستنية")).toBeTruthy();
});

test("names the companies that could not be read", async () => {
  answers["/my-work/tasks"] = { ...none, missing: ["سوان"] };
  show();
  const tasks = within(await section("مهامي المتأخرة والنهارده"));
  expect(await tasks.findByText(/تعذر التحميل من: سوان/)).toBeTruthy();
  expect(tasks.queryByText("مفيش حاجة مستنية")).toBeNull();
});

test("says so when no company opens any work", async () => {
  for (const key of ["messages", "approvals", "tasks"]) answers[`/my-work/${key}`] = { ...none, allowed: false };
  answers["/my-companies/orders"] = { canView: false, totalOrders: 0, totalsByCompany: [], orders: [], pageInfo: {} };
  show();
  expect(await screen.findByText("مفيش شغل متاح لك في شركاتك")).toBeTruthy();
});

test("someone with one company has no use for it", () => {
  auth.companies = [{ id: "a", name: "سوان" }];
  show();
  expect(screen.getByText("home")).toBeTruthy();
});

test("the orders tab opens filtered, and changes an order in the order's own company", async () => {
  show("/my-work/orders?status=PENDING");
  fireEvent.click((await screen.findAllByTitle("تغيير الحالة"))[0]);
  expect(get).toHaveBeenCalledWith("/my-companies/orders", { params: expect.objectContaining({ status: "PENDING" }) });
  fireEvent.click(screen.getByRole("button", { name: /حفظ|تأكيد|تحديث الحالة/ }));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/orders/o1/status", expect.objectContaining({ companyId: "b" }), { _companyId: "b" }));
});
