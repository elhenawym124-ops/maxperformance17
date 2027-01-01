import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HandoverScanDialog from "./HandoverScanDialog";
import { postHandover } from "./api";
import type { ScanResult } from "./types";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key),
  }),
}));
jest.mock("./api", () => ({ postHandover: jest.fn() }));
jest.mock("./scanSounds", () => ({ playScanSound: jest.fn() }));

const post = postHandover as jest.Mock;

const answer = (over: Partial<ScanResult>): ScanResult => ({
  verdict: "OK", reason: null, order: { orderNumber: "1001", customerName: "سارة" },
  batchNumber: 14, handedAt: null, handedToday: 1, ...over,
});

const scanCode = (code: string) => {
  const input = screen.getByLabelText("preparation.batches.codeLabel");
  fireEvent.change(input, { target: { value: code } });
  fireEvent.submit(input);
};

afterEach(() => {
  cleanup();
  post.mockReset();
});

describe("HandoverScanDialog", () => {
  it("sends two quick scans one after the other, in order", async () => {
    const resolvers: Array<(v: ScanResult) => void> = [];
    post.mockImplementation(() => new Promise<ScanResult>((res) => resolvers.push(res)));
    render(<HandoverScanDialog open onClose={jest.fn()} />);
    scanCode("A1");
    scanCode("B2");
    scanCode("  ");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith("A1");
    await act(async () => resolvers[0]?.(answer({ handedToday: 1 })));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenLastCalledWith("B2");
    await act(async () => resolvers[1]?.(answer({ handedToday: 2 })));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("shows the reason of a red answer and keeps focus in the input", async () => {
    post.mockResolvedValue(answer({ verdict: "STOP", reason: "CANCELLED", handedToday: 0 }));
    render(<HandoverScanDialog open onClose={jest.fn()} />);
    scanCode("A1");
    const status = await screen.findByRole("status");
    await waitFor(() => expect(status.textContent).toContain("preparation.batches.reason.CANCELLED"));
    expect(status.textContent).toContain("preparation.batches.verdict.STOP");
    expect(document.activeElement).toBe(screen.getByLabelText("preparation.batches.codeLabel"));
  });

  it("keeps the green answer when the same paper is read twice", async () => {
    post.mockResolvedValueOnce(answer({})).mockResolvedValueOnce(answer({ verdict: "ALREADY", reason: "HANDED" }));
    render(<HandoverScanDialog open onClose={jest.fn()} />);
    scanCode("1001");
    scanCode("55512345");
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(screen.getByRole("status").textContent).toContain("preparation.batches.verdict.OK");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("shows a network error in the result area with the code", async () => {
    post.mockRejectedValue(new Error("down"));
    render(<HandoverScanDialog open onClose={jest.fn()} />);
    scanCode("ZZ9");
    const status = await screen.findByRole("status");
    await waitFor(() => expect(status.textContent).toContain("ZZ9"));
    expect(status.textContent).toContain("preparation.batches.networkError");
  });
});
