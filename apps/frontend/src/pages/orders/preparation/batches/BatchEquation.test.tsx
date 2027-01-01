import { cleanup, render, screen } from "@testing-library/react";
import BatchEquation from "./BatchEquation";
import { equationParts, sumBatches } from "./helpers";
import type { Batch, BatchState } from "./types";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key.split(".").pop() }),
}));

const counts = (over: Partial<Record<BatchState, number>>) =>
  ({ READY: 0, REPRINT: 0, WAITING: 0, HELD: 0, CANCELLED: 0, PULLED: 0, MOVED: 0, OUT: 0, ...over }) as Record<BatchState, number>;

afterEach(cleanup);

describe("BatchEquation", () => {
  it("shows only the states that are not zero, READY first", () => {
    render(<BatchEquation total={59} counts={counts({ OUT: 5, READY: 50, CANCELLED: 3, WAITING: 1 })} />);
    expect(screen.getByText("59")).toBeTruthy();
    expect(screen.queryByText(/REPRINT|HELD|PULLED|MOVED/)).toBeNull();
    const text = document.body.textContent ?? "";
    expect(text.indexOf("READY")).toBeLessThan(text.indexOf("CANCELLED"));
    expect(text.match(/\+/g)).toHaveLength(3);
  });

  it("parts sum to the total, also over several batches", () => {
    const make = (c: Partial<Record<BatchState, number>>, total: number): Batch => ({
      id: String(total), number: total, createdAt: "2027-01-01T08:00:00Z", createdByName: null, today: true, total, counts: counts(c),
    });
    const batches = [make({ READY: 50, CANCELLED: 3, WAITING: 1, OUT: 5 }, 59), make({ READY: 50, CANCELLED: 1, OUT: 0, HELD: 0, REPRINT: 0 }, 51)];
    const sum = sumBatches(batches);
    expect(sum.total).toBe(110);
    expect(equationParts(sum.counts).reduce((n, p) => n + p.count, 0)).toBe(sum.total);
    expect(equationParts(sum.counts).map((p) => p.state)).toEqual(["READY", "CANCELLED", "WAITING", "OUT"]);
  });
});
