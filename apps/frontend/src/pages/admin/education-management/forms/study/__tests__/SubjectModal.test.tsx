// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SubjectModal } from "../../../SubjectModal";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

describe("SubjectModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends expected payload for a new subject", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SubjectModal onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم المادة \*/), { target: { value: "برمجة" } });
    fireEvent.change(screen.getByLabelText(/السعر/), { target: { value: "450" } });
    fireEvent.click(screen.getByText("الوصف", { selector: "span" }));
    fireEvent.change(screen.getByLabelText("الوصف"), { target: { value: "أساسيات البرمجة" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "برمجة",
      price: 450,
      description: "أساسيات البرمجة",
    });
  });

  it("validates missing name and negative price", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SubjectModal onClose={vi.fn()} onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم المادة مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم المادة \*/), { target: { value: "علوم" } });
    fireEvent.change(screen.getByLabelText(/السعر/), { target: { value: "-50" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("السعر يجب أن يكون صفراً أو أكبر")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("guards double click on Save and re-enables after resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((r) => { resolveSave = r; }));
    render(<SubjectModal onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم المادة \*/), { target: { value: "تاريخ" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });

  it("sends cleared description as empty string and cleared price as 0 when editing", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SubjectModal
        subject={{ id: "sub-1", name: "رياضيات", price: 300, description: "وصف قديم", isActive: true }}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByLabelText("الوصف")).toBeVisible();
    fireEvent.change(screen.getByLabelText("الوصف"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/السعر/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      id: "sub-1",
      name: "رياضيات",
      description: "",
      price: 0,
    });
  });
});
