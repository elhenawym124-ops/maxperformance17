// Jest flavour (npm test): this checkout's vitest 4 cannot start against vite 5.
import { renderHook, waitFor, act } from "@testing-library/react";
import { useReturnShippingSelection } from "../useReturnShippingSelection";
import { returnService, type ReturnRequest } from "../../../../services/returnService";

jest.mock("../../../../services/returnService", () => ({
  returnService: {
    getReturnShippingCompanies: jest.fn(),
  },
}));

const getCompaniesMock = returnService.getReturnShippingCompanies as jest.Mock;

const mega = {
  id: "mega",
  name: "Mega (ميجا)",
  isActive: true,
  returnTypes: [],
};
const turbo = {
  id: "turbo",
  name: "Turbo",
  isActive: true,
  returnTypes: [
    {
      id: "rt-sender",
      name: "علي الراسل",
      code: "SENDER_PAYS",
      costModel: "FULL",
      fixedAmount: null,
      isActive: true,
      shippingCompanyId: "turbo",
    },
    {
      id: "rt-exchange",
      name: "استبدال",
      code: "EXCHANGE",
      costModel: "NONE",
      fixedAmount: null,
      isActive: true,
      shippingCompanyId: "turbo",
    },
  ],
};

describe("useReturnShippingSelection", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows the stored return type and suggested cost when the carrier has no return types configured", async () => {
    getCompaniesMock.mockResolvedValue({ data: { data: [mega, turbo] } });
    const request = {
      id: "ret-1",
      shippingCompanyId: "mega",
      returnTypeId: "rt-sender",
      shippingReturnCost: null,
      order: { shippingCost: 70, currency: "EGP" },
    } as unknown as ReturnRequest;
    const setCost = jest.fn();

    const { result } = renderHook(() => useReturnShippingSelection(request, setCost));

    await waitFor(() => expect(result.current.returnTypes).toHaveLength(1));
    expect(result.current.shippingCompanyId).toBe("mega");
    expect(result.current.returnTypeId).toBe("rt-sender");
    expect(result.current.returnTypes[0]).toMatchObject({ id: "rt-sender", name: "علي الراسل" });
    expect(result.current.getSuggestedCost(result.current.returnTypes[0])).toBe(70);
    await waitFor(() => expect(setCost).toHaveBeenCalledWith("70"));
  });

  it("keeps carrier-scoped types when configured and falls back for empty carriers on change", async () => {
    const bosta = {
      id: "bosta",
      name: "Bosta",
      isActive: true,
      returnTypes: [
        { id: "rt-bosta", name: "استرجاع عادي", costModel: "FIXED", fixedAmount: 45, isActive: true },
      ],
    };
    getCompaniesMock.mockResolvedValue({ data: { data: [mega, turbo, bosta] } });
    const request = {
      id: "ret-2",
      shippingCompanyId: "bosta",
      returnTypeId: null,
      shippingReturnCost: null,
      order: { shippingCost: 70, currency: "EGP" },
    } as unknown as ReturnRequest;

    const { result } = renderHook(() => useReturnShippingSelection(request, jest.fn()));

    await waitFor(() => expect(result.current.returnTypes.map((t) => t.id)).toEqual(["rt-bosta"]));

    act(() => result.current.handleShippingCompanyChange("mega"));
    expect(result.current.shippingCompanyId).toBe("mega");
    expect(result.current.returnTypes.map((t) => t.id)).toContain("rt-sender");
    expect(result.current.returnTypes.map((t) => t.id)).not.toContain("rt-exchange");
  });

  it("hides EXCHANGE from normal returns but keeps the stored type visible on exchange rows", async () => {
    getCompaniesMock.mockResolvedValue({ data: { data: [mega, turbo] } });

    const normalRequest = {
      id: "ret-normal",
      shippingCompanyId: "turbo",
      returnTypeId: null,
      shippingReturnCost: null,
      order: { shippingCost: 70, currency: "EGP" },
    } as unknown as ReturnRequest;
    const normal = renderHook(() => useReturnShippingSelection(normalRequest, jest.fn()));
    await waitFor(() => expect(normal.result.current.returnTypes.length).toBeGreaterThan(0));
    expect(normal.result.current.returnTypes.map((t) => t.id)).toEqual(["rt-sender"]);

    const exchangeRequest = {
      ...normalRequest,
      id: "ret-exchange",
      returnTypeId: "rt-exchange",
    } as unknown as ReturnRequest;
    const exchange = renderHook(() => useReturnShippingSelection(exchangeRequest, jest.fn()));
    await waitFor(() =>
      expect(exchange.result.current.returnTypes.map((t) => t.id)).toContain("rt-exchange")
    );
  });
});
