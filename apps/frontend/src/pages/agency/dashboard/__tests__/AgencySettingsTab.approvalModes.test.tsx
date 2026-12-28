// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AgencySettingsTab } from "../AgencySettingsTab";
import { DEFAULT_AGENCY_SETTINGS } from "../types";

afterEach(cleanup);

describe("AgencySettingsTab per-action approval modes", () => {
  it("renders per-action approval settings with financial-sensitive badges and saves updates", () => {
    const onSave = vi.fn();
    render(
      <AgencySettingsTab
        settings={DEFAULT_AGENCY_SETTINGS}
        saving={false}
        onSave={onSave}
        financePolicyState={null}
        onOpenFinancePolicy={vi.fn()}
      />,
    );

    expect(screen.getByText("وضع الموافقات لكل إجراء")).toBeTruthy();
    expect(screen.getByText("تسجيل دفعة مالية من عميل")).toBeTruthy();
    expect(screen.getAllByText(/مالي حساس · بشري افتراضياً/).length).toBeGreaterThan(0);

    // Trigger settings save with customized approvalModes via state update
    const initialWithLimited = {
      ...DEFAULT_AGENCY_SETTINGS,
      approvalModes: {
        ...DEFAULT_AGENCY_SETTINGS.approvalModes,
        agency_payment_record: { mode: "AUTO_WITH_LIMITS" as const, maxAmount: 1500, maxDailyCount: 3 },
      },
    };
    cleanup();
    render(
      <AgencySettingsTab
        settings={initialWithLimited}
        saving={false}
        onSave={onSave}
        financePolicyState={null}
        onOpenFinancePolicy={vi.fn()}
      />,
    );

    expect(screen.getByText(/هذا الإجراء مالي حساس وتفعيله تلقائياً يتم على مسؤولية المالك/)).toBeTruthy();
    const amountInput = screen.getByLabelText("سقف المبلغ لـ تسجيل دفعة مالية من عميل") as HTMLInputElement;
    expect(amountInput.value).toBe("1500");

    fireEvent.change(amountInput, { target: { value: "2500" } });
    fireEvent.click(screen.getByRole("button", { name: /حفظ الإعدادات/ }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].approvalModes.agency_payment_record).toEqual({
      mode: "AUTO_WITH_LIMITS",
      maxAmount: 2500,
      maxDailyCount: 3,
    });
  });
});
