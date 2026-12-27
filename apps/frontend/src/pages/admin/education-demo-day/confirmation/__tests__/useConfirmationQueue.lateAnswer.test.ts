import { act, renderHook, waitFor } from "@testing-library/react";
import { useConfirmationQueue } from "../useConfirmationQueue";
import { fetchConfirmationQueue } from "../api";
import type { QueueFilters } from "../types";

jest.mock("../api", () => ({
  fetchConfirmationQueue: jest.fn(),
  fetchConfirmationWorkload: jest.fn().mockResolvedValue({ unassignedCount: 0, employees: [] }),
}));

jest.mock("../../../../../hooks/useSocket", () => {
  const socket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
  return { __esModule: true, default: () => ({ socket, isConnected: true }) };
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const makeResponse = (studentName: string, bucket: string) =>
  ({
    items: [{ kind: "DEMO_REQUEST", id: `${bucket}-1`, studentName, callAttempts: 0 }],
    total: 1,
    page: 1,
    limit: 25,
    counts: { ALL: 1, UNASSIGNED: 0, NEW: 1, CALLBACK_DUE: 0, SLA_BREACHED: 0, NO_ANSWER: 0, CONFIRMED: 0 },
    callCycle: { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false },
    isSupervisor: false,
  }) as any;

const baseFilters: QueueFilters = {
  bucket: "ALL",
  assignee: "all",
  branchId: "",
  locationType: "",
  q: "",
  page: 1,
};

describe("useConfirmationQueue late answers", () => {
  it("ignores an older response that arrives after a newer one", async () => {
    const first = deferred<any>();
    const second = deferred<any>();
    (fetchConfirmationQueue as jest.Mock)
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const { result, rerender } = renderHook(
      ({ filters }: { filters: QueueFilters }) => useConfirmationQueue(filters),
      { initialProps: { filters: baseFilters } }
    );

    await waitFor(() => expect(fetchConfirmationQueue).toHaveBeenCalledTimes(1));
    rerender({ filters: { ...baseFilters, bucket: "NEW" } });
    await waitFor(() => expect(fetchConfirmationQueue).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve(makeResponse("الأحدث", "NEW"));
      await second.promise;
    });
    await waitFor(() => expect(result.current.data?.items[0]?.studentName).toBe("الأحدث"));

    await act(async () => {
      first.resolve(makeResponse("الأقدم", "ALL"));
      await first.promise;
    });
    expect(result.current.data?.items[0]?.studentName).toBe("الأحدث");
  });
});
