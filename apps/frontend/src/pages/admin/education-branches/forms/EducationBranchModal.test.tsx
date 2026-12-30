// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EducationBranchModal } from "../EducationBranchModal";
import type { EducationBranch } from "../../../../services/educationBranchesService";

const existingBranch: EducationBranch = {
  id: "br-1",
  name: "فرع مدينة نصر",
  phone: "01012345678",
  city: "القاهرة",
  address: "شارع عباس العقاد",
  email: "nasr@academy.com",
  workingHours: "9 ص - 9 م",
  googleMapsUrl: "https://maps.google.com/?q=30,31",
  latitude: 30.05,
  longitude: 31.33,
  managerName: "أحمد علي",
  managerPhone: "01122334455",
  isActive: true,
  classrooms: [{ id: "rm-1", name: "معمل 1", capacity: 15, type: "LAB", isActive: true }],
};

describe("EducationBranchModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("starts a new branch with no rooms, no active switch, and saves cleanly", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <EducationBranchModal isOpen onClose={onClose} onSave={onSave} branch={null} isEn={false} />
    );

    expect(screen.getByText("لا توجد قاعات")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "الفرع نشط" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/اسم الفرع \*/), { target: { value: "فرع الدقي" } });
    fireEvent.change(screen.getByLabelText(/الهاتف \*/), { target: { value: "01200001111" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "فرع الدقي",
      phone: "01200001111",
      city: "",
      address: "",
      email: "",
      googleMapsUrl: "",
      latitude: null,
      longitude: null,
      workingHours: "",
      managerName: "",
      managerPhone: "",
      classrooms: [],
      isActive: true,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("adds a room row and saves it with the new branch", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EducationBranchModal isOpen onClose={vi.fn()} onSave={onSave} branch={null} isEn={false} />
    );

    fireEvent.change(screen.getByLabelText(/اسم الفرع \*/), { target: { value: "فرع جديد" } });
    fireEvent.change(screen.getByLabelText(/الهاتف \*/), { target: { value: "01099887766" } });
    fireEvent.click(screen.getByRole("button", { name: "إضافة قاعة" }));

    fireEvent.change(screen.getByLabelText("اسم القاعة 1"), { target: { value: "قاعة الروبوتكس" } });
    fireEvent.change(screen.getByLabelText("مقاعد القاعة 1"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("نوع القاعة 1"), { target: { value: "ROBOTICS" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].classrooms).toHaveLength(1);
    expect(onSave.mock.calls[0][0].classrooms![0]).toMatchObject({
      name: "قاعة الروبوتكس",
      capacity: 12,
      type: "ROBOTICS",
      isActive: true,
    });
  });

  it("validates required name, phone, and map coordinates", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EducationBranchModal isOpen onClose={vi.fn()} onSave={onSave} branch={null} isEn={false} />
    );

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("اسم الفرع مطلوب")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/اسم الفرع \*/), { target: { value: "فرع" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("رقم هاتف الفرع مطلوب")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/الهاتف \*/), { target: { value: "01012345678" } });
    fireEvent.click(screen.getByText("الموقع على الخريطة"));
    fireEvent.change(screen.getByLabelText("خط العرض"), { target: { value: "30.0" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText(/اكتب خط العرض وخط الطول/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("خط العرض"), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText("خط الطول"), { target: { value: "31" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
    expect(await screen.findByText("خط العرض بين -90 و90")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("calls onSave once on two quick clicks and re-enables on error", async () => {
    let rejectSave!: (err: Error) => void;
    const onSave = vi.fn(
      () => new Promise<void>((_, reject) => { rejectSave = reject; })
    );
    render(
      <EducationBranchModal isOpen onClose={vi.fn()} onSave={onSave} branch={null} isEn={false} />
    );

    fireEvent.change(screen.getByLabelText(/اسم الفرع \*/), { target: { value: "فرع" } });
    fireEvent.change(screen.getByLabelText(/الهاتف \*/), { target: { value: "01012345678" } });

    const btn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    rejectSave(new Error("فشل من السيرفر"));
    expect(await screen.findByText("فشل من السيرفر")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled();
  });

  it("sends cleared optional fields explicitly when editing and opens populated sections", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EducationBranchModal
        isOpen
        onClose={vi.fn()}
        onSave={onSave}
        branch={existingBranch}
        isEn={false}
      />
    );

    expect(screen.getByLabelText("رابط خرائط جوجل")).toBeVisible();
    expect(screen.getByLabelText("البريد الإلكتروني")).toBeVisible();
    expect(screen.getByRole("switch", { name: "الفرع نشط" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("المدينة"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("خط العرض"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("خط الطول"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "فرع مدينة نصر",
      phone: "01012345678",
      city: "",
      email: "",
      latitude: 0,
      longitude: 0,
      isActive: true,
    });
  });

  it("closes on Escape and ignores backdrop click", () => {
    const onClose = vi.fn();
    render(
      <EducationBranchModal isOpen onClose={onClose} onSave={vi.fn()} branch={null} isEn={false} />
    );

    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
