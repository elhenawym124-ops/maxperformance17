import { act, render, screen } from "@testing-library/react";
import { CompanyProvider, useCompany } from "../CompanyContext";

const mockGet = jest.fn();
let mockUser: { companyId: string } | null;
jest.mock("../../services/apiClient", () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock("../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user: mockUser, isAuthenticated: Boolean(mockUser) }) }));

const answer = (name: string) => ({ data: { success: true, data: { id: name, name } } });
const Shown = () => {
  const { company, companyError, isCompanyLoading } = useCompany();
  return <p>{[company?.name ?? "none", companyError ?? "ok", isCompanyLoading ? "loading" : "idle"].join("|")}</p>;
};
const page = () => <CompanyProvider><Shown /></CompanyProvider>;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

describe("company details", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockGet.mockReset();
    mockUser = { companyId: "a" };
    jest.spyOn(window.localStorage, "getItem").mockReturnValue("t");
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.useRealTimers());

  it("are asked for again after a request that got lost", async () => {
    mockGet.mockRejectedValueOnce(new Error("timeout of 12000ms exceeded")).mockResolvedValueOnce(answer("Shop A"));
    render(page());
    await wait(0);
    expect(screen.getByText("none|ok|loading")).toBeInTheDocument();
    await wait(2_000);
    expect(screen.getByText("Shop A|ok|idle")).toBeInTheDocument();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("give up after two more tries, and at once when the server says no", async () => {
    mockGet.mockRejectedValue(new Error("lost"));
    const { unmount } = render(page());
    await wait(20_000);
    expect(screen.getByText("none|lost|idle")).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(3);
    unmount();

    mockGet.mockReset();
    mockGet.mockRejectedValue(Object.assign(new Error("refused"), { response: { status: 403 } }));
    render(page());
    await wait(20_000);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it("of the company left behind never replace the open one", async () => {
    let lateAnswer: (value: unknown) => void = () => {};
    mockGet.mockReturnValueOnce(new Promise((resolve) => { lateAnswer = resolve; })).mockResolvedValueOnce(answer("Shop B"));
    const { rerender } = render(page());
    mockUser = { companyId: "b" };
    rerender(page());
    await wait(0);
    lateAnswer(answer("Shop A"));
    await wait(0);
    expect(screen.getByText("Shop B|ok|idle")).toBeInTheDocument();
  });

  it("stop being asked for after signing out", async () => {
    mockGet.mockRejectedValue(new Error("lost"));
    const { rerender } = render(page());
    await wait(0);
    mockUser = null;
    rerender(page());
    await wait(20_000);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(screen.getByText("none|ok|idle")).toBeInTheDocument();
  });
});
