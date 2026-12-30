import { act, render, screen } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import DashboardSkeleton from "../DashboardSkeleton";
import { isConnectionFailure, refusalMessage, shouldRetryDashboard } from "../loadFailure";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const timedOut = new AxiosError("timeout of 12000ms exceeded", "ECONNABORTED");
const refused = new AxiosError("Bad gateway", "ERR_BAD_RESPONSE", undefined, undefined, { status: 502 } as AxiosResponse);
const lostRenewal = Object.assign(new Error("signal timed out"), { reason: "transient_failure" });

describe("a dashboard that does not load", () => {
  it("tries once more after a wait that ran out, and three times after a quick failure", () => {
    for (const waited of [timedOut, lostRenewal]) {
      expect([0, 1].map((failures) => shouldRetryDashboard(failures, waited))).toEqual([true, false]);
    }
    expect([0, 2, 3].map((failures) => shouldRetryDashboard(failures, refused))).toEqual([true, true, false]);
  });

  it("tells a lost request from a server that answered", () => {
    expect([timedOut, lostRenewal, refused, null].map(isConnectionFailure)).toEqual([true, true, false, false]);
  });

  it("passes on what the server said when it refused, never a technical message", () => {
    const forbidden = new AxiosError("Request failed with status code 403", "ERR_BAD_REQUEST", undefined, undefined, { status: 403, data: { message: "ليس لديك صلاحية" } } as AxiosResponse);
    expect([forbidden, refused, timedOut, null].map(refusalMessage)).toEqual(["ليس لديك صلاحية", undefined, undefined, undefined]);
  });

  it("says so when loading takes long, and only then", () => {
    jest.useFakeTimers();
    render(<DashboardSkeleton />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    act(() => { jest.advanceTimersByTime(5_000); });
    expect(screen.getByRole("status")).toHaveTextContent("companyDashboard.errors.slow");
    jest.useRealTimers();
  });
});
