// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddAttendeeModal } from "../AddAttendeeModal";
import { EditAttendeeModal } from "../EditAttendeeModal";
import type { DemoDayAttendee } from "../types";

const branches = [{ id: "b1", name: "المعادي", city: "القاهرة" }];

const sampleAttendee: DemoDayAttendee = {
  id: "att-1",
  companyId: "c1",
  demoDayId: "ev-1",
  studentName: "ياسين",
  guardianName: "أحمد",
  phone: "01011223344",
  phone2: "01111223344",
  email: "parent@example.com",
  age: 10,
  grade: "خامسة",
  branchId: "b1",
  attendanceStatus: "REGISTERED",
  conversionStatus: "PENDING",
  notes: "مهتم بالبرمجة [ATTR: {\"source\":\"FACEBOOK\"}]",
  createdAt: "2026-12-20T10:00:00.000Z",
};

describe("AddAttendeeModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("sends new attendee payload", async () => {
    const onRegister = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <AddAttendeeModal
        isOpen
        onClose={onClose}
        onRegister={onRegister}
        demoDayTitle="ديمو"
        branches={branches}
      />,
    );

    fireEvent.change(screen.getByLabelText(/اسم الطفل/), { target: { value: "عمر" } });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), { target: { value: "٠١٠١٢٣٤٥٦٧٨" } });
    fireEvent.change(screen.getByLabelText("السن"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("اسم ولي الأمر"), { target: { value: "خالد" } });
    fireEvent.click(screen.getByText("تفاصيل إضافية"));
    fireEvent.change(screen.getByLabelText("الفرع"), { target: { value: "b1" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onRegister).toHaveBeenCalledTimes(1));
    expect(onRegister).toHaveBeenCalledWith({
      studentName: "عمر",
      guardianName: "خالد",
      phone: "01012345678",
      phone2: null,
      email: null,
      age: 9,
      branchId: "b1",
      grade: null,
      leadSource: "PHONE",
      campaignName: null,
      notes: null,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows inline error when child name or phone is missing or too short", async () => {
    const onRegister = vi.fn().mockResolvedValue(undefined);
    render(
      <AddAttendeeModal isOpen onClose={vi.fn()} onRegister={onRegister} demoDayTitle="ديمو" />,
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم الطفل مطلوب")).toBeInTheDocument();
    expect(screen.getByText("رقم الهاتف مطلوب")).toBeInTheDocument();
    expect(onRegister).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم الطفل/), { target: { value: "عمر" } });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), { target: { value: "01012" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("رقم الهاتف يجب أن يحتوي على 10 أرقام على الأقل")).toBeInTheDocument();
    expect(onRegister).not.toHaveBeenCalled();
  });

  it("calls onRegister once on two quick Save clicks and turns saving off on failure", async () => {
    let rejectReg!: (err: Error) => void;
    const onRegister = vi.fn(() => new Promise<void>((_, reject) => { rejectReg = reject; }));
    const onClose = vi.fn();
    render(
      <AddAttendeeModal isOpen onClose={onClose} onRegister={onRegister} demoDayTitle="ديمو" />,
    );

    fireEvent.change(screen.getByLabelText(/اسم الطفل/), { target: { value: "ليلى" } });
    fireEvent.change(screen.getByLabelText(/رقم الهاتف/), { target: { value: "01099887766" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onRegister).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    rejectReg(new Error("خطأ شبكة"));
    expect(await screen.findByText("خطأ شبكة")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores backdrop clicks and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <AddAttendeeModal isOpen onClose={onClose} onRegister={vi.fn()} demoDayTitle="ديمو" />,
    );
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("EditAttendeeModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("opens additional section when editing has values and sends null for cleared fields", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <EditAttendeeModal
        isOpen
        attendee={sampleAttendee}
        branches={branches}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    // Notes should be visible immediately without clicking summary, with ATTR tag stripped
    expect(screen.getByLabelText("ملاحظات")).toHaveValue("مهتم بالبرمجة");

    fireEvent.change(screen.getByLabelText("اسم ولي الأمر"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("هاتف بديل"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("السن"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("المستوى الدراسي"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("الفرع"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      studentName: "ياسين",
      guardianName: null,
      phone: "01011223344",
      phone2: null,
      email: null,
      age: null,
      grade: null,
      branchId: null,
      notes: null,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows error on missing name/phone and prevents double submit", async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { resolveSave = resolve; }));
    render(
      <EditAttendeeModal
        isOpen
        attendee={sampleAttendee}
        branches={branches}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText(/اسم الطفل/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم الطفل مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/اسم الطفل/), { target: { value: "ياسين" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });
});
