import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DemoDayModal } from "../DemoDayModal";

jest.mock("../../../../services/educationBranchesService", () => ({
  educationBranchesService: {
    getBranches: jest.fn().mockResolvedValue({ data: [] }),
  },
}));

const baseProps = {
  isOpen: true,
  onClose: jest.fn(),
  onSave: jest.fn().mockResolvedValue(undefined),
  subjects: [],
  teachers: [],
};

const numberInputs = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];

describe("DemoDayModal presets", () => {
  it("fills the form from a preset when creating a new demo day", () => {
    const { container } = render(<DemoDayModal {...baseProps} event={null} />);

    expect(screen.getByText("قوالب جاهزة")).toBeTruthy();

    fireEvent.click(screen.getByText("أونلاين — زووم"));

    expect(
      (screen.getByPlaceholderText(/مثال: ورشة بايثون/) as HTMLInputElement).value
    ).toBe("ديمو داي أونلاين — زووم");

    const [duration, capacity] = numberInputs(container);
    expect(duration.value).toBe("45");
    expect(capacity.value).toBe("25");
  });

  it("hides presets while editing an existing event", () => {
    render(
      <DemoDayModal
        {...baseProps}
        event={{
          id: "demo_1",
          companyId: "c1",
          title: "ديمو داي — يوم تجريبي مجاني",
          scheduledAt: "2026-12-15T17:00:00.000Z",
          durationMinutes: 45,
          locationType: "OFFLINE",
          capacity: 20,
          status: "SCHEDULED",
        }}
      />
    );

    expect(screen.queryByText("قوالب جاهزة")).toBeNull();
  });

  it("sets DEMO and null price when submitting from the online preset", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.click(screen.getByRole("button", { name: "كامب مدفوع" }));
    fireEvent.click(screen.getByText("أونلاين — زووم"));
    expect(screen.queryByLabelText("سعر الكامب (ج.م)")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "إنشاء الديمو داي" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "DEMO",
          price: null,
          locationType: "ONLINE",
        })
      );
    });
  });

  it("requires a positive price for CAMP and sends it on save", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.change(screen.getByPlaceholderText(/مثال: ورشة بايثون/), {
      target: { value: "كامب الروبوتيكس" },
    });
    fireEvent.click(screen.getByRole("button", { name: "كامب مدفوع" }));

    const priceInput = screen.getByLabelText("سعر الكامب (ج.م)") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "إنشاء الديمو داي" }));
    expect(screen.getByText("سعر الكامب مطلوب ويجب أن يكون أكبر من 0")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(priceInput, { target: { value: "٠" } });
    fireEvent.click(screen.getByRole("button", { name: "إنشاء الديمو داي" }));
    expect(screen.getByText("سعر الكامب مطلوب ويجب أن يكون أكبر من 0")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(priceInput, { target: { value: "٥٠٠" } });
    expect(priceInput.value).toBe("500");
    fireEvent.click(screen.getByRole("button", { name: "إنشاء الديمو داي" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "CAMP",
          price: 500,
        })
      );
    });
  });

  it("sends WEBINAR with null price", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    render(<DemoDayModal {...baseProps} onSave={onSave} event={null} />);

    fireEvent.change(screen.getByPlaceholderText(/مثال: ورشة بايثون/), {
      target: { value: "ويبنار البرمجة" },
    });
    fireEvent.click(screen.getByRole("button", { name: "ويبنار" }));
    expect(screen.queryByLabelText("سعر الكامب (ج.م)")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "إنشاء الديمو داي" }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: "WEBINAR",
          price: null,
        })
      );
    });
  });
});
