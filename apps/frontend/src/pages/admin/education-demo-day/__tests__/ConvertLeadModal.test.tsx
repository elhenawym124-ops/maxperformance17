// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConvertLeadModal } from "../ConvertLeadModal";
import type { DemoDayAttendee } from "../types";

const attendee: DemoDayAttendee = {
  id: "att-1",
  companyId: "c1",
  demoDayId: "ev-1",
  studentName: "ادم خالد",
  guardianName: "خالد سمير",
  phone: "01055556666",
  age: 10,
  branchId: "b1",
  attendanceStatus: "ATTENDED",
  conversionStatus: "PENDING",
  createdAt: "2026-12-20T10:00:00.000Z",
};

const packages = [
  { id: "pkg1", name: "باقة المستوى 1", price: 1000, hoursCount: 12 },
];

const teachers = [{ id: "t1", name: "أ. منى" }];
const branches = [{ id: "b1", name: "المعادي" }];
const groups = [{ id: "g1", name: "مجموعة السبت", branchId: "b1", maxStudents: 10, studentCount: 4 }];

describe("ConvertLeadModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("hides payment until a package or group is chosen, then supports 2..12 installments and discount", async () => {
    const onConvert = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <ConvertLeadModal
        isOpen
        onClose={onClose}
        onConvert={onConvert}
        attendee={attendee}
        packages={packages}
        teachers={teachers}
        groups={groups}
        branches={branches}
      />,
    );

    expect(screen.getByRole("heading", { name: "تحويل لطالب" })).toBeInTheDocument();
    expect(screen.queryByText("دفعة واحدة")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("الباقة"), { target: { value: "pkg1" } });
    expect(screen.getByRole("button", { name: "دفعة واحدة" })).toBeInTheDocument();

    // Open discount section and apply 20% seasonal discount
    fireEvent.click(screen.getByText("خصم"));
    fireEvent.change(screen.getByLabelText("نوع الخصم"), { target: { value: "SEASONAL" } });

    // Switch to installments and pick 4
    fireEvent.click(screen.getByRole("button", { name: "أقساط" }));
    fireEvent.change(screen.getByLabelText("عدد الأقساط"), { target: { value: "4" } });

    // Footer shows To pay 800 and Remaining 600
    expect(screen.getByText("المطلوب:")).toBeInTheDocument();
    expect(screen.getByText("المتبقي:")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تحويل لطالب" }));
    await waitFor(() => expect(onConvert).toHaveBeenCalledTimes(1));
    expect(onConvert.mock.calls[0][0]).toMatchObject({
      branchId: "b1",
      age: 10,
      packageId: "pkg1",
      discountType: "SEASONAL",
      discountAmount: 200,
      finalAmount: 800,
      paymentMethod: "INSTALLMENTS",
      installmentCount: 4,
      amountPaid: 200,
    });
    expect(onConvert.mock.calls[0][0].installments).toHaveLength(4);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves a suggested level with the chosen package and keeps a typed one", () => {
    render(
      <ConvertLeadModal
        isOpen
        onClose={vi.fn()}
        onConvert={vi.fn()}
        attendee={attendee}
        packages={[
          { id: "p1", name: "المستوى الأول", price: 500, levelNumber: 1 },
          { id: "p2", name: "المستوى الثاني", price: 600, levelNumber: 2 },
          { id: "p3", name: "كورس صيفي", price: 700 },
        ] as any}
        teachers={teachers}
        groups={groups}
        branches={branches}
      />,
    );
    const level = screen.getByLabelText("المستوى");
    expect(level).toHaveValue("المستوى الأول");
    fireEvent.change(screen.getByLabelText("الباقة"), { target: { value: "p2" } });
    expect(level).toHaveValue("المستوى الثاني");
    fireEvent.change(screen.getByLabelText("الباقة"), { target: { value: "p3" } });
    expect(level).toHaveValue("");
    fireEvent.change(level, { target: { value: "مبتدئ" } });
    fireEvent.change(screen.getByLabelText("الباقة"), { target: { value: "p1" } });
    expect(level).toHaveValue("مبتدئ");
  });

  it("shows amount input when a group is selected without a package", async () => {
    const onConvert = vi.fn().mockResolvedValue(undefined);
    render(
      <ConvertLeadModal
        isOpen
        onClose={vi.fn()}
        onConvert={onConvert}
        attendee={attendee}
        packages={packages}
        teachers={teachers}
        groups={groups}
        branches={branches}
      />,
    );

    fireEvent.change(screen.getByLabelText("المجموعة"), { target: { value: "g1" } });
    expect(screen.queryByRole("button", { name: "أقساط" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المبلغ المدفوع الآن/), { target: { value: "350" } });
    fireEvent.click(screen.getByRole("button", { name: "تحويل لطالب" }));

    await waitFor(() => expect(onConvert).toHaveBeenCalledTimes(1));
    expect(onConvert.mock.calls[0][0]).toMatchObject({
      groupId: "g1",
      packageId: undefined,
      amountPaid: 350,
    });
  });

  it("validates age, prevents double submit, and recovers on failure", async () => {
    let rejectConvert!: (err: Error) => void;
    const onConvert = vi.fn(() => new Promise<void>((_, reject) => { rejectConvert = reject; }));
    const onClose = vi.fn();
    render(
      <ConvertLeadModal
        isOpen
        onClose={onClose}
        onConvert={onConvert}
        attendee={attendee}
        packages={packages}
        teachers={teachers}
        groups={groups}
        branches={branches}
      />,
    );

    fireEvent.change(screen.getByLabelText("السن"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "تحويل لطالب" }));
    expect(await screen.findByText("السن لازم يكون بين 3 و 99")).toBeInTheDocument();
    expect(onConvert).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("السن"), { target: { value: "10" } });
    const submitBtn = screen.getByRole("button", { name: "تحويل لطالب" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onConvert).toHaveBeenCalledTimes(1);
    expect(submitBtn).toBeDisabled();

    rejectConvert(new Error("فشل التحويل"));
    expect(await screen.findByText("فشل التحويل")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تحويل لطالب" })).not.toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores backdrop clicks and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <ConvertLeadModal
        isOpen
        onClose={onClose}
        onConvert={vi.fn()}
        attendee={attendee}
        packages={packages}
        teachers={teachers}
        groups={groups}
        branches={branches}
      />,
    );

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
