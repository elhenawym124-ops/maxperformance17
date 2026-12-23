import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentApprovalsInboxPage from "./AgentApprovalsInboxPage";

const get = vi.fn();
vi.mock("../../../services/apiClient", () => ({ apiClient: { get: (url: string) => get(url), post: vi.fn() } }));

const save = {
  draft_id: "d1",
  action_type: "competitor_save",
  status: "completed",
  action_args: { name: "iSchool", products: [{ name: "Group", price: 108, currency: "USD" }] },
};

afterEach(cleanup);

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
