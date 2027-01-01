import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { makeRequest } from "./fixtures";
import * as api from "./api";
import { usePreparationRequests } from "./usePreparationRequests";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), info: jest.fn(), success: jest.fn() } }));
jest.mock("../../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: { id: "u", role: "ADMIN", companyId: "c1" } }),
}));
jest.mock("../../../../services/socketService", () => ({
  socketService: { on: jest.fn(), off: jest.fn() },
}));
jest.mock("../../../tickets/turbo/ticketSoundUtils", () => ({
  playTicketNotificationChime: jest.fn(),
}));
jest.mock("./api", () => ({
  fetchPrepRequests: jest.fn(),
  approvePrepRequest: jest.fn().mockResolvedValue({}),
  rejectPrepRequest: jest.fn().mockResolvedValue({}),
  withdrawPrepRequest: jest.fn(),
  waybillDonePrepRequest: jest.fn(),
  prepRequestErrorMessage: (_e: unknown, f: string) => f,
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const data = (enabled: boolean) => ({
  enabled,
  reasons: { CANCEL: {}, EDIT: {} },
  requests: [makeRequest()],
});

describe("usePreparationRequests", () => {
  afterEach(() => jest.clearAllMocks());

  it("approve sends the request updatedAt as version", async () => {
    (api.fetchPrepRequests as jest.Mock).mockResolvedValue(data(true));
    const { result } = renderHook(() => usePreparationRequests(), { wrapper });
    await waitFor(() => expect(result.current.pending).toHaveLength(1));
    await act(async () => {
      await result.current.approve(result.current.pending[0]!);
    });
    expect(api.approvePrepRequest).toHaveBeenCalledWith("r1", "2027-01-01T08:05:00.000Z");
  });

  it("exposes nothing when the feature is disabled", async () => {
    (api.fetchPrepRequests as jest.Mock).mockResolvedValue(data(false));
    const { result } = renderHook(() => usePreparationRequests(), { wrapper });
    await waitFor(() => expect(api.fetchPrepRequests).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.enabled).toBe(false);
    expect(result.current.requests).toEqual([]);
    expect(result.current.pending).toEqual([]);
  });
});
