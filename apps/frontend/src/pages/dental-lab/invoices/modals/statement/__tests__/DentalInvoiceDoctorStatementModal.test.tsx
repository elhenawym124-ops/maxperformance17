// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import DentalInvoiceDoctorStatementModal from "../../DentalInvoiceDoctorStatementModal";
import * as shared from "../../../../shared";
import * as invoicesTypes from "../../../types/dentalInvoicesTypes";
import * as invoicesSheet from "../../../utils/exportInvoicesSheet";

// Mock sonner
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

// Mock only the download, the rows are the real ones
vi.mock("../../../utils/exportInvoicesSheet", async (importOriginal) => ({
  ...(await importOriginal<typeof invoicesSheet>()),
  downloadInvoicesSheet: vi.fn(),
}));

// Mock shareStatementWhatsApp
vi.mock("../../../types/dentalInvoicesTypes", async (importOriginal) => {
  const actual = await importOriginal<typeof invoicesTypes>();
  return {
    ...actual,
    shareStatementWhatsApp: vi.fn(),
  };
});

const mockDoctor = {
  id: "doc-123",
  name: "د. طارق الحكيم",
  clinicName: "عيادة سمايل لطب الأسنان",
  phone: "01012345678",
} as any;

const mockStatement = {
  totals: {
    totalCards: 5,
    totalUnits: 12,
    invoiced: 24000,
    paid: 14000,
    remaining: 10000,
    invoicesCount: 5,
  },
  invoices: [
    {
      id: "inv-001",
      invoiceNumber: "INV-2026-001",
      caseNumber: "CASE-901",
      patientName: "أحمد كمال",
      workTypeName: "Zirconia Crown",
      unitsCount: 3,
      createdAt: "2026-10-15T10:00:00.000Z",
      total: 6000,
      paid: 4000,
      remaining: 2000,
      status: "PARTIAL",
    },
    {
      id: "inv-002",
      invoiceNumber: "INV-2026-002",
      caseNumber: "CASE-902",
      patientName: "سارة محمود",
      workTypeName: "E-max Veneer",
      unitsCount: 4,
      createdAt: "2026-10-16T12:00:00.000Z",
      total: 8000,
      paid: 8000,
      remaining: 0,
      status: "PAID",
    },
  ],
  cases: [
    {
      caseNumber: "CASE-901",
      patientName: "أحمد كمال",
      workTypeName: "Zirconia Crown",
      status: "DELIVERED",
      total: 6000,
      paid: 4000,
      remaining: 2000,
    },
  ],
} as any;

describe("DentalInvoiceDoctorStatementModal (Batch 348 Modular Deconstruction)", () => {
  const onCloseMock = vi.fn();
  const onBulkPaymentMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(shared, "fetchDoctorStatement").mockResolvedValue(mockStatement);
    vi.spyOn(shared, "fetchDoctorStatementPdf").mockResolvedValue(
      new Blob(["dummy pdf"], { type: "application/pdf" })
    );
    window.print = vi.fn();
    // Mock URL.createObjectURL and revokeObjectURL
    window.URL.createObjectURL = vi.fn(() => "blob:http://localhost/test-blob");
    window.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  const renderModal = () => {
    return render(
      <DentalInvoiceDoctorStatementModal
        doctor={mockDoctor}
        onClose={onCloseMock}
        onBulkPayment={onBulkPaymentMock}
      />
    );
  };

  it("1. renders header, doctor name, and fetches doctor statement", async () => {
    renderModal();

    expect(screen.getByText(/كشف حساب الطبيب: د. طارق الحكيم/)).toBeInTheDocument();
    expect(screen.getAllByText(/عيادة سمايل لطب الأسنان/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/01012345678/).length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(shared.fetchDoctorStatement).toHaveBeenCalledWith(
        expect.objectContaining({ doctorId: "doc-123" })
      );
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
      expect(screen.getByText("INV-2026-002")).toBeInTheDocument();
    });
  });

  it("2. displays totals summary cards accurately", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    expect(screen.getByText("عدد الحالات والوحدات")).toBeInTheDocument();
    expect(screen.getByText("إجمالي المفوتر")).toBeInTheDocument();
    expect(screen.getByText("إجمالي المسدد")).toBeInTheDocument();
    expect(screen.getByText("الرصيد المتبقي المستحق")).toBeInTheDocument();
  });

  it("3. switches tabs between Invoices and Cases", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const casesTabBtn = screen.getByText(/سجل الحالات/);
    fireEvent.click(casesTabBtn);

    expect(screen.getByText("CASE-901")).toBeInTheDocument();
    expect(screen.getByText("DELIVERED")).toBeInTheDocument();

    const invoicesTabBtn = screen.getByText(/سجل الفواتير/);
    fireEvent.click(invoicesTabBtn);
    expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
  });

  it("4. filters by date range and reloads statement", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const fromInput = screen.getByLabelText("تاريخ البداية");
    fireEvent.change(fromInput, { target: { value: "2026-10-01" } });

    await waitFor(() => {
      expect(shared.fetchDoctorStatement).toHaveBeenCalledWith(
        expect.objectContaining({
          doctorId: "doc-123",
          from: new Date("2026-10-01").toISOString(),
        })
      );
    });
  });

  it("5. exports the invoice sheet, one row per case, when clicking Excel button", async () => {
    const doctor = { id: "doc-123", name: "د. طارق الحكيم", clinicName: "عيادة سمايل" };
    vi.spyOn(shared, "fetchDoctorStatement").mockResolvedValue({
      ...mockStatement,
      invoices: [
        {
          ...mockStatement.invoices[0],
          doctor,
          caseDates: { "c-1": "2026-10-14T10:00:00.000Z", "c-2": "2026-10-10T10:00:00.000Z" },
          notes: JSON.stringify({
            isConsolidated: true,
            items: [
              { caseId: "c-1", patientName: "أحمد كمال", doctorName: "د. رحاب", workTypeName: "PFM", unitsCount: 14, unitPrice: 300, discount: 2100, total: 2100 },
              { caseId: "c-2", patientName: "منى", doctorName: "د. طارق الحكيم", workTypeName: "PFM", unitsCount: 2, unitPrice: 300, discount: 0, total: 600 },
            ],
          }),
        },
        {
          ...mockStatement.invoices[1],
          doctor,
          case: { id: "c-3", patientName: "سارة محمود", doctorName: "د. طارق الحكيم", receivedDate: "2026-10-12T10:00:00.000Z", workTypeName: "E-max", unitsCount: 4, unitPrice: 2000 },
        },
      ],
    });
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const excelBtn = screen.getByTitle("تصدير كشف الحساب كملف Excel (.xlsx)");
    fireEvent.click(excelBtn);

    expect(invoicesSheet.downloadInvoicesSheet).toHaveBeenCalledWith(
      [
        expect.objectContaining({ date: "2026-10-10T10:00:00.000Z", clinic: "عيادة سمايل", patient: "منى", units: 2, price: 300, total: 600 }),
        expect.objectContaining({ date: "2026-10-12T10:00:00.000Z", patient: "سارة محمود", type: "E-max", units: 4, price: 2000, total: 8000 }),
        expect.objectContaining({ date: "2026-10-14T10:00:00.000Z", doctor: "د. رحاب", patient: "أحمد كمال", units: 14, total: 2100, discountPercent: 50 }),
      ],
      expect.stringContaining("كشف_حساب_د._طارق_الحكيم"),
      ""
    );
  });

  it("lists, exports and prints the chosen cases, also those with no invoice yet", async () => {
    vi.spyOn(shared, "fetchDoctorStatement").mockResolvedValue({
      ...mockStatement,
      invoices: [
        { ...mockStatement.invoices[0], case: { id: "c-1", patientName: "أحمد كمال", status: "DELIVERED", receivedDate: "2026-10-14T10:00:00.000Z" } },
      ],
    });
    const summary = vi.spyOn(shared, "fetchUninvoicedSummary").mockResolvedValue({
      totalDoctors: 1, totalCases: 1, totalAmount: 600,
      doctors: [{ doctorId: "doc-123", doctorName: "د. طارق الحكيم", casesCount: 1, totalAmount: 600, cases: [
        { id: "c-9", caseNumber: "DL-9", patientName: "هدى", workTypeName: "PFM", status: "DESIGN", unitsCount: 2, unitPrice: 300, total: 600, receivedDate: "2026-10-10T00:00:00.000Z" },
      ] }],
    });
    const pdf = vi.spyOn(shared, "fetchDoctorStatementPdf").mockResolvedValue(new Blob());
    renderModal();
    await waitFor(() => expect(screen.getByText("INV-2026-001")).toBeInTheDocument());
    expect(summary).not.toHaveBeenCalled();

    const choice = screen.getByLabelText("الحالات في الفاتورة");
    fireEvent.change(choice, { target: { value: "PENDING" } });
    await waitFor(() => expect(screen.getByText("هدى")).toBeInTheDocument());
    expect(summary).toHaveBeenCalledWith(true, expect.objectContaining({ doctorId: "doc-123" }));
    expect(screen.queryByText("أحمد كمال")).not.toBeInTheDocument();

    fireEvent.change(choice, { target: { value: "ALL" } });
    expect(screen.getByText("إجمالي المتسلم")).toBeInTheDocument();
    expect(screen.getByText("إجمالي غير المتسلم")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("تصدير كشف الحساب كملف Excel (.xlsx)"));
    expect(invoicesSheet.downloadInvoicesSheet).toHaveBeenLastCalledWith(
      [
        expect.objectContaining({ patient: "أحمد كمال", delivered: true }),
        expect.objectContaining({ patient: "هدى", units: 2, total: 600, delivered: false }),
      ],
      expect.any(String),
      "ALL"
    );
    fireEvent.click(screen.getByText("PDF رسمي"));
    expect(pdf).toHaveBeenCalledWith(expect.objectContaining({ delivery: "ALL" }));
  });

  it("6. calls WhatsApp share function on click", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const waBtn = screen.getByTitle("إرسال كشف الحساب عبر الواتساب");
    fireEvent.click(waBtn);

    expect(invoicesTypes.shareStatementWhatsApp).toHaveBeenCalledWith(
      "د. طارق الحكيم",
      "01012345678",
      mockStatement.totals
    );
  });

  it("7. downloads PDF statement when clicking PDF button", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const pdfBtn = screen.getByTitle("تنزيل كشف الحساب كملف PDF رسمي عالي الدقة");
    fireEvent.click(pdfBtn);

    await waitFor(() => {
      expect(shared.fetchDoctorStatementPdf).toHaveBeenCalledWith(
        expect.objectContaining({ doctorId: "doc-123" })
      );
    });
  });

  it("8. triggers window.print on print click and triggers callbacks for bulk payment and close", async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText("INV-2026-001")).toBeInTheDocument();
    });

    const printBtn = screen.getByTitle("طباعة ورقية نظيفة");
    fireEvent.click(printBtn);
    expect(window.print).toHaveBeenCalled();

    const bulkPayBtn = screen.getByText("تحصيل دفعة");
    fireEvent.click(bulkPayBtn);
    expect(onBulkPaymentMock).toHaveBeenCalled();

    const closeBtn = screen.getByLabelText("إغلاق");
    fireEvent.click(closeBtn);
    expect(onCloseMock).toHaveBeenCalled();
  });
});
