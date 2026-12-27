import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { WaybillDisplayQuickControls } from "../WaybillDisplayQuickControls";

describe("WaybillDisplayQuickControls", () => {
  it("dispatches date mode, time toggle, and quantity split patches", () => {
    const onChange = jest.fn();

    const { rerender } = render(
      <WaybillDisplayQuickControls
        value={{
          showOrderDate: false,
          showPrintDate: false,
          showDateTime: false,
          splitItemQuantityRows: false,
        }}
        onChange={onChange}
      />,
    );

    const dateSelect = screen.getByLabelText("التاريخ في البوليصة") as HTMLSelectElement;
    expect(dateSelect.value).toBe("none");

    fireEvent.change(dateSelect, { target: { value: "both" } });
    expect(onChange).toHaveBeenCalledWith({
      showOrderDate: true,
      showPrintDate: true,
    });

    const qtySelect = screen.getByLabelText("عرض الكمية") as HTMLSelectElement;
    expect(qtySelect.value).toBe("grouped");

    fireEvent.change(qtySelect, { target: { value: "split" } });
    expect(onChange).toHaveBeenCalledWith({ splitItemQuantityRows: true });

    rerender(
      <WaybillDisplayQuickControls
        compact
        value={{
          showOrderDate: true,
          showPrintDate: false,
          showDateTime: false,
          splitItemQuantityRows: true,
        }}
        onChange={onChange}
      />,
    );

    const timeCheckbox = screen.getByRole("checkbox");
    fireEvent.click(timeCheckbox);
    expect(onChange).toHaveBeenCalledWith({ showDateTime: true });
  });
});
