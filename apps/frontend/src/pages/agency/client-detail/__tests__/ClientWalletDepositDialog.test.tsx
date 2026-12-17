import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockGet = jest.fn();
const mockPost = jest.fn();

jest.mock("../../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

const mockUploadProductImage = jest.fn();

jest.mock("../../../../services/uploadService", () => ({
  __esModule: true,
  default: {
    uploadProductImage: (...args: unknown[]) => mockUploadProductImage(...args),
  },
}));

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));

import { ClientWalletDepositDialog } from "../ClientWalletDepositDialog";

const renderDialog = () =>
  render(
    <ClientWalletDepositDialog
      open
      onOpenChange={jest.fn()}
      clientId="cli_1"
      clientName="عميل تجربة"
      onDone={jest.fn()}
    />,
  );

describe("ClientWalletDepositDialog", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockUploadProductImage.mockReset();
    mockGet.mockResolvedValue({
      data: { success: true, data: { modeEffective: "OFF", policy: {} } },
    });
  });

  it("يرفع صورة الإيصال ويبعت رابطها مع الشحن", async () => {
    mockUploadProductImage.mockResolvedValue({
      success: true,
      data: {
        url: "/uploads/products/receipt.webp",
        fullUrl: "https://maxp.online/uploads/products/receipt.webp",
      },
    });
    mockPost.mockResolvedValue({
      data: { success: true, treasury: { status: "OFF" } },
    });

    const { container } = renderDialog();
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).toBeTruthy();
    expect(screen.getByText("إرفاق صورة")).toBeInTheDocument();

    const file = new File(["img"], "receipt.png", { type: "image/png" });
    fireEvent.change(fileInput as HTMLInputElement, { target: { files: [file] } });

    await waitFor(() => expect(mockUploadProductImage).toHaveBeenCalledWith(file));
    const receiptLink = await screen.findByRole("link", { name: /عرض صورة الإيصال/ });
    expect(receiptLink).toHaveAttribute(
      "href",
      "https://maxp.online/uploads/products/receipt.webp",
    );
    expect(screen.getByText("تغيير الصورة")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المبلغ/), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "شحن المحفظة" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      amount: 250,
      kind: "ADVANCE",
      receiptUrl: "https://maxp.online/uploads/products/receipt.webp",
    });
  });

  it("يعرض اختيار الخزينة ويبعت الخزينة المختارة مع الشحن", async () => {
    mockGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          modeEffective: "SUGGEST",
          policy: { defaultTreasuryAccountId: "acc_default" },
          treasuryAccounts: [
            {
              id: "acc_default",
              name: "الخزينة الرئيسية",
              type: "CASH",
              currency: "EGP",
              balance: 1000,
              isDefault: true,
            },
            {
              id: "acc_bank",
              name: "حساب البنك",
              type: "BANK",
              currency: "EGP",
              balance: 5000,
              isDefault: false,
            },
          ],
        },
      },
    });
    mockPost.mockResolvedValue({
      data: { success: true, treasury: { status: "PENDING_CONFIRM" } },
    });

    renderDialog();
    expect(await screen.findByText("الخزينة")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/المبلغ/), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "شحن المحفظة" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      amount: 250,
      kind: "ADVANCE",
      treasuryAccountId: "acc_default",
    });
  });

  it("يبعت الخزينة اللي المستخدم اختارها من القائمة", async () => {
    mockGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          modeEffective: "SUGGEST",
          policy: { defaultTreasuryAccountId: "acc_default" },
          treasuryAccounts: [
            {
              id: "acc_default",
              name: "الخزينة الرئيسية",
              type: "CASH",
              currency: "EGP",
              balance: 1000,
              isDefault: true,
            },
            {
              id: "acc_bank",
              name: "حساب البنك",
              type: "BANK",
              currency: "EGP",
              balance: 5000,
              isDefault: false,
            },
          ],
        },
      },
    });
    mockPost.mockResolvedValue({
      data: { success: true, treasury: { status: "PENDING_CONFIRM" } },
    });

    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("الخزينة");
    const treasuryTrigger = screen.getByRole("combobox", { name: "الخزينة" });
    await user.click(treasuryTrigger);
    const bankOption = await screen.findByRole("option", { name: /حساب البنك/ });
    await user.click(bankOption);

    fireEvent.change(screen.getByLabelText(/المبلغ/), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "شحن المحفظة" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      amount: 250,
      treasuryAccountId: "acc_bank",
    });
  });

  it("يخفي اختيار الخزينة لما الترحيل للخزينة مقفول", async () => {
    mockGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          modeEffective: "OFF",
          policy: {},
          treasuryAccounts: [
            { id: "acc_default", name: "الخزينة الرئيسية", type: "CASH", currency: "EGP", balance: 1000 },
          ],
        },
      },
    });

    renderDialog();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(screen.queryByText("الخزينة")).toBeNull();
  });

  it("يرفض الملف اللي مش صورة من غير ما يرفعه", async () => {
    const { container } = renderDialog();
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    const file = new File(["doc"], "receipt.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput as HTMLInputElement, { target: { files: [file] } });

    expect(await screen.findByText("الملف لازم يكون صورة")).toBeInTheDocument();
    expect(mockUploadProductImage).not.toHaveBeenCalled();
  });

  it("يعرض خطأ لما الرفع يفشل", async () => {
    mockUploadProductImage.mockResolvedValue({ success: false, error: "Only image files are allowed!" });
    const { container } = renderDialog();
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    const file = new File(["img"], "receipt.png", { type: "image/png" });
    fireEvent.change(fileInput as HTMLInputElement, { target: { files: [file] } });

    expect(await screen.findByText("فشل رفع الصورة")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /عرض صورة الإيصال/ })).toBeNull();
  });
});
