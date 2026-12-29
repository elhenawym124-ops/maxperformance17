// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ShippingCarrierSelector } from "../ShippingCarrierSelector";

vi.mock("../../../../../hooks/useCurrency", () => ({
  useCurrency: () => ({
    formatPrice: (amount: number) => `${amount} EGP`,
  }),
}));

afterEach(() => {
  cleanup();
});

describe("ShippingCarrierSelector", () => {
  const defaultProps = {
    order: { id: "ord-1", total: 600 },
    courierMode: "turbo" as const,
    setCourierMode: vi.fn(),
    setIsManualCourier: vi.fn(),
    turboCompany: { id: "c-turbo", name: "Turbo", integrationMode: "DIRECT", isActive: true },
    qpCompany: { id: "c-qp", name: "QP Express", integrationMode: "DIRECT", isActive: true },
    bostaCompany: { id: "c-bosta", name: "Bosta", integrationMode: "DIRECT", isActive: true },
    customCompanies: [],
    qpSettings: { customerId: "1234" },
    qpNotes: "",
    setQpNotes: vi.fn(),
    manualTracking: "",
    setManualTracking: vi.fn(),
    manualNotes: "",
    setManualNotes: vi.fn(),
    selectedCompanyId: "",
    setSelectedCompanyId: vi.fn(),
    loading: false,
    onTurboDirectShipment: vi.fn(),
    onQpExpressDirectShipment: vi.fn(),
    onBostaDirectShipment: vi.fn(),
    onCreateShipment: vi.fn(),
  };

  it("renders carrier tabs and Turbo direct mode card when courierMode is turbo", () => {
    render(<ShippingCarrierSelector {...defaultProps} />);

    expect(screen.getByText("تربو (Turbo)")).toBeInTheDocument();
    expect(screen.getByText("كيو بي (QP Express)")).toBeInTheDocument();
    expect(screen.getByText("بوستا (Bosta)")).toBeInTheDocument();
    expect(screen.getByText("شحن يدوي / خاص")).toBeInTheDocument();
    expect(screen.getByText("إرسال إلى تربو (Turbo)")).toBeInTheDocument();
  });

  it("triggers onTurboDirectShipment when dispatch button is clicked", () => {
    render(<ShippingCarrierSelector {...defaultProps} />);

    const dispatchBtn = screen.getByText("إرسال وتوليد البوليصة");
    fireEvent.click(dispatchBtn);

    expect(defaultProps.onTurboDirectShipment).toHaveBeenCalled();
  });

  it("switches to manual mode when manual tab is clicked", () => {
    render(<ShippingCarrierSelector {...defaultProps} />);

    const manualTab = screen.getByText("شحن يدوي / خاص");
    fireEvent.click(manualTab);

    expect(defaultProps.setCourierMode).toHaveBeenCalledWith("manual");
    expect(defaultProps.setIsManualCourier).toHaveBeenCalledWith(true);
  });

  it("renders manual mode inputs and triggers onCreateShipment when courierMode is manual", () => {
    render(<ShippingCarrierSelector {...defaultProps} courierMode="manual" />);

    expect(
      screen.getByPlaceholderText("مثال: EXP-982341")
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("اسم المندوب ورقم هاتفه")
    ).toBeInTheDocument();

    const saveBtn = screen.getByText("حفظ بيانات الشحن اليدوي");
    fireEvent.click(saveBtn);

    expect(defaultProps.onCreateShipment).toHaveBeenCalled();
  });

  it("renders a dedicated tab for each active company and excludes inactive ones", () => {
    const companies = [
      { id: "c-turbo", name: "تربو (Turbo)", providerKey: "TURBO", isActive: true },
      { id: "c-lg", name: "LG Express", providerKey: "LG_EXPRESS", isActive: true },
      { id: "c-hashtag", name: "Hashtag Express", providerKey: "HASHTAG", isActive: true },
      { id: "c-inactive", name: "Inactive Carrier", providerKey: "CUSTOM", isActive: false },
    ];

    render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="c-lg"
        selectedCompanyId="c-lg"
      />
    );

    expect(screen.getByText("تربو (Turbo)")).toBeInTheDocument();
    expect(screen.getAllByText("LG Express").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Hashtag Express")).toBeInTheDocument();
    expect(screen.queryByText("Inactive Carrier")).not.toBeInTheDocument();
    expect(screen.getByText("شحن يدوي / خاص")).toBeInTheDocument();

    expect(screen.getByText("شحن الطلب بواسطة LG Express")).toBeInTheDocument();
  });

  it("triggers onCreateShipment when dispatching from a dedicated company card", () => {
    const lgCompany = { id: "c-lg", name: "LG Express", providerKey: "LG_EXPRESS", isActive: true };
    const companies = [lgCompany];

    render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="c-lg"
        selectedCompanyId="c-lg"
      />
    );

    const dispatchBtn = screen.getByText("شحن الطلب بواسطة LG Express");
    fireEvent.click(dispatchBtn);

    expect(defaultProps.onCreateShipment).toHaveBeenCalled();
  });

  it("renders one Turbo tab when there are two active Turbo accounts and keeps the selected account on tab click", () => {
    const setSelectedCompanyId = vi.fn();
    const setCourierMode = vi.fn();
    const companies = [
      {
        id: "turbo-1",
        name: "تربو - الرئيسي",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "turbo-2",
        name: "تربو - فرع القاهرة",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
      { id: "c-bosta", name: "Bosta", providerKey: "BOSTA", isActive: true },
    ];

    render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="turbo"
        selectedCompanyId="turbo-2"
        setSelectedCompanyId={setSelectedCompanyId}
        setCourierMode={setCourierMode}
      />
    );

    const turboTabs = screen.getAllByRole("button", { name: "تربو (Turbo)" });
    expect(turboTabs).toHaveLength(1);

    fireEvent.click(turboTabs[0]);
    expect(setCourierMode).toHaveBeenCalledWith("turbo");
    expect(setSelectedCompanyId).not.toHaveBeenCalled();
  });

  it("renders account selector with default label when two Turbo accounts exist and updates selected account", () => {
    const setSelectedCompanyId = vi.fn();
    const companies = [
      {
        id: "turbo-1",
        name: "تربو - الرئيسي",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "turbo-2",
        name: "تربو - فرع القاهرة",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
    ];

    render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="turbo"
        selectedCompanyId="turbo-1"
        setSelectedCompanyId={setSelectedCompanyId}
      />
    );

    const select = screen.getByLabelText("الحساب") as HTMLSelectElement;
    expect(select).toBeInTheDocument();
    expect(select.value).toBe("turbo-1");
    expect(screen.getByRole("option", { name: "تربو - الرئيسي (افتراضي)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "تربو - فرع القاهرة" })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "turbo-2" } });
    expect(setSelectedCompanyId).toHaveBeenCalledWith("turbo-2");
  });

  it("does not render account selector when only one Turbo account exists", () => {
    const companies = [
      {
        id: "turbo-1",
        name: "تربو - الرئيسي",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
    ];

    const { rerender } = render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="turbo"
        selectedCompanyId="turbo-1"
      />
    );

    expect(screen.queryByLabelText("الحساب")).not.toBeInTheDocument();

    rerender(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={[{ id: "turbo-1", name: "Turbo", providerKey: "TURBO", isActive: true }]}
        courierMode="turbo"
        selectedCompanyId="turbo-1"
      />
    );

    expect(screen.queryByLabelText("الحساب")).not.toBeInTheDocument();
  });

  it("renders one Bosta tab with two active Bosta accounts and keeps the selected account on tab click", () => {
    const setSelectedCompanyId = vi.fn();
    const setCourierMode = vi.fn();
    const companies = [
      {
        id: "bosta-1",
        name: "بوستا - الرئيسي",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "bosta-2",
        name: "بوستا - فرع القاهرة",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
      { id: "c-turbo", name: "Turbo", providerKey: "TURBO", isActive: true },
    ];

    render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="bosta"
        selectedCompanyId="bosta-2"
        setSelectedCompanyId={setSelectedCompanyId}
        setCourierMode={setCourierMode}
      />
    );

    const bostaTabs = screen.getAllByRole("button", { name: "بوستا (Bosta)" });
    expect(bostaTabs).toHaveLength(1);

    fireEvent.click(bostaTabs[0]);
    expect(setCourierMode).toHaveBeenCalledWith("bosta");
    expect(setSelectedCompanyId).not.toHaveBeenCalled();
  });

  it("renders Bosta account selector with default label when two Bosta accounts exist and hides it with one", () => {
    const setSelectedCompanyId = vi.fn();
    const companies = [
      {
        id: "bosta-1",
        name: "بوستا - الرئيسي",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "bosta-2",
        name: "بوستا - فرع القاهرة",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
    ];

    const { rerender } = render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="bosta"
        selectedCompanyId="bosta-1"
        setSelectedCompanyId={setSelectedCompanyId}
      />
    );

    const select = screen.getByLabelText("الحساب") as HTMLSelectElement;
    expect(select).toBeInTheDocument();
    expect(select.id).toBe("bosta-account-select");
    expect(select.value).toBe("bosta-1");
    expect(screen.getByRole("option", { name: "بوستا - الرئيسي (افتراضي)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "بوستا - فرع القاهرة" })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "bosta-2" } });
    expect(setSelectedCompanyId).toHaveBeenCalledWith("bosta-2");

    rerender(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={[companies[0]]}
        courierMode="bosta"
        selectedCompanyId="bosta-1"
        setSelectedCompanyId={setSelectedCompanyId}
      />
    );

    expect(screen.queryByLabelText("الحساب")).not.toBeInTheDocument();
  });

  it("handles both Turbo and Bosta with multiple accounts without leaking selected id across carriers", () => {
    const setSelectedCompanyId = vi.fn();
    const setCourierMode = vi.fn();
    const companies = [
      {
        id: "turbo-1",
        name: "تربو - الرئيسي",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "turbo-2",
        name: "تربو - فرع القاهرة",
        providerKey: "TURBO",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
      {
        id: "bosta-1",
        name: "بوستا - الرئيسي",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "primary" as const,
        isDefaultAccount: true,
      },
      {
        id: "bosta-2",
        name: "بوستا - فرع الجيزة",
        providerKey: "BOSTA",
        integrationMode: "LIVE",
        isActive: true,
        accountRole: "extra" as const,
        isDefaultAccount: false,
      },
    ];

    const { rerender } = render(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="turbo"
        selectedCompanyId="bosta-2"
        setSelectedCompanyId={setSelectedCompanyId}
        setCourierMode={setCourierMode}
      />
    );

    expect(screen.getAllByRole("button", { name: "تربو (Turbo)" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "بوستا (Bosta)" })).toHaveLength(1);
    expect(screen.getByText("إرسال إلى تربو (Turbo)")).toBeInTheDocument();
    expect(screen.queryByText("إرسال فوري إلى شركة بوستا (Bosta)")).not.toBeInTheDocument();

    const turboSelect = screen.getByLabelText("الحساب") as HTMLSelectElement;
    expect(turboSelect.id).toBe("turbo-account-select");
    expect(turboSelect.value).toBe("turbo-1");

    fireEvent.click(screen.getByRole("button", { name: "بوستا (Bosta)" }));
    expect(setCourierMode).toHaveBeenCalledWith("bosta");

    rerender(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="bosta"
        selectedCompanyId="turbo-2"
        setSelectedCompanyId={setSelectedCompanyId}
        setCourierMode={setCourierMode}
      />
    );

    expect(screen.getByText("إرسال فوري إلى شركة بوستا (Bosta)")).toBeInTheDocument();
    expect(screen.queryByText("إرسال إلى تربو (Turbo)")).not.toBeInTheDocument();

    const bostaSelect = screen.getByLabelText("الحساب") as HTMLSelectElement;
    expect(bostaSelect.id).toBe("bosta-account-select");
    expect(bostaSelect.value).toBe("bosta-1");

    setSelectedCompanyId.mockClear();
    rerender(
      <ShippingCarrierSelector
        {...defaultProps}
        companies={companies}
        courierMode="turbo"
        selectedCompanyId="turbo-2"
        setSelectedCompanyId={setSelectedCompanyId}
        setCourierMode={setCourierMode}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "بوستا (Bosta)" }));
    expect(setCourierMode).toHaveBeenCalledWith("bosta");
    expect(setSelectedCompanyId).toHaveBeenCalledWith("bosta-1");
  });
});
