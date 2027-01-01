// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ConfirmSourceDialog } from "../ConfirmSourceDialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, opts?: { defaultValue?: string }) =>
      opts?.defaultValue ?? _key,
  }),
}));

afterEach(() => {
  cleanup();
});

describe("ConfirmSourceDialog", () => {
  it("calls onSelect with EMPLOYEE and UNCONFIRMED when buttons are clicked", () => {
    const onSelect = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmSourceDialog
        open
        onSelect={onSelect}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText("العميل أكد الطلب؟")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "العميل أكد" }));
    expect(onSelect).toHaveBeenCalledWith("EMPLOYEE");

    fireEvent.click(screen.getByRole("button", { name: "تمرير بدون تأكيد" }));
    expect(onSelect).toHaveBeenCalledWith("UNCONFIRMED");
  });

  it("shows the count badge only when count > 1", () => {
    const { rerender } = render(
      <ConfirmSourceDialog
        open
        count={1}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByText("1")).not.toBeInTheDocument();

    rerender(
      <ConfirmSourceDialog
        open
        count={4}
        onSelect={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("calls onCancel on Escape key and cancel button", () => {
    const onCancel = vi.fn();

    render(
      <ConfirmSourceDialog
        open
        onSelect={vi.fn()}
        onCancel={onCancel}
      />,
    );

    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);

    const cancelButtons = screen.getAllByRole("button", { name: "إلغاء" });
    fireEvent.click(cancelButtons[cancelButtons.length - 1]);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("disables buttons when busy", () => {
    const onSelect = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmSourceDialog
        open
        busy
        onSelect={onSelect}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole("button", { name: "العميل أكد" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "تمرير بدون تأكيد" })).toBeDisabled();
  });
});
