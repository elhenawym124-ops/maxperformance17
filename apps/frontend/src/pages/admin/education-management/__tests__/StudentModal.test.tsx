// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StudentModal } from "../StudentModal";
import type { Customer } from "../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const customers: Customer[] = [
  { id: "c1", firstName: "أحمد", lastName: "علي", phone: "01011112222", email: "ahmed@example.com" },
  { id: "c2", firstName: "سعيد", lastName: "محمد", phone: "01233334444" },
];

describe("StudentModal", () => {
  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: [] }),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends expected payload for a new guardian", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        customers={[]}
        customerResults={[]}
        branches={[{ id: "b1", name: "الفرع الرئيسي" }]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/الاسم الأول/), { target: { value: "يوسف" } });
    fireEvent.change(screen.getByLabelText("الاسم الأخير"), { target: { value: "حسن" } });
    fireEvent.click(screen.getByRole("button", { name: "جديد" }));
    fireEvent.change(screen.getByLabelText(/اسم ولي الأمر/), { target: { value: "حسن محمود" } });
    fireEvent.change(screen.getByLabelText(/هاتف ولي الأمر \*/), { target: { value: "01012345678" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const payload = onSave.mock.calls[0][0];
    expect(payload).toMatchObject({
      firstName: "يوسف",
      lastName: "حسن",
      customerId: "",
      guardianName: "حسن محمود",
      guardianPhone: "01012345678",
      gender: "MALE",
    });
    expect(payload.guardianEmail).toContain("01012345678");
  });

  it("sends expected payload when student is their own guardian", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        customers={[]}
        customerResults={[]}
        branches={[{ id: "b1", name: "الفرع" }]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/الاسم الأول/), { target: { value: "عمر" } });
    fireEvent.change(screen.getByLabelText("هاتف الطالب"), { target: { value: "01122334455" } });
    fireEvent.click(screen.getByRole("button", { name: "الطالب نفسه" }));
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      firstName: "عمر",
      phone: "01122334455",
      customerId: "",
      isSelfGuardian: true,
    });
  });

  it("sends expected payload for an existing guardian and clears it when switching to New", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        customers={customers}
        customerResults={customers}
        branches={[{ id: "b1", name: "الفرع" }]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/الاسم الأول/), { target: { value: "سارة" } });
    const search = screen.getByLabelText("ابحث عن ولي أمر");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "أحمد" } });
    fireEvent.click(await screen.findByText("أحمد علي"));

    expect(screen.getByRole("button", { name: "تغيير" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      firstName: "سارة",
      customerId: "c1",
      guardianEmail: "ahmed@example.com",
    });

    fireEvent.click(screen.getByRole("button", { name: "تغيير" }));
    expect(screen.queryByText("أحمد علي")).not.toBeInTheDocument();
  });

  it("shows inline error and refuses to save when new guardian phone is missing or invalid", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        customers={[]}
        customerResults={[]}
        branches={[{ id: "b1", name: "الفرع" }]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/الاسم الأول/), { target: { value: "مريم" } });
    fireEvent.click(screen.getByRole("button", { name: "جديد" }));
    fireEvent.change(screen.getByLabelText(/اسم ولي الأمر/), { target: { value: "خالد" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("هاتف ولي الأمر مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/هاتف ولي الأمر \*/), { target: { value: "01912345678" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText(/010\/011\/012\/015/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("does not close on backdrop click and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <StudentModal
        customers={[]}
        customerResults={[]}
        branches={[{ id: "b1", name: "الفرع" }]}
        onCustomerSearch={vi.fn()}
        onClose={onClose}
        onSave={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("saves an edited student whose guardian is not in the loaded list", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        student={{ id: "s1", firstName: "سارة", customerId: "c-far" }}
        customers={[]}
        customerResults={[]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "s1", customerId: "c-far" });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not give a new guardian the email of the one before", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StudentModal
        student={{ id: "s1", firstName: "سارة", customerId: "c1" }}
        customers={customers}
        customerResults={[]}
        onCustomerSearch={vi.fn()}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "تغيير" }));
    fireEvent.click(screen.getByRole("button", { name: "جديد" }));
    fireEvent.change(screen.getByLabelText(/اسم ولي الأمر/), { target: { value: "منى" } });
    fireEvent.change(screen.getByLabelText(/هاتف ولي الأمر \*/), { target: { value: "01512345678" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const payload = onSave.mock.calls[0][0];
    expect(payload.customerId).toBe("");
    expect(payload.guardianEmail).not.toBe("ahmed@example.com");
  });
});
