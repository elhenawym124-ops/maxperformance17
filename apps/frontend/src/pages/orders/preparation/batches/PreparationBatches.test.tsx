import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { PreparationRequestsContext } from "../requests/context";
import { makeState } from "../requests/fixtures";
import PreparationBatches from "./PreparationBatches";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key}:${JSON.stringify(values)}` : key),
  }),
}));
jest.mock("../../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user: { companyId: "c1" } }) }));
jest.mock("../../../../services/socketService", () => ({ socketService: { on: jest.fn(), off: jest.fn() } }));
jest.mock("./api", () => ({
  fetchBatches: jest.fn().mockResolvedValue({
    enabled: true,
    batches: [
      {
        id: "b1", number: 14, createdAt: "2027-01-01T08:00:00Z", createdByName: "???", today: true, total: 4,
        counts: { READY: 3, REPRINT: 0, WAITING: 0, HELD: 0, CANCELLED: 1, PULLED: 0, MOVED: 0, OUT: 0 },
      },
    ],
  }),
  fetchBatchOrders: jest.fn().mockResolvedValue([]),
  postHandover: jest.fn(),
}));

const show = (enabled: boolean) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PreparationRequestsContext.Provider value={makeState({ enabled })}>
          <PreparationBatches />
        </PreparationRequestsContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

afterEach(cleanup);

describe("PreparationBatches", () => {
  it("renders nothing when not enabled", () => {
    const { container } = show(false);
    expect(container.firstChild).toBeNull();
  });

  it("shows today's equation and the scan button when enabled", async () => {
    show(true);
    expect(await screen.findByText("preparation.batches.today")).toBeTruthy();
    expect(screen.getByText("preparation.batches.scan")).toBeTruthy();
    expect(screen.getByLabelText("preparation.batches.toggle").getAttribute("aria-expanded")).toBe("false");
  });
});
