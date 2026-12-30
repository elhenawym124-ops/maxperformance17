// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DiscountModal } from "../DiscountModal";
import type { EducationCustomDiscount } from "../../../types";

afterEach(() => cleanup());

describe("DiscountModal", () => {
  it("sends expected payload for a new discount", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<DiscountModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم الخصم \*/), { target: { value: "خصم التفوق" } });
    fireEvent.click(screen.getByRole("button", { name: "مبلغ ثابت" }));
    fireEvent.change(screen.getByLabelText(/المبلغ \(ج\.م\) \*/), { target: { value: "200" } });
    fireEvent.click(screen.getByText("الحدود والكود"));
    fireEvent.change(screen.getByLabelText("كود الخصم"), { target: { value: "top200" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      nameAr: "خصم التفوق",
      nameEn: undefined,
      type: "FIXED",
      value: 200,
      code: "TOP200",
      minSiblings: undefined,
      description: undefined,
      isActive: true,
    });
  });

  it("refuses missing name and percentage above 100", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<DiscountModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("اسم الخصم مطلوب");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم الخصم \*/), { target: { value: "خصم كبير" } });
    fireEvent.change(screen.getByLabelText(/النسبة \(%\) \*/), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("نسبة الخصم لا تتجاوز 100%");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("opens populated sections when editing and sends cleared fields explicitly", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const existing: EducationCustomDiscount = {
      id: "d1",
      nameAr: "خصم الأخوة",
      nameEn: "Siblings",
      type: "PERCENTAGE",
      value: 15,
      code: "FAM15",
      minSiblings: 2,
      description: "للعائلات",
      isActive: true,
    };

    render(<DiscountModal discount={existing} isEn={false} onClose={vi.fn()} onSave={onSave} />);

    expect(screen.getByLabelText("كود الخصم")).toBeVisible();
    expect(screen.getByLabelText("الاسم بالإنجليزية")).toBeVisible();

    fireEvent.change(screen.getByLabelText("كود الخصم"), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText(/تطبيق للأخوة/));
    fireEvent.change(screen.getByLabelText("الاسم بالإنجليزية"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      nameAr: "خصم الأخوة",
      nameEn: "",
      type: "PERCENTAGE",
      value: 15,
      code: "",
      minSiblings: null,
      description: "",
      isActive: true,
    });
  });

  it("calls onSave once on two quick clicks and re-enables on resolve", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { resolveSave = resolve; }));
    render(<DiscountModal isEn={false} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/اسم الخصم \*/), { target: { value: "اختبار" } });
    const btn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled());
  });
});
