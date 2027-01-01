import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PreparationRequestsContext } from "./context";
import { makeRequest, makeState } from "./fixtures";
import PreparationRequestsPanel from "./PreparationRequestsPanel";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values && "reason" in values
        ? `${key}:${values["reason"]}`
        : values && "count" in values
          ? `${key}:${values["count"]}`
          : key,
  }),
}));

const requests = [
  makeRequest({ id: "a", order: { ...makeRequest().order, orderNumber: "A1" } }),
  makeRequest({
    id: "b",
    type: "EDIT",
    status: "APPROVED",
    decidedByName: "كريم",
    order: { ...makeRequest().order, orderNumber: "B2" },
  }),
  makeRequest({
    id: "c",
    status: "REJECTED",
    rejectReason: "الطلب خرج",
    rejectNote: "اتشحن",
    order: { ...makeRequest().order, orderNumber: "C3" },
  }),
];

const show = (state = makeState({ requests }), url = "/") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <PreparationRequestsContext.Provider value={state}>
        <PreparationRequestsPanel>
          <div>orders-table</div>
        </PreparationRequestsPanel>
      </PreparationRequestsContext.Provider>
    </MemoryRouter>,
  );

describe("PreparationRequestsPanel", () => {
  afterEach(cleanup);

  it("counts and filters, and a second click goes back to the table", () => {
    show();
    const chip = (key: string) => screen.getByText(`preparation.requests.chips.${key}`).closest("button")!;
    expect(chip("pending")).toHaveTextContent("1");
    expect(chip("cancel")).toHaveTextContent("2");
    expect(chip("edit")).toHaveTextContent("1");
    expect(chip("rejected")).toHaveTextContent("1");
    expect(screen.getByText("orders-table")).toBeInTheDocument();

    fireEvent.click(chip("rejected"));
    expect(screen.queryByText("orders-table")).not.toBeInTheDocument();
    expect(screen.getByText("#C3")).toBeInTheDocument();
    expect(screen.queryByText("#A1")).not.toBeInTheDocument();
    expect(screen.getByText(/الطلب خرج \(اتشحن\)/)).toBeInTheDocument();

    fireEvent.click(chip("rejected"));
    expect(screen.getByText("orders-table")).toBeInTheDocument();
  });

  it("?requests=pending opens the first chip and reply focuses the request", () => {
    const state = makeState({ requests, setFocusId: jest.fn() });
    show(state, "/?requests=pending");
    expect(screen.getByText("#A1")).toBeInTheDocument();
    fireEvent.click(screen.getByText("preparation.requests.reply"));
    expect(state.setFocusId).toHaveBeenCalledWith("a");
  });

  it("shows the carrier warning with a done button for an approved request", () => {
    const waybillDone = jest.fn().mockResolvedValue(true);
    const approved = makeRequest({
      id: "d",
      status: "APPROVED",
      carrier: { action: "cancel", state: "by_hand" },
    });
    show(makeState({ requests: [approved], waybillDone }), "/?requests=cancel");
    expect(screen.getByText("preparation.requests.carrierCancel")).toBeInTheDocument();
    fireEvent.click(screen.getByText("preparation.requests.carrierDone"));
    expect(waybillDone).toHaveBeenCalledWith("d");
  });

  it("renders only its children when disabled or empty", () => {
    show(makeState({ enabled: false, requests }));
    expect(screen.getByText("orders-table")).toBeInTheDocument();
    expect(screen.queryByText("preparation.requests.chips.pending")).not.toBeInTheDocument();
    cleanup();
    show(makeState({ requests: [] }));
    expect(screen.queryByText("preparation.requests.chips.pending")).not.toBeInTheDocument();
  });
});
