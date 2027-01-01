// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../../../services/apiClient";
import { changedLines, TemplateTextRelease, type TextStage } from "../TemplateTextRelease";

vi.mock("../../../services/apiClient", () => ({ apiClient: { post: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const onMoved = vi.fn();
const show = (stage: TextStage) =>
  render(
    <TemplateTextRelease
      slug="sales"
      release={{ stage, since: "2027-01-01T10:00:00Z", next_at: stage === "test" ? "2027-01-01T11:00:00Z" : null, changed: ["instructions_soul"], previous: { instructions_soul: "سطر ثابت\nسطر قديم" } }}
      newest={{ instructions_soul: "سطر ثابت\nسطر جديد" }}
      labels={{ instructions_soul: "الشخصية" }}
      onMoved={onMoved}
    />,
  );

describe("TemplateTextRelease", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.post).mockResolvedValue({ data: { success: true, message: "تم" } } as any);
  });

  it("offers only what the stage allows", () => {
    const { unmount } = show("all");
    expect(screen.queryByText("نشر الجديد للكل")).toBeNull();
    unmount();
    show("back");
    expect(screen.queryByText("رجوع للنص السابق")).toBeNull();
    expect(screen.getByText("نشر الجديد للكل")).toBeTruthy();
  });

  it("shows the changed lines and asks before taking the text back", async () => {
    show("test");
    fireEvent.click(screen.getByText("رجوع للنص السابق"));
    expect(apiClient.post).not.toHaveBeenCalled();
    expect(screen.getByText("سطر قديم")).toBeTruthy();
    expect(screen.getByText("سطر جديد")).toBeTruthy();
    expect(screen.queryByText("سطر ثابت")).toBeNull();
    fireEvent.click(screen.getByText("رجوع للسابق"));
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
    expect(apiClient.post).toHaveBeenCalledWith("/super-admin/agents/sales/text-release", { action: "take_back" });
  });

  it("finds the lines only one text has", () => {
    expect(changedLines("أ\nب", "ب\r\nج")).toEqual({ removed: ["أ"], added: ["ج"] });
  });
});
