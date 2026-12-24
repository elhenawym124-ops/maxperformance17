import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentApprovalsInboxPage from "./AgentApprovalsInboxPage";

const get = vi.fn();
const post = vi.fn();
vi.mock("../../../services/apiClient", () => ({ apiClient: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) } }));
const auth = vi.hoisted(() => ({ user: null as object | null }));
vi.mock("../../../hooks/useAuthSimple", () => ({ useAuth: () => auth }));

const save = {
  draft_id: "d1",
  action_type: "competitor_save",
  status: "completed",
  action_args: { name: "iSchool", products: [{ name: "Group", price: 108, currency: "USD" }] },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  auth.user = null;
});

describe("AgentApprovalsInboxPage", () => {
  it("shows approved requests in Arabic, with no tool id or raw data, and marks the failed ones", async () => {
    get.mockImplementation(async (url: string) => ({
      data: {
        approvals: url.includes("approved")
          ? [save, { draft_id: "d2", action_type: "competitor_generate_report", status: "failed", action_args: { competitor_id: "c1", competitor_name: "Paradox" } }]
          : [],
      },
    }));
    const { container } = render(<AgentApprovalsInboxPage />);
    fireEvent.click(screen.getByRole("button", { name: "معتمدة" }));

    await waitFor(() => expect(screen.getByText("حفظ بيانات منافس «iSchool»")).toBeTruthy());
    expect(screen.getByText("Group (108 USD)")).toBeTruthy();
    expect(screen.getByText("تقرير المنافسين — المنافس: Paradox")).toBeTruthy();
    expect(screen.getAllByText("فشل التنفيذ")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/competitor_|[{}]/);
    expect(screen.queryByRole("button", { name: /اعتماد وتنفيذ/ })).toBeNull();
  });

  it("keeps the full data one click away for a waiting request the summary cannot fully describe", async () => {
    get.mockResolvedValue({ data: { approvals: [{ draft_id: "d3", action_type: "inventory_adjust", status: "pending", action_args: { product_id: "p1", delta: 4 } }] } });
    render(<AgentApprovalsInboxPage />);
    await waitFor(() => expect(screen.getByText("كل البيانات")).toBeTruthy());
    expect(screen.getByText(/"delta": 4/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /اعتماد وتنفيذ/ })).toBeTruthy();
  });
});

describe("several companies", () => {
  const ask = (draft_id: string, product_id: string, created_at: string) => ({ draft_id, action_type: "inventory_adjust", status: "pending", created_at, action_args: { product_id } });
  // Both companies answer with the same request id: a decision must still reach the right one.
  const requests: Record<string, object[]> = {
    c1: [ask("d1", "p-swan", "2026-12-20T10:00:00Z")],
    c2: [ask("d1", "p-flora", "2026-12-22T10:00:00Z")],
  };
  const answer = (failures: Record<string, number> = {}) =>
    get.mockImplementation(async (_url: string, config: { _companyId: string }) => {
      const status = failures[config._companyId];
      if (status) throw { response: { status, data: { message: "خطأ" } } };
      return { data: { approvals: requests[config._companyId] ?? [] } };
    });
  const names = () => screen.getAllByText(/^(سوان|فلورا)$/).map((name) => name.textContent);
  const start = () => {
    auth.user = {
      companyId: "c1",
      companies: [
        { id: "c1", name: "سوان" },
        { id: "c2", name: "فلورا" },
        { id: "c3", name: "تالا" },
        { id: "c4", name: "مقفولة", isActive: false },
      ],
    };
    render(<AgentApprovalsInboxPage />);
  };

  it("lists them together, newest first, each under its company", async () => {
    answer();
    start();
    await waitFor(() => expect(names()).toEqual(["فلورا", "سوان"]));
    expect(get.mock.calls.map(([, config]) => config._companyId)).toEqual(["c1", "c2", "c3"]);
  });

  it("decides in the company of the request, and takes only that one off the list", async () => {
    answer();
    post.mockResolvedValue({ data: { note: "تم" } });
    start();
    await waitFor(() => expect(names()).toHaveLength(2));
    fireEvent.click(within(screen.getByText("فلورا").closest("section")!).getByRole("button", { name: /اعتماد وتنفيذ/ }));
    await waitFor(() => expect(names()).toEqual(["سوان"]));
    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0][0]).toBe("/agent-approvals/d1/approve");
    expect(post.mock.calls[0][2]).toEqual({ _companyId: "c2" });
  });

  it("shows one company alone when asked", async () => {
    answer();
    start();
    fireEvent.change(await screen.findByRole("combobox", { name: "الشركة" }), { target: { value: "c1" } });
    expect(names()).toEqual(["سوان"]);
  });

  it("names a company that did not answer, and stays quiet about one that refuses the user", async () => {
    answer({ c2: 500, c3: 403 });
    start();
    expect(await screen.findByText("تعذر تحميل طلبات فلورا")).toBeTruthy();
    expect(names()).toEqual(["سوان"]);
  });
});
