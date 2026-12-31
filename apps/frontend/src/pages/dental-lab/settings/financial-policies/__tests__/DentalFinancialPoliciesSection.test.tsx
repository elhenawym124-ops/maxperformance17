// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { toast } from "sonner";
import DentalFinancialPoliciesSection from "../../DentalFinancialPoliciesSection";
import { apiClient } from "@/services/apiClient";

// Same shapes as dentalPolicyController.getPolicies and dentalFinancialController.getPendingPostings
const finance = {
  caseInvoicePosting: "AUTO",
  supplierPaymentPosting: "CONFIRM",
  technicianPayoutPosting: "CONFIRM",
  bomStockConsumption: "MANUAL",
  outsourcePosting: "CONFIRM",
  requiredAccount: false,
  defaultTreasuryAccountId: "tr-101",
  autoEnabledAt: new Date().toISOString(),
};
const invoiceEntry = {
  id: "post-1",
  sourceType: "CASE_INVOICE",
  sourceId: "pay-900",
  direction: "IN",
  amount: "3500",
  status: "PENDING_CONFIRM",
  partyName: "د. أحمد جلال",
  reference: "تحصيل فاتورة INV-DL-450",
  notes: "تحصيل دفعة",
  treasuryAccountId: "tr-101",
  treasuryAccount: { id: "tr-101", name: "خزينة المعمل الرئيسية" },
  createdAt: "2026-10-18T10:00:00Z",
};
const supplierEntry = {
  ...invoiceEntry,
  id: "post-2",
  sourceType: "SUPPLIER_PAYMENT",
  direction: "OUT",
  amount: "800",
  partyName: "مورد الزيركون",
  reference: "سداد مورد مورد الزيركون - PAY-7",
  treasuryAccountId: null,
  treasuryAccount: null,
};

const ownErrors = { _skipErrorToast: true };

describe("DentalFinancialPoliciesSection", () => {
  let pending: unknown[];
  let failLoading: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    pending = [invoiceEntry, supplierEntry];
    failLoading = false;
    vi.spyOn(toast, "success").mockImplementation(() => "");
    vi.spyOn(toast, "error").mockImplementation(() => "");
    vi.spyOn(apiClient, "get").mockImplementation(((url: string) => {
      if (failLoading) return Promise.reject(new Error("offline"));
      if (url === "/dental-lab/policies") {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              policies: { assignment: {}, finance },
              treasuryAccounts: [
                { id: "tr-101", name: "خزينة المعمل الرئيسية", balance: "50000" },
                { id: "tr-102", name: "حساب البنك التجاري", balance: "120000" },
              ],
            },
          },
        });
      }
      if (url === "/dental-lab/financial/postings/pending") {
        return Promise.resolve({
          data: { success: true, data: { items: pending, totalCount: pending.length, totalAmount: 4300 } },
        });
      }
      return Promise.reject(new Error("Not found"));
    }) as never);
    vi.spyOn(apiClient, "put").mockImplementation(((_url: string, body: { finance: object }) =>
      Promise.resolve({ data: { success: true, data: { finance: { ...finance, ...body.finance } } } })) as never);
    vi.spyOn(apiClient, "post").mockResolvedValue({
      data: {
        success: true,
        data: { posting: { treasuryAccountId: "tr-101" }, treasuryTransaction: { runningBalance: 53500 } },
      },
    } as never);
  });

  afterEach(() => {
    cleanup();
  });

  const open = async () => {
    render(<DentalFinancialPoliciesSection />);
    await screen.findByText("حفظ إعدادات الترحيل");
  };
  const row = (party: string) => within(screen.getByText(party).closest("tr") as HTMLElement);
  const selects = () => screen.getAllByRole("combobox") as HTMLSelectElement[];

  it("shows the waiting entries, the treasuries and the saved settings", async () => {
    await open();
    expect(screen.getByText(/فترة الأمان التجريبية/)).toBeInTheDocument();
    expect(screen.getByText("2 حركة معلقة")).toBeInTheDocument();

    const invoice = row("د. أحمد جلال");
    expect(invoice.getByText("تحصيل فاتورة")).toBeInTheDocument();
    expect(invoice.getByText("وارد")).toBeInTheDocument();
    expect(invoice.getByText("٣٬٥٠٠ ج.م")).toBeInTheDocument();
    expect(invoice.getByText("خزينة المعمل الرئيسية")).toBeInTheDocument();
    expect(invoice.getByText("تحصيل فاتورة INV-DL-450")).toBeInTheDocument();
    expect(row("مورد الزيركون").getByText("منصرف")).toBeInTheDocument();

    expect(selects().map((s) => s.value)).toEqual(["tr-101", "AUTO", "CONFIRM", "CONFIRM", "MANUAL", "CONFIRM"]);
    expect(screen.getByText(/حساب البنك التجاري \(120,000 ج.م\)/)).toBeInTheDocument();
  });

  it("saves the changed settings under the names the server reads", async () => {
    await open();
    fireEvent.change(selects()[0]!, { target: { value: "tr-102" } });
    fireEvent.change(selects()[1]!, { target: { value: "CONFIRM" } });
    fireEvent.click(screen.getByText("حفظ إعدادات الترحيل"));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("تم حفظ إعدادات الترحيل"));
    expect(apiClient.put).toHaveBeenCalledWith("/dental-lab/policies", {
      finance: {
        caseInvoicePosting: "CONFIRM",
        supplierPaymentPosting: "CONFIRM",
        technicianPayoutPosting: "CONFIRM",
        bomStockConsumption: "MANUAL",
        outsourcePosting: "CONFIRM",
        defaultTreasuryAccountId: "tr-102",
      },
    }, ownErrors);
    expect(selects()[0]!.value).toBe("tr-102");
    // nothing is AUTO any more, so the seven-day notice goes away
    expect(screen.queryByText(/فترة الأمان التجريبية/)).not.toBeInTheDocument();
  });

  it("confirms an entry into its own treasury, then removes it and updates the balance", async () => {
    await open();
    fireEvent.click(row("د. أحمد جلال").getByText("تأكيد الترحيل"));

    await waitFor(() => expect(screen.queryByText("د. أحمد جلال")).not.toBeInTheDocument());
    expect(apiClient.post).toHaveBeenCalledWith("/dental-lab/financial/postings/post-1/confirm", {
      treasuryAccountId: undefined,
    }, ownErrors);
    expect(screen.getByText("1 حركة معلقة")).toBeInTheDocument();
    expect(screen.getByText(/خزينة المعمل الرئيسية \(53,500 ج.م\)/)).toBeInTheDocument();
  });

  it("confirms an entry without a treasury into the default one", async () => {
    await open();
    fireEvent.click(row("مورد الزيركون").getByText("تأكيد الترحيل"));
    await waitFor(() =>
      expect(apiClient.post).toHaveBeenCalledWith("/dental-lab/financial/postings/post-2/confirm", {
        treasuryAccountId: "tr-101",
      }, ownErrors),
    );
  });

  it("shows the server's message and refreshes the list when an entry was already handled", async () => {
    await open();
    vi.spyOn(apiClient, "post").mockRejectedValue({
      response: { data: { error: "لا يمكن ترحيل حركة مالية ملغاة" } },
    });
    pending = [supplierEntry];
    fireEvent.click(row("د. أحمد جلال").getByText("تأكيد الترحيل"));
    await waitFor(() => expect(screen.queryByText("د. أحمد جلال")).not.toBeInTheDocument());
    expect(toast.error).toHaveBeenCalledWith("لا يمكن ترحيل حركة مالية ملغاة");
  });

  it("cancels an entry only after the confirmation window", async () => {
    await open();
    fireEvent.click(row("د. أحمد جلال").getByText("إلغاء"));
    fireEvent.click(await screen.findByText("رجوع"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(apiClient.post).not.toHaveBeenCalled();

    fireEvent.click(row("د. أحمد جلال").getByText("إلغاء"));
    fireEvent.click(await screen.findByText("إلغاء الترحيل"));
    await waitFor(() => expect(screen.queryByText("د. أحمد جلال")).not.toBeInTheDocument());
    expect(apiClient.post).toHaveBeenCalledWith("/dental-lab/financial/postings/post-1/void", {
      reason: "إلغاء يدوي من الإعدادات",
    }, ownErrors);
  });

  it("hides the form when loading fails, so defaults can't be saved over the real settings", async () => {
    failLoading = true;
    render(<DentalFinancialPoliciesSection />);
    const retry = await screen.findByText("إعادة المحاولة");
    expect(screen.queryByText("حفظ إعدادات الترحيل")).not.toBeInTheDocument();

    failLoading = false;
    fireEvent.click(retry);
    expect(await screen.findByText("حفظ إعدادات الترحيل")).toBeInTheDocument();
  });

  it("displays clean empty state without emoji when there are no pending postings", async () => {
    pending = [];
    await open();
    expect(screen.getByText("لا توجد حركات مالية معلقة بانتظار الاعتماد حالياً")).toBeInTheDocument();
  });
});
