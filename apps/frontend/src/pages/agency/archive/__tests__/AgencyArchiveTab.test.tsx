import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AgencyArchiveTab } from "../AgencyArchiveTab";
import { apiClient } from "../../../../services/apiClient";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock("../../../../services/apiClient", () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const mocked = apiClient as unknown as {
  get: jest.Mock;
  post: jest.Mock;
  delete: jest.Mock;
};

const archiveItems = [
  {
    id: "arc_1",
    type: "client",
    typeLabel: "عميل",
    name: "سوفي",
    parentId: null,
    parentName: null,
    archivedAt: new Date().toISOString(),
    archivedBy: "منى",
    daysLeft: 30,
  },
  {
    id: "arc_2",
    type: "dailyLog",
    typeLabel: "سجل أداء",
    name: "2026-11-02",
    parentId: "cli_1",
    parentName: "سوان",
    archivedAt: new Date().toISOString(),
    archivedBy: null,
    daysLeft: 12,
  },
];

const mockArchive = (items: unknown[] = archiveItems) => {
  mocked.get.mockResolvedValue({
    data: { success: true, data: { items, total: items.length, retentionDays: 30 } },
  });
};

beforeEach(() => {
  mocked.get.mockReset();
  mocked.post.mockReset();
  mocked.delete.mockReset();
  mockArchive();
});

describe("AgencyArchiveTab", () => {
  it("بيعرض سجلات الأرشيف بالنوع والأيام المتبقية واسم العميل", async () => {
    render(<AgencyArchiveTab />);

    expect(await screen.findByText("سوفي")).toBeInTheDocument();
    expect(screen.getByText("عميل")).toBeInTheDocument();
    expect(screen.getByText("باقي 30 يوم")).toBeInTheDocument();
    expect(screen.getByText(/سوان/)).toBeInTheDocument();
    expect(screen.getByText("باقي 12 يوم")).toBeInTheDocument();
  });

  it("الاسترجاع بينادي endpoint الاسترجاع وبيشيل السجل من القايمة", async () => {
    mocked.post.mockResolvedValue({ data: { success: true, message: "تم استرجاع عميل" } });

    render(<AgencyArchiveTab />);
    await screen.findByText("سوفي");

    fireEvent.click(screen.getByRole("button", { name: /استرجاع سوفي/ }));

    await waitFor(() => expect(mocked.post).toHaveBeenCalledWith("/agency/archive/arc_1/restore"));
    await waitFor(() => expect(screen.queryByText("سوفي")).not.toBeInTheDocument());
  });

  it("الحذف النهائي محتاج تأكيد على خطوتين قبل ما ينفّذ", async () => {
    mocked.delete.mockResolvedValue({ data: { success: true, message: "تم الحذف النهائي" } });

    render(<AgencyArchiveTab />);
    await screen.findByText("سوفي");

    fireEvent.click(screen.getAllByRole("button", { name: /حذف نهائي/ })[0]);
    expect(mocked.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /تأكيد حذف نهائي/ }));
    await waitFor(() => expect(mocked.delete).toHaveBeenCalledWith("/agency/archive/arc_1"));
    await waitFor(() => expect(screen.queryByText("سوفي")).not.toBeInTheDocument());
  });

  it("بيوضح حالة فاضية لما مفيش سجلات", async () => {
    mockArchive([]);
    render(<AgencyArchiveTab />);

    expect(await screen.findByText("الأرشيف فاضي")).toBeInTheDocument();
  });

  it("فلاتر النوع بتفلتر السجلات", async () => {
    render(<AgencyArchiveTab />);
    await screen.findByText("سوفي");

    fireEvent.click(screen.getByRole("button", { name: /عملاء/ }));
    expect(screen.getByText("سوفي")).toBeInTheDocument();
    expect(screen.queryByText(/سوان/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /بنود وأرقام/ }));
    expect(screen.getByText(/سوان/)).toBeInTheDocument();
    expect(screen.queryByText("سوفي")).not.toBeInTheDocument();
  });
});
