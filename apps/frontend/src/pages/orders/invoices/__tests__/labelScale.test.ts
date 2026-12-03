import { computeLabelScale, MIN_LABEL_SCALE } from "../useInvoiceLabelFit";

describe("computeLabelScale", () => {
  it("keeps the default size when everything already fits", () => {
    expect(computeLabelScale(300, 200)).toBe(1);
    expect(computeLabelScale(200, 200)).toBe(1);
  });

  it("keeps the default size when there is nothing to show", () => {
    expect(computeLabelScale(150, 0)).toBe(1);
  });

  it("shrinks just enough to fit the available height", () => {
    expect(computeLabelScale(180, 240)).toBe(0.74);
    expect(computeLabelScale(150, 200)).toBe(0.74);
  });

  it("never shrinks below the readability floor", () => {
    expect(computeLabelScale(60, 600)).toBe(MIN_LABEL_SCALE);
    expect(computeLabelScale(1, 10000)).toBe(MIN_LABEL_SCALE);
  });

  it("rounds down so the estimate can never overshoot the cell", () => {
    expect(computeLabelScale(100, 130)).toBe(0.75);
    expect(computeLabelScale(101, 130)).toBe(0.76);
  });
});
