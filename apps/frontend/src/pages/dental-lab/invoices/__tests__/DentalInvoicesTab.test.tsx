// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { act, render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import DentalInvoicesTab from "../../DentalInvoicesTab";
import { addInvoicePayment, cancelInvoicePayments, fetchInvoices, fetchUninvoicedSummary } from "../../shared";
import { downloadInvoicesSheet } from "../utils/exportInvoicesSheet";

// Mock react-i18next
const mockT = (key: string) => {
  const translations: Record<string, string> = {
    "dentalLab.invoices.title": "فواتير معمل الأسنان",
    "dentalLab.invoices.newInvoice": "فاتورة جديدة",
    "dentalLab.invoices.createTitle": "إصدار فاتورة جديدة",
    "dentalLab.invoices.linkCase": "ربط بحالة فنية",
    "dentalLab.invoices.doctorName": "اسم الطبيب",
    "dentalLab.invoices.total": "الإجمالي",
    "dentalLab.invoices.paid": "المسدد",
    "dentalLab.invoices.remaining": "المتبقي",
    "dentalLab.common.status": "الحالة",
    "dentalLab.common.actions": "الإجراءات",
    "dentalLab.common.refresh": "تحديث",
    "dentalLab.common.egp": "ج.م",
    "dentalLab.invoices.noData": "لا توجد فواتير مطابقة",
  };
  return translations[key] || key;
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

// Mock sonner toast
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

// Hoisted mock data
const { mockInvoices, mockDoctors, mockCases, mockUninvoiced } = vi.hoisted(() => {
  const mockInvoices = [
    {
      id: "inv-001",
      invoiceNumber: "INV-1001",
      doctorId: "doc-1",
      doctorName: "د. طارق محمود",
      patientName: "أحمد علي",
      total: 2500,
      paid: 1500,
      remaining: 1000,
      status: "PARTIAL",
      createdAt: "2026-03-01T10:00:00.000Z",
      dueDate: "2026-03-15T00:00:00.000Z",
      notes: "حالة تركيب زركونيا",
      doctor: {
        id: "doc-1",
        name: "د. طارق محمود",
        clinicName: "عيادة النور",
        phone: "01012345678",
      },
      case: {
        id: "case-001",
        caseNumber: "CS-500",
        patientName: "أحمد علي",
        workTypeName: "Zirconia Crown",
        unitsCount: 2,
        unitPrice: 1250,
      },
    },
    {
      id: "inv-002",
      invoiceNumber: "INV-1002",
      doctorId: "doc-2",
      doctorName: "د. سارة فؤاد",
      patientName: "منى خالد",
      total: 1800,
      paid: 1800,
      remaining: 0,
      status: "PAID",
      createdAt: "2026-03-02T12:00:00.000Z",
      notes: "",
      doctor: {
        id: "doc-2",
        name: "د. سارة فؤاد",
        clinicName: "مركز الابتسامة",
        phone: "01198765432",
      },
    },
  ];

  const mockDoctors = [
    {
      id: "doc-1",
      name: "د. طارق محمود",
      clinicName: "عيادة النور",
      phone: "01012345678",
      outstanding: 1000,
      creditLimit: 5000,
    },
    {
      id: "doc-2",
      name: "د. سارة فؤاد",
      clinicName: "مركز الابتسامة",
      phone: "01198765432",
      outstanding: 0,
      creditLimit: 10000,
    },
  ];

  const mockCases = [
    {
      id: "case-001",
      caseNumber: "CS-500",
      patientName: "أحمد علي",
      doctorName: "د. طارق محمود",
      workTypeName: "Zirconia Crown",
      unitsCount: 2,
      unitPrice: 1250,
    },
  ];

  const mockUninvoiced = {
    totalCases: 5,
    totalDoctors: 2,
    totalAmount: 6200,
    doctors: [
      {
        doctorId: "doc-1",
        doctorName: "د. طارق محمود",
        casesCount: 3,
        totalAmount: 3700,
      },
    ],
  };

  return { mockInvoices, mockDoctors, mockCases, mockUninvoiced };
});

vi.mock("../../shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../shared")>();
  return {
    ...actual,
    fetchInvoices: vi.fn().mockResolvedValue(mockInvoices),
    fetchCases: vi.fn().mockResolvedValue({ data: mockCases, total: 1 }),
    fetchDoctors: vi.fn().mockResolvedValue(mockDoctors),
    fetchUninvoicedSummary: vi.fn().mockResolvedValue(mockUninvoiced),
    fetchMonthlySettlements: vi.fn().mockResolvedValue({ settlements: [], summary: null }),
    closeMonthlySettlement: vi.fn().mockResolvedValue({ success: true }),
    reopenMonthlySettlement: vi.fn().mockResolvedValue({ success: true }),
    voidInvoice: vi.fn().mockResolvedValue({ success: true }),
    cancelInvoicePayments: vi.fn().mockResolvedValue({}),
    addInvoicePayment: vi.fn().mockResolvedValue({}),
    fetchInvoicePdf: vi.fn().mockResolvedValue(new Blob(["pdf"], { type: "application/pdf" })),
    fetchInvoicePaymentLink: vi.fn().mockResolvedValue({ configured: false, message: "Not configured" }),
  };
});

vi.mock("../utils/exportInvoicesSheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/exportInvoicesSheet")>()),
  downloadInvoicesSheet: vi.fn(),
}));

const show = (entry = "/dental-lab/invoices") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <DentalInvoicesTab />
    </MemoryRouter>
  );

describe("DentalInvoicesTab Modular Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the main invoices tab title, action buttons, and uninvoiced banner", async () => {
    show();

    // Check title
    expect(await screen.findByText("فواتير معمل الأسنان")).toBeInTheDocument();
    expect(screen.getByText("فاتورة جديدة")).toBeInTheDocument();
    expect(screen.getByText("تصدير Excel")).toBeInTheDocument();
    expect(screen.getByText("تقفيل المستحقات الشهرية")).toBeInTheDocument();

    // Check uninvoiced banner
    expect(await screen.findByText("دورة الفوترة الشهرية وتصفية الحسابات")).toBeInTheDocument();
    expect(screen.getByText("5 حالة معلقة")).toBeInTheDocument();
  });

  it("renders invoices rows with invoice numbers, doctor names, and amounts", async () => {
    show();

    // Check invoice numbers
    expect(await screen.findByText("INV-1001")).toBeInTheDocument();
    expect(screen.getByText("INV-1002")).toBeInTheDocument();

    // Check doctors
    expect(screen.getAllByText("د. طارق محمود").length).toBeGreaterThan(0);
    expect(screen.getByText("د. سارة فؤاد")).toBeInTheDocument();

    // Check status pill
    expect(screen.getByText("عدد الفواتير: 2")).toBeInTheDocument();
  });

  it("shows the day each case came in beside the day of its invoice", async () => {
    const received = (day: string) => `${day}T00:00:00.000Z`;
    const grouped = { isConsolidated: true, items: [{ caseId: "c-2", total: 600 }, { caseId: "c-1", total: 300 }] };
    vi.mocked(fetchInvoices).mockResolvedValueOnce([
      // Made at 1 am in Egypt, when it is still the day before in UTC
      { ...mockInvoices[0], createdAt: "2026-12-26T23:00:00.000Z", case: { ...mockInvoices[0].case, receivedDate: received("2026-12-21") } },
      { ...mockInvoices[1], id: "g", invoiceNumber: "GROUP-1", notes: JSON.stringify(grouped), caseDates: { "c-1": received("2026-12-05"), "c-2": received("2026-12-19") } },
      { ...mockInvoices[1], id: "s", invoiceNumber: "GROUP-2", notes: JSON.stringify(grouped), caseDates: { "c-1": received("2026-12-05"), "c-2": received("2026-12-05") } },
      { ...mockInvoices[1], id: "h", invoiceNumber: "HAND-1" },
    ] as never);
    show();

    await screen.findByText("INV-1001");
    const column = (name: string) => screen.getAllByRole("columnheader").findIndex((th) => th.textContent === name);
    const cell = (number: string, name: string) =>
      screen.getByText(number).closest("tr")!.children[column(name)]!.textContent!.replace(/\u200f/g, "");
    expect(cell("INV-1001", "تاريخ الفاتورة")).toBe("٢٧/١٢/٢٠٢٦");
    expect(cell("INV-1001", "تاريخ الدخول")).toBe("٢١/١٢/٢٠٢٦");
    expect(cell("GROUP-1", "تاريخ الدخول")).toBe("٥/١٢/٢٠٢٦ – ١٩/١٢/٢٠٢٦");
    expect(cell("GROUP-2", "تاريخ الدخول")).toBe("٥/١٢/٢٠٢٦");
    expect(cell("HAND-1", "تاريخ الدخول")).toBe("…");
  });

  it("opens create invoice modal when clicking 'فاتورة جديدة'", async () => {
    show();

    const newBtn = await screen.findByText("فاتورة جديدة");
    fireEvent.click(newBtn);

    expect(await screen.findByText("إصدار فاتورة جديدة")).toBeInTheDocument();
  });

  it("opens invoice detail modal when clicking an invoice row", async () => {
    show();

    const invRow = await screen.findByText("INV-1001");
    fireEvent.click(invRow);

    expect(await screen.findByText("فاتورة #INV-1001")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "العيادة" })).toBeInTheDocument();
    expect(screen.getByText("فاتورة PDF")).toBeInTheDocument();
  });

  it("filters invoices list when typing in search input", async () => {
    show();

    const searchInput = await screen.findByPlaceholderText("بحث برقم الفاتورة، اسم الدكتور، المريض...");
    fireEvent.change(searchInput, { target: { value: "طارق" } });

    expect(searchInput).toHaveValue("طارق");
  });

  describe("cancelling a payment", () => {
    const invoice = (over: object) => ({ ...mockInvoices[1], ...over });
    const at = "2026-03-02T12:00:00.000Z";
    const row = async (number: string) => within((await screen.findByText(number)).closest("tr")!);

    it("shows each button only where it can be used", async () => {
      vi.mocked(fetchInvoices).mockResolvedValueOnce([
        invoice({ id: "a", invoiceNumber: "PAID-1" }),
        invoice({ id: "b", invoiceNumber: "OPEN-1", paid: 0, remaining: 1800, status: "OPEN" }),
        invoice({ id: "c", invoiceNumber: "PART-1", paid: 800, remaining: 1000, status: "PARTIAL" }),
        invoice({ id: "d", invoiceNumber: "VOID-1", status: "VOID" }),
        invoice({ id: "e", invoiceNumber: "ZERO-1", total: 0, paid: 0, remaining: 0, status: "OPEN" }),
      ] as never);
      show();

      const seen: Record<string, boolean[]> = {};
      for (const number of ["PAID-1", "OPEN-1", "PART-1", "VOID-1", "ZERO-1"]) {
        const cells = await row(number);
        seen[number] = ["سداد", "إلغاء السداد"].map((text) => cells.queryByText(text) !== null);
      }
      expect(seen).toEqual({
        "PAID-1": [false, true],
        "OPEN-1": [true, false],
        "PART-1": [true, true],
        "VOID-1": [false, false],
        "ZERO-1": [false, false],
      });
    });

    it("asks first, then cancels and reloads the invoices", async () => {
      vi.mocked(fetchInvoices).mockResolvedValueOnce([
        invoice({ payments: [{ id: "pay-1", amount: 1800, method: "CASH", createdAt: at }] }),
      ] as never);
      show();
      fireEvent.click((await row("INV-1002")).getByText("إلغاء السداد"));
      expect(within(screen.getByRole("dialog")).queryByRole("checkbox")).toBeNull();
      expect(cancelInvoicePayments).not.toHaveBeenCalled();

      const before = vi.mocked(fetchInvoices).mock.calls.length;
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^إلغاء سداد/ }));
      await waitFor(() => expect(cancelInvoicePayments).toHaveBeenCalledWith("inv-002", ["pay-1"]));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(vi.mocked(fetchInvoices).mock.calls.length).toBeGreaterThan(before);
    });

    it("lets one of several payments stay", async () => {
      vi.mocked(fetchInvoices).mockResolvedValueOnce([
        invoice({
          payments: [
            { id: "pay-2", amount: 800, method: "BANK", createdAt: at },
            { id: "pay-1", amount: 1000, method: "CASH", createdAt: at },
          ],
        }),
      ] as never);
      show();
      fireEvent.click((await row("INV-1002")).getByText("إلغاء السداد"));
      const dialog = within(screen.getByRole("dialog"));
      const confirm = () => dialog.getByRole("button", { name: /^إلغاء سداد/ });
      dialog.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
      expect(confirm()).toBeDisabled();

      fireEvent.click(dialog.getByRole("checkbox", { name: /تحويل بنكي/ }));
      fireEvent.click(confirm());
      await waitFor(() => expect(cancelInvoicePayments).toHaveBeenCalledWith("inv-002", ["pay-2"]));
    });
  });

  describe("paying several invoices at once", () => {
    const open = (n: number, over: object = {}) => ({
      ...mockInvoices[1], id: `o${n}`, invoiceNumber: `OPEN-${n}`, total: n * 100, paid: 0, remaining: n * 100, status: "OPEN", ...over,
    });
    const list = [
      open(1),
      open(2, { doctorName: "د. طارق محمود" }),
      open(3, { paid: 100, remaining: 200, status: "PARTIAL" }),
      open(4, { paid: 400, remaining: 0, status: "PAID" }),
      open(5, { status: "VOID" }),
      open(6, { total: 0, remaining: 0 }),
    ];
    const box = (number: string) => screen.queryByRole("checkbox", { name: `تحديد الفاتورة ${number}` });
    const all = () => screen.getByRole("checkbox", { name: "تحديد كل الفواتير غير المسددة" });
    const bar = () => screen.queryByRole("region", { name: "الفواتير المحددة" });
    const start = async (invoices: object[] = list) => {
      vi.mocked(fetchInvoices).mockResolvedValueOnce(invoices as never);
      show();
      await screen.findByText("OPEN-1");
    };
    const pay = () => {
      fireEvent.click(within(bar()!).getByRole("button", { name: "سداد المحدد" }));
      return within(screen.getByRole("dialog"));
    };

    it("offers only invoices with something left to pay", async () => {
      await start();
      expect([1, 2, 3, 4, 5, 6].map((n) => box(`OPEN-${n}`) !== null)).toEqual([true, true, true, false, false, false]);
      expect(bar()).toBeNull();

      fireEvent.click(all());
      expect(bar()).toHaveTextContent("الفواتير المحددة: 3");
      expect(bar()).toHaveTextContent("٥٠٠ ج.م");
      fireEvent.click(box("OPEN-2")!);
      expect(all()).not.toBeChecked();
      expect(bar()).toHaveTextContent("٣٠٠ ج.م");
      expect(screen.queryByText("فاتورة #OPEN-2")).toBeNull();

      fireEvent.click(all());
      fireEvent.click(all());
      expect(bar()).toBeNull();
    });

    it("pays what is left on each chosen invoice, once, after confirming", async () => {
      await start();
      fireEvent.click(box("OPEN-1")!);
      fireEvent.click(box("OPEN-3")!);
      const dialog = pay();
      expect(addInvoicePayment).not.toHaveBeenCalled();
      fireEvent.change(dialog.getByLabelText("طريقة الدفع"), { target: { value: "BANK" } });
      fireEvent.change(dialog.getByLabelText("ملاحظة"), { target: { value: " إيصال 7 " } });
      const confirm = dialog.getByRole("button", { name: /^سداد ٣٠٠/ });
      fireEvent.click(confirm);
      fireEvent.click(confirm);

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      const quiet = { _skipErrorToast: true };
      expect(vi.mocked(addInvoicePayment).mock.calls).toEqual([
        ["o1", { amount: 100, method: "BANK", note: "إيصال 7" }, quiet],
        ["o3", { amount: 200, method: "BANK", note: "إيصال 7" }, quiet],
      ]);
      expect(fetchInvoices).toHaveBeenCalledTimes(2);
      expect(bar()).toBeNull();
    });

    it("names the invoice that was refused, pays the others and keeps it chosen", async () => {
      await start();
      vi.mocked(addInvoicePayment)
        .mockRejectedValueOnce({ response: { data: { error: "المبلغ أكبر من المتبقي على الفاتورة" } } })
        .mockResolvedValueOnce({} as never);
      vi.mocked(fetchInvoices).mockResolvedValueOnce(list as never);
      fireEvent.click(box("OPEN-1")!);
      fireEvent.click(box("OPEN-2")!);
      const dialog = pay();
      fireEvent.click(dialog.getByRole("button", { name: /^سداد ٣٠٠/ }));

      const alert = await dialog.findByRole("alert");
      expect(alert).toHaveTextContent("OPEN-1");
      expect(alert).toHaveTextContent("المبلغ أكبر من المتبقي على الفاتورة");
      expect(alert).not.toHaveTextContent("OPEN-2");
      expect(dialog.getByRole("button", { name: /^سداد ١٠٠/ })).toBeEnabled();
      expect(box("OPEN-2")).not.toBeChecked();
    });

    it("stops when the connection is lost", async () => {
      await start();
      vi.mocked(addInvoicePayment).mockRejectedValueOnce(new Error("Network Error"));
      vi.mocked(fetchInvoices).mockResolvedValueOnce(list as never);
      fireEvent.click(all());
      const dialog = pay();
      fireEvent.click(dialog.getByRole("button", { name: /^سداد ٥٠٠/ }));
      expect(await dialog.findByRole("alert")).toHaveTextContent("الاتصال اتقطع");
      expect(addInvoicePayment).toHaveBeenCalledTimes(1);
      expect(dialog.getByRole("button", { name: /^سداد ٥٠٠/ })).toBeEnabled();
    });

    it("draws a long list near the screen only, and still selects and pays all of it", async () => {
      const watched = new Map<Element, (near: boolean) => void>();
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          constructor(private tell: (changes: object[]) => void) {}
          observe(el: Element) {
            watched.set(el, (isIntersecting) => this.tell([{ isIntersecting, boundingClientRect: { height: 1000 } }]));
          }
          disconnect() {}
        }
      );
      try {
        vi.mocked(fetchInvoices).mockResolvedValueOnce(Array.from({ length: 60 }, (_, i) => open(i + 1)) as never);
        show();
        const drawn = () => screen.getAllByRole("checkbox", { name: /^تحديد الفاتورة/ }).length;
        await waitFor(() => expect(drawn()).toBe(25));
        fireEvent.click(all());
        expect(bar()).toHaveTextContent("الفواتير المحددة: 60");

        const parts = [...watched.entries()];
        expect(parts).toHaveLength(3);
        act(() => {
          parts[0]![1](false);
          parts[2]![1](true);
        });
        expect(drawn()).toBe(10);
        expect(box("OPEN-1")).toBeNull();
        expect(box("OPEN-60")).toBeChecked();

        fireEvent.click(pay().getByRole("button", { name: /^سداد/ }));
        await waitFor(() => expect(addInvoicePayment).toHaveBeenCalledTimes(60));
        await waitFor(() => expect(bar()).toBeNull());
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("never pays an invoice the filters have hidden", async () => {
      await start();
      fireEvent.click(all());
      vi.mocked(fetchInvoices).mockResolvedValueOnce([list[1]] as never);
      fireEvent.click(screen.getByText("غير مسددة", { selector: "button" }));
      await waitFor(() => expect(screen.queryByText("OPEN-1")).toBeNull());
      expect(bar()).toHaveTextContent("الفواتير المحددة: 1");
      fireEvent.click(pay().getByRole("button", { name: /^سداد ٢٠٠/ }));
      await waitFor(() => expect(addInvoicePayment).toHaveBeenCalledTimes(1));
      expect(vi.mocked(addInvoicePayment).mock.calls[0]![0]).toBe("o2");
    });
  });

  it("exports the table as it is, or the chosen cases with those that have no invoice yet", async () => {
    show("/dental-lab/invoices?from=2026-12-01&to=2026-12-30");
    await screen.findByText("INV-1001");
    const exported = () => vi.mocked(downloadInvoicesSheet).mock.lastCall!;

    fireEvent.click(screen.getByText("تصدير Excel"));
    await waitFor(() => expect(downloadInvoicesSheet).toHaveBeenCalledTimes(1));
    expect(exported()[0].length).toBeGreaterThan(0);
    expect(exported()[2]).toBe("");
    expect(vi.mocked(fetchUninvoicedSummary).mock.calls.every(([all]) => !all)).toBe(true);

    vi.mocked(fetchUninvoicedSummary).mockResolvedValueOnce({
      totalDoctors: 1, totalCases: 1, totalAmount: 600,
      doctors: [{ doctorId: "doc-1", doctorName: "د. طارق محمود", casesCount: 1, totalAmount: 600, cases: [
        { id: "c-9", caseNumber: "DL-9", patientName: "هدى", workTypeName: "PFM", status: "DESIGN", total: 600, receivedDate: "2026-12-10T00:00:00.000Z" },
      ] }],
    });
    fireEvent.change(screen.getByLabelText("الحالات في الفاتورة"), { target: { value: "PENDING" } });
    fireEvent.click(screen.getByText("تصدير Excel"));
    await waitFor(() => expect(downloadInvoicesSheet).toHaveBeenCalledTimes(2));
    expect(fetchUninvoicedSummary).toHaveBeenLastCalledWith(true, { doctorId: undefined, from: "2026-12-01", to: "2026-12-30" });
    expect(exported()[0]).toEqual([expect.objectContaining({ patient: "هدى", total: 600, delivered: false })]);
    expect(exported()[2]).toBe("PENDING");
  });

  describe("period filter", () => {
    const lastQuery = () => vi.mocked(fetchInvoices).mock.lastCall?.[0];
    const pressed = (name: string) => screen.getByRole("button", { name }).className.includes("font-bold");

    it("sends the chosen period, and the month buttons fill the same dates", async () => {
      show();
      fireEvent.change(await screen.findByLabelText("من"), { target: { value: "05/12/2025" } });
      fireEvent.change(screen.getByLabelText("إلى"), { target: { value: "10/12/2025" } });
      await waitFor(() => expect(lastQuery()).toMatchObject({ from: "2025-12-05", to: "2025-12-10" }));
      expect(["كل الفترات", "هذا الشهر", "الشهر السابق"].filter(pressed)).toEqual([]);

      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString("en-CA");
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString("en-CA");
      fireEvent.click(screen.getByRole("button", { name: "هذا الشهر" }));
      await waitFor(() => expect(lastQuery()).toMatchObject({ from: first, to: last }));
      expect(screen.getByLabelText("من")).toHaveValue(first.split("-").reverse().join("/"));
      expect(pressed("هذا الشهر")).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "كل الفترات" }));
      await waitFor(() => expect(lastQuery()).toMatchObject({ from: undefined, to: undefined }));
    });

    it("names the period in the WhatsApp summary, whose totals are of that period only", async () => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      show("/dental-lab/invoices?from=2026-03-01&to=2026-03-31");
      await screen.findByText("INV-1001");
      fireEvent.change(screen.getByLabelText("حساب الطبيب:"), { target: { value: "doc-1" } });
      fireEvent.click(await screen.findByText("واتساب"));
      expect(decodeURIComponent(String(open.mock.calls[0]?.[0]))).toContain("ملخص كشف الحساب عن المدة من 01/03/2026 إلى 31/03/2026:");
      open.mockRestore();
    });
  });
});
