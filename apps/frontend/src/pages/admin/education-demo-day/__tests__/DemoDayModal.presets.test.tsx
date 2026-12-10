import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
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
});
