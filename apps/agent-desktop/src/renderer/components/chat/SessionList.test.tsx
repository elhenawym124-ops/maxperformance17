import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SessionList } from "./SessionList";

const session = { id: "s-1", title: "المبيعات", updatedAt: new Date().toISOString(), messageCount: 1, preview: "", messages: [] };
const show = () => {
  const onDelete = vi.fn(async () => {});
  render(<SessionList sessions={[session]} activeId={null} onSelect={() => {}} onRename={async () => {}} onDelete={onDelete} />);
  return onDelete;
};

it("deletes a conversation only after a second click", () => {
  const onDelete = show();
  fireEvent.click(screen.getByLabelText("حذف المحادثة"));
  fireEvent.click(screen.getByText("إلغاء"));
  fireEvent.click(screen.getByLabelText("حذف المحادثة"));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("حذف"));
  expect(onDelete).toHaveBeenCalledWith("s-1");
});

it("Escape leaves the title as it was", () => {
  show();
  fireEvent.click(screen.getByLabelText("تعديل العنوان"));
  fireEvent.keyDown(screen.getByLabelText("عنوان المحادثة"), { key: "Escape" });
  expect(screen.getByText("المبيعات")).toBeInTheDocument();
});
