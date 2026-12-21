// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { ReturnDetailsTab, type ReturnDetailsTabProps } from "../ReturnDetailsTab";
import type { ReturnRequest, ReturnShippingCompany, ReturnType } from "../../../../services/returnService";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        "returns.k_201": "مراجعة وتعديل بيانات الطلب",
        "returns.k_202": "الجهة المسؤولة",
        "returns.k_154": "سبب الإرجاع",
        "returns.k_156": "ملاحظات العميل",
        "returns.k_207": "ملاحظات الإدارة",
        "returns.k_254": "شركة الشحن",
        "returns.k_255": "نوع المرتجع",
        "returns.k_256": "التكلفة التقديرية",
        "returns.k_228": "تكلفة الشحن الراجع",
        "returns.k_229": "صافي التسوية",
        "returns.k_30": "-- اختر --",
        "returns.k_party_placeholder": "-- اختر الجهة --",
      };
      return map[key] || key;
    },
  }),
}));

afterEach(() => {
  cleanup();
});

// Amounts render as an LTR-isolated span: <span dir="ltr"><span>50</span> <span>EGP</span></span>
const amount = (text: string) => (_: string, el: Element | null) =>
  el?.getAttribute("dir") === "ltr" && el.textContent === text;

describe("ReturnDetailsTab", () => {
  const mockRequest = {
    id: "ret-1",
    orderId: "ord-1",
    order: {
      id: "ord-1",
      orderNumber: "ORD-998877",
      currency: "EGP",
      codDepositPaid: true,
      codDepositAmount: 50,
      codDepositRefunded: false,
    } as unknown as NonNullable<ReturnRequest["order"]>,
    responsibleParty: "CUSTOMER",
    shippingReturnCost: 40,
    settlementAmount: 310,
    productCondition: "بحالة جيدة",
  } as ReturnRequest;

  const mockShippingCompanies: ReturnShippingCompany[] = [
    {
      id: "sc-1",
      name: "بوسطة",
      returnTypes: [{ id: "rt-1", name: "استبدال فوري", returnCost: 35 }] as unknown as ReturnType[],
    } as ReturnShippingCompany,
  ];

  const defaultProps: ReturnDetailsTabProps = {
    request: mockRequest,
    responsibleParty: "CUSTOMER",
    setResponsibleParty: vi.fn(),
    responsiblePartyOptions: [
      { value: "CUSTOMER", label: "العميل" },
      { value: "COMPANY", label: "الشركة" },
    ],
    reasonId: "reas-1",
    setReasonId: vi.fn(),
    reasons: [
      {
        id: "reas-1",
        reason: "مقاس غير مناسب",
        categoryId: "cat-1",
        category: { defaultRole: "CUSTOMER" },
      },
    ],
    categories: [{ id: "cat-1", name: "مقاسات", defaultRole: "CUSTOMER" }],
    customerNotes: "الطلب وصل بمقاس أصغر",
    setCustomerNotes: vi.fn(),
    adminNotes: "تم التأكيد مع العميل",
    setAdminNotes: vi.fn(),
    shippingCompanyId: "sc-1",
    handleShippingCompanyChange: vi.fn(),
    shippingCompanies: mockShippingCompanies,
    returnTypeId: "rt-1",
    handleReturnTypeChange: vi.fn(),
    returnTypes: [{ id: "rt-1", name: "استبدال فوري", returnCost: 35 }] as unknown as ReturnType[],
    getSuggestedCost: vi.fn(() => 35),
    shippingReturnCost: "40",
    setShippingReturnCost: vi.fn(),
    settlementAmount: "310",
    setSettlementAmount: vi.fn(),
  };

  it("renders financial summary bar with deposit and settlement values", () => {
    render(<ReturnDetailsTab {...defaultProps} />);

    expect(screen.getByText("التسوية المالية")).toBeInTheDocument();
    expect(screen.getByText(amount("50 EGP"))).toBeInTheDocument();
    expect(screen.getByText("لم تسترد")).toBeInTheDocument();
    expect(screen.getByText(amount("40 EGP"))).toBeInTheDocument();
    expect(screen.getByText(amount("310 EGP"))).toBeInTheDocument();
    expect(screen.getByText("بحالة جيدة")).toBeInTheDocument();
  });

  it("renders review fields and handles input changes", () => {
    render(<ReturnDetailsTab {...defaultProps} />);

    expect(screen.getByText("مراجعة وتعديل بيانات الطلب")).toBeInTheDocument();
    expect(screen.getByDisplayValue("الطلب وصل بمقاس أصغر")).toBeInTheDocument();
    expect(screen.getByDisplayValue("تم التأكيد مع العميل")).toBeInTheDocument();

    const notesInput = screen.getByDisplayValue("الطلب وصل بمقاس أصغر");
    fireEvent.change(notesInput, { target: { value: "ملاحظة جديدة" } });
    expect(defaultProps.setCustomerNotes).toHaveBeenCalledWith("ملاحظة جديدة");
  });

  it("renders shipping and settlement inputs and suggested cost", () => {
    render(<ReturnDetailsTab {...defaultProps} />);

    expect(screen.getByText(amount("35 EGP"))).toBeInTheDocument();
    expect(screen.getByDisplayValue("40")).toBeInTheDocument();
    expect(screen.getByDisplayValue("310")).toBeInTheDocument();

    const costInput = screen.getByDisplayValue("40");
    fireEvent.change(costInput, { target: { value: "45" } });
    expect(defaultProps.setShippingReturnCost).toHaveBeenCalledWith("45");
  });

  it("keeps the saved reason selected when it belongs to another party's category", () => {
    render(
      <ReturnDetailsTab
        {...defaultProps}
        responsibleParty="SHIPPING"
        reasonId="reas-store"
        reasons={[
          ...defaultProps.reasons,
          { id: "reas-store", reason: "الخامه وحشه", categoryId: "cat-store" },
        ]}
        categories={[
          ...defaultProps.categories,
          { id: "cat-store", name: "المخزن", defaultRole: "STORE" },
        ]}
      />,
    );

    expect(screen.getByDisplayValue("الخامه وحشه")).toBeInTheDocument();
  });

  it("applies the suggested shipping cost when the field differs", () => {
    const setShippingReturnCost = vi.fn();
    render(<ReturnDetailsTab {...defaultProps} setShippingReturnCost={setShippingReturnCost} />);

    fireEvent.click(screen.getByRole("button", { name: "تطبيق" }));
    expect(setShippingReturnCost).toHaveBeenCalledWith("35");
  });

  it("hides the apply button when the field already matches the suggestion", () => {
    render(<ReturnDetailsTab {...defaultProps} shippingReturnCost="35" />);

    expect(screen.getByText(amount("35 EGP"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تطبيق" })).not.toBeInTheDocument();
  });

  it("uses the party placeholder and hides reason descriptions that repeat the reason", () => {
    render(
      <ReturnDetailsTab
        {...defaultProps}
        reasons={[
          ...defaultProps.reasons,
          { id: "reas-dup", reason: "مرتجع بسبب الشحن", description: "مرتجع بسبب الشحن", categoryId: "cat-1" },
          { id: "reas-desc", reason: "لون مختلف", description: "غير مطابق للصورة", categoryId: "cat-1" },
        ]}
      />,
    );

    expect(screen.getByRole("option", { name: "-- اختر الجهة --" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "مرتجع بسبب الشحن" })).toBeInTheDocument();
    expect(screen.queryByText("مرتجع بسبب الشحن - مرتجع بسبب الشحن")).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "لون مختلف - غير مطابق للصورة" })).toBeInTheDocument();
  });
});
