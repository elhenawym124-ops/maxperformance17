// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import MakeupSessionModalDefault, { MakeupSessionModal } from "../../../MakeupSessionModal";
import type { EducationTeacher } from "../../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: "ar" },
  }),
}));

const teachers: EducationTeacher[] = [
  { id: "t1", name: "أ. منى", isActive: true },
  { id: "t2", name: "أ. عمر", isActive: true },
];

describe("MakeupSessionModal", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exports default equal to named export and sends expected makeup payload", async () => {
    expect(MakeupSessionModalDefault).toBe(MakeupSessionModal);
    const onSave = vi.fn().mockResolvedValue(null);
    const future = new Date(Date.now() + 2 * 86400000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const localValue = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(
      future.getDate()
    )}T15:00`;

    render(
      <MakeupSessionModal
        session={{
          id: "sess-1",
          teacherId: "t1",
          plannedDuration: 60,
          topic: "مراجعة",
          student: { id: "st-1", firstName: "زياد", lastName: "علي" },
        }}
        teachers={teachers}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(screen.getByText("زياد علي")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/التاريخ والوقت \*/), { target: { value: localValue } });
    fireEvent.change(screen.getByLabelText("الدقائق"), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("المدرس"), { target: { value: "t2" } });
    fireEvent.click(screen.getByText("تفاصيل"));
    fireEvent.change(screen.getByLabelText("الموضوع"), { target: { value: "تعويض الدرس" } });
    fireEvent.change(screen.getByLabelText("ملاحظات"), { target: { value: "ملاحظة" } });

    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const payload = onSave.mock.calls[0][0];
    expect(payload).toMatchObject({
      plannedDuration: 90,
      teacherId: "t2",
      topic: "تعويض الدرس",
      notes: "ملاحظة",
    });
    expect(payload.scheduledAt).toBe(new Date(localValue).toISOString());
  });

  it("shows error for past date and does not call onSave", async () => {
    const onSave = vi.fn().mockResolvedValue(null);
    render(
      <MakeupSessionModal
        session={{ id: "sess-1", student: { id: "st-1", firstName: "زياد" } }}
        teachers={teachers}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/التاريخ والوقت \*/), {
      target: { value: "2020-01-01T10:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

    expect(await screen.findByText("موعد التعويض يجب أن يكون في المستقبل")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("guards double click on Save and displays returned error string", async () => {
    let resolveSave!: (msg: string | null) => void;
    const onSave = vi.fn(() => new Promise<string | null>((r) => { resolveSave = r; }));
    render(
      <MakeupSessionModal
        session={{ id: "sess-1", student: { id: "st-1", firstName: "زياد" } }}
        teachers={teachers}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    const saveBtn = screen.getByRole("button", { name: "حفظ" });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveBtn).toBeDisabled();

    resolveSave("توجد حصة تعويض مجدولة بالفعل");
    expect(await screen.findByText("توجد حصة تعويض مجدولة بالفعل")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ" })).not.toBeDisabled();
  });

  it("closes on Escape and not on backdrop click", () => {
    const onClose = vi.fn();
    render(
      <MakeupSessionModal
        session={{ id: "sess-1" }}
        teachers={teachers}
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
});
