// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DemoDayModal } from "../DemoDayModal";

vi.mock("../../../../services/educationBranchesService", () => ({
  educationBranchesService: {
    getBranches: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  onSave: vi.fn().mockResolvedValue(undefined),
  subjects: [{ id: "sub1", name: "البرمجة" }],
  teachers: [{ id: "t1", name: "أ. كريم" }],
};

describe("DemoDayModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("fills the form from a preset when creating a new demo day", () => {
    render(<DemoDayModal {...baseProps} event={null} />);

    expect(screen.getByText("قوالب جاهزة")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "أونلاين — زووم" }));

    expect(screen.getByLabelText(/العنوان/)).toHaveValue("ديمو داي أونلاين — زووم");
    expect(screen.getByLabelText("المدة (دقيقة)")).toHaveValue(45);
    expect(screen.getByLabelText("المقاعد")).toHaveValue(25);
  });

  it("hides presets while editing an existing event", () => {
    render(
      <DemoDayModal
        {...baseProps}
        event={{
          id: "demo_1",
          companyId: "c1",
          title: "ديمو داي — يوم تجريبي مجاني",
          scheduledAt: "2027-12-15T17:00:00.000Z",
          durationMinutes: 45,
          locationType: "OFFLINE",
          capacity: 20,
          status: "SCHEDULED",
        }}
      />,
    );

    expect(screen.queryByText("قوالب جاهزة")).not.toBeInTheDocument();
  });

  it("sets DEMO and null price when submitting from the online preset", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<DemoDayModal {...baseProps} onSave={onSave} onClose={onClose} event={null} />);

    fireEvent.click(screen.getByText("نوع الفعالية والسعر"));
    fireEvent.click(screen.getByRole("button", { name: "كامب مدفوع" }));
    fireEvent.click(screen.getByRole("button", { name: "أونلاين — زووم" }));
    expect(screen.queryByLabelText(/سعر الكامب/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "DEMO",
          price: null,
          locationType: "ONLINE",
          status: "SCHEDULED",
        }),
      ),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("requires a positive price for CAMP and sends it on save", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.change(screen.getByLabelText(/العنوان/), {
      target: { value: "كامب الروبوتيكس" },
    });
    fireEvent.click(screen.getByText("نوع الفعالية والسعر"));
    fireEvent.click(screen.getByRole("button", { name: "كامب مدفوع" }));

    const priceInput = screen.getByLabelText(/سعر الكامب/) as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("سعر الكامب مطلوب ويجب أن يكون أكبر من 0")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(priceInput, { target: { value: "٠" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(screen.getByText("سعر الكامب مطلوب ويجب أن يكون أكبر من 0")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(priceInput, { target: { value: "٥٠٠" } });
    expect(priceInput.value).toBe("500");
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "CAMP",
          price: 500,
        }),
      ),
    );
  });

  it("sends WEBINAR with null price", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.change(screen.getByLabelText(/العنوان/), {
      target: { value: "ويبنار البرمجة" },
    });
    fireEvent.click(screen.getByText("نوع الفعالية والسعر"));
    fireEvent.click(screen.getByRole("button", { name: "ويبنار" }));
    expect(screen.queryByLabelText(/سعر الكامب/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "WEBINAR",
          price: null,
        }),
      ),
    );
  });

  it("shows inline errors for missing title or date", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("عنوان الفعالية مطلوب")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/العنوان/), { target: { value: "ديمو" } });
    fireEvent.change(screen.getByLabelText(/التاريخ والوقت/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("تاريخ ووقت الانعقاد مطلوبان")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave once on two quick Save clicks and turns saving off after resolve", async () => {
    let rejectSave!: (err: Error) => void;
    const onSave = vi.fn(() => new Promise<void>((_, reject) => { rejectSave = reject; }));
    const onClose = vi.fn();
    render(<DemoDayModal {...baseProps} onSave={onSave} onClose={onClose} event={null} />);

    fireEvent.change(screen.getByLabelText(/العنوان/), { target: { value: "ديمو سريع" } });
    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    rejectSave(new Error("فشل مؤقت"));
    expect(await screen.findByText("فشل مؤقت")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sends null for cleared fields when editing and closes only on Escape", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <DemoDayModal
        {...baseProps}
        onSave={onSave}
        onClose={onClose}
        event={{
          id: "ev-edit",
          companyId: "c1",
          title: "ديمو قديم",
          description: "وصف قديم",
          notes: "ملاحظة قديمة",
          subjectId: "sub1",
          teacherId: "t1",
          scheduledAt: "2027-12-20T15:00:00.000Z",
          durationMinutes: 60,
          locationType: "ONLINE",
          meetingLink: "https://zoom.us/j/123",
          capacity: 20,
          status: "SCHEDULED",
        }}
      />,
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("رابط اللقاء"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("وصف مختصر"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("ملاحظات داخلية"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("المادة"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("المدرس"), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      meetingLink: null,
      description: null,
      notes: null,
      subjectId: null,
      teacherId: null,
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows WhatsApp notice when editing a future event with registered people and time/place changes or cancels", () => {
    const futureIso = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const { rerender } = render(
      <DemoDayModal
        {...baseProps}
        event={{
          id: "ev-reg",
          companyId: "c1",
          title: "ديمو قادم",
          scheduledAt: futureIso,
          durationMinutes: 60,
          locationType: "ONLINE",
          meetingLink: "https://zoom.us/j/111",
          capacity: 20,
          status: "SCHEDULED",
          totalAttendees: 4,
          unmarkedCount: 4,
        }}
      />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("رابط اللقاء"), { target: { value: "https://zoom.us/j/222" } });
    expect(screen.getByRole("status")).toHaveTextContent("رسالة واتساب للمسجلين");

    fireEvent.change(screen.getByLabelText("الحالة"), { target: { value: "CANCELLED" } });
    expect(screen.getByRole("status")).toHaveTextContent("إلغاء الفعالية");

    // No notice when 0 registered
    rerender(
      <DemoDayModal
        {...baseProps}
        event={{
          id: "ev-empty",
          companyId: "c1",
          title: "ديمو فاضي",
          scheduledAt: futureIso,
          durationMinutes: 60,
          locationType: "ONLINE",
          capacity: 20,
          status: "SCHEDULED",
          totalAttendees: 0,
          unmarkedCount: 0,
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("الحالة"), { target: { value: "CANCELLED" } });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
