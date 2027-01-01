import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { PreparationCancelButton } from "./PreparationCancelButton";
import { cancelFromPreparation } from "./api";
import { cancellationService } from "../../../../services/cancellationService";

let mockUser: any;
jest.mock("../../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("./usePreparationRequests", () => ({ useInvalidatePrepRequests: () => jest.fn() }));
jest.mock("./api", () => ({
  cancelFromPreparation: jest.fn(),
  prepRequestErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
jest.mock("../../../../services/cancellationService", () => ({ cancellationService: { getReasons: jest.fn() } }));

const order = {
  orderNumber: "1001",
  itemInsights: [{ displayName: "تيشيرت", color: "أسود", size: "L", quantityNumber: 2 }],
} as any;
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PreparationCancelButton order={order} disabled={false} />
    </QueryClientProvider>,
  );
const K = "preparation.requests.";

describe("PreparationCancelButton", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { role: "AGENT", companyId: "c1", permissions: ["orders.status.change"] };
    (cancellationService.getReasons as jest.Mock).mockResolvedValue({ data: [{ id: "1", reason: "خلص" }] });
    (cancelFromPreparation as jest.Mock).mockResolvedValue({ action: "cancel", state: "by_hand" });
  });

  it("is not there without the permission to change an order's status", () => {
    mockUser = { role: "AGENT", companyId: "c1", permissions: ["orders.preparation.manage"] };
    show();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the pieces, asks for a reason, then cancels and says what is left at the carrier", async () => {
    show();
    fireEvent.click(screen.getByText(`${K}cancelOrder`));
    expect(await screen.findByText(/تيشيرت/)).toBeTruthy();
    // "Cancel" on the way out would read as cancelling the order.
    expect(screen.getByText(`${K}back`)).toBeTruthy();

    fireEvent.click(screen.getByText(`${K}cancelConfirm`));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(cancelFromPreparation).not.toHaveBeenCalled();

    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "خلص" } });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "آخر قطعة" } });
    fireEvent.click(screen.getByText(`${K}cancelConfirm`));
    await waitFor(() => expect(cancelFromPreparation).toHaveBeenCalledWith("1001", "خلص - آخر قطعة"));
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(screen.queryByText(`${K}cancelConfirm`)).toBeNull();
  });
});
