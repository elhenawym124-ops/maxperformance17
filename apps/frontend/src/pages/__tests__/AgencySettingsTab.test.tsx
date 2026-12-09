/* @vitest-environment jsdom */

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgencySettingsTab } from "../agency/dashboard/AgencySettingsTab";
import { AgencySettings, DEFAULT_AGENCY_SETTINGS } from "../agency/dashboard/types";

const settings: AgencySettings = {
  ...DEFAULT_AGENCY_SETTINGS,
  profile: {
    ...DEFAULT_AGENCY_SETTINGS.profile,
    agencyName: "وكالة الاختبار",
  },
};

afterEach(() => cleanup());

describe("AgencySettingsTab", () => {
  it("renders the agency settings sections with the saved values", () => {
    render(
      <AgencySettingsTab
        settings={settings}
        saving={false}
        onSave={vi.fn()}
        financePolicyState={null}
        onOpenFinancePolicy={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "إعدادات الوكالة" })).toBeTruthy();
    expect(screen.getByText("ملف الوكالة")).toBeTruthy();
    expect(screen.getByText("الفوترة والتحصيل")).toBeTruthy();
    expect(screen.getByText("التشغيل والموافقات")).toBeTruthy();
    expect((screen.getByLabelText("اسم الوكالة على الفواتير") as HTMLInputElement).value).toBe(
      "وكالة الاختبار",
    );
  });

  it("saves the edited profile and billing values", () => {
    const onSave = vi.fn();
    render(
      <AgencySettingsTab
        settings={settings}
        saving={false}
        onSave={onSave}
        financePolicyState={null}
        onOpenFinancePolicy={vi.fn()}
      />,
    );

    const saveButton = screen.getByRole("button", { name: "حفظ الإعدادات" }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("اسم الوكالة على الفواتير"), {
      target: { value: "وكالة النمو" },
    });
    fireEvent.change(screen.getByLabelText("بادئة رقم الفاتورة"), {
      target: { value: "h2m" },
    });
    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({ agencyName: "وكالة النمو" }),
        billing: expect.objectContaining({ invoicePrefix: "H2M" }),
      }),
    );
  });

  it("opens the treasury policy dialog from the finance section", () => {
    const onOpenFinancePolicy = vi.fn();
    render(
      <AgencySettingsTab
        settings={settings}
        saving={false}
        onSave={vi.fn()}
        financePolicyState={null}
        onOpenFinancePolicy={onOpenFinancePolicy}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "إعدادات الخزينة" }));
    expect(onOpenFinancePolicy).toHaveBeenCalledTimes(1);
  });
});
