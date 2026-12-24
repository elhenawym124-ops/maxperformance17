import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { SessionList } from "./SessionList";

const sessions = ["المبيعات", "الشحن", "المخزون", "الإعلانات", "العملاء", "المرتجعات"].map((title, i) => ({
  id: `s-${i}`,
  title,
  updatedAt: new Date().toISOString(),
  messageCount: 1,
  preview: "",
  messages: [],
}));

const show = () => {
  const actions = { onSelect: vi.fn(), onTogglePin: vi.fn(), onRename: vi.fn(async () => {}), onDelete: vi.fn(async () => {}) };
  render(<SessionList sessions={sessions} activeId={null} loading={false} pinnedIds={[]} {...actions} />);
  return actions;
};
const choose = async (item: string) => {
  await userEvent.click(screen.getByLabelText("خيارات «المبيعات»"));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

it("deletes a conversation only after a second click", async () => {
  const { onDelete } = show();
  await choose("حذف");
  fireEvent.click(screen.getByText("إلغاء"));
  await choose("حذف");
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "حذف" }));
  expect(onDelete).toHaveBeenCalledWith("s-0");
});

it("Escape leaves the title as it was", async () => {
  show();
  await choose("تعديل العنوان");
  fireEvent.keyDown(screen.getByLabelText("عنوان المحادثة"), { key: "Escape" });
  expect(screen.getByText("المبيعات")).toBeInTheDocument();
});

it("pins from the menu, and shows the rest of the list on demand", async () => {
  const { onTogglePin } = show();
  await choose("تثبيت");
  expect(onTogglePin).toHaveBeenCalledWith(sessions[0]);
  expect(screen.queryByText("المرتجعات")).toBeNull();
  fireEvent.click(screen.getByText("عرض الكل (6)"));
  expect(screen.getByText("المرتجعات")).toBeInTheDocument();
});
