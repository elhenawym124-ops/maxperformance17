import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PreparationRequestsContext, type PreparationRequestsState } from "./context";
import { makeState } from "./fixtures";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values && "count" in values ? `${key}:${values["count"]}` : key,
  }),
}));
jest.mock("../../../tickets/turbo/ticketSoundUtils", () => ({
  playTicketNotificationChime: jest.fn(),
}));

import { playTicketNotificationChime } from "../../../tickets/turbo/ticketSoundUtils";
import PreparationRequestDialog, { SNOOZE_MS } from "./PreparationRequestDialog";

const show = (state: PreparationRequestsState) =>
  render(
    <PreparationRequestsContext.Provider value={state}>
      <PreparationRequestDialog />
    </PreparationRequestsContext.Provider>,
  );

describe("PreparationRequestDialog", () => {
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("opens on a pending request and cannot be dismissed", () => {
    show(makeState());
    expect(screen.getByText("#1001")).toBeInTheDocument();
    expect(screen.getByText("preparation.requests.doneCancel")).toBeInTheDocument();

    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(screen.getByText("#1001")).toBeInTheDocument();
  });

  it("reject without a reason sends nothing", () => {
    const state = makeState();
    show(state);
    fireEvent.click(screen.getByText("preparation.requests.reject"));
    fireEvent.click(screen.getByText("preparation.requests.confirmReject"));
    expect(screen.getByRole("alert")).toHaveTextContent("preparation.requests.reasonRequired");
    expect(state.reject).not.toHaveBeenCalled();
  });

  it("reject with a reason sends code, note and version", () => {
    const state = makeState();
    show(state);
    fireEvent.click(screen.getByText("preparation.requests.reject"));
    fireEvent.change(screen.getByLabelText("preparation.requests.rejectReason"), {
      target: { value: "NO_STOCK" },
    });
    fireEvent.click(screen.getByText("preparation.requests.confirmReject"));
    expect(state.reject).toHaveBeenCalledWith({
      id: "r1",
      version: "2027-01-01T08:05:00.000Z",
      code: "NO_STOCK",
      note: undefined,
    });
  });

  it("later hides the popup for two minutes, then it returns with a beep", () => {
    jest.useFakeTimers();
    show(makeState());
    fireEvent.click(screen.getByText("preparation.requests.later"));
    expect(screen.queryByText("#1001")).not.toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(SNOOZE_MS - 1000);
    });
    expect(screen.queryByText("#1001")).not.toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(screen.getByText("#1001")).toBeInTheDocument();
    expect(playTicketNotificationChime).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when the feature is disabled", () => {
    const { container } = render(<PreparationRequestDialog />);
    expect(container).toBeEmptyDOMElement();
    expect(document.body.textContent).toBe("");
  });
});
