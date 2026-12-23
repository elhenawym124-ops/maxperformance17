jest.mock("../../../../i18n", () => ({
  __esModule: true,
  default: { t: (key: string) => key },
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { PreparationTabsBar } from "../components/PreparationTabsBar";

const renderTabs = (
  statusCounts: Record<string, number>,
  filterTabs: { statusCode: string; name: string }[],
  visibleOrdersCount = 0,
) =>
  render(
    <PreparationTabsBar
      activeFilter="ALL"
      statusCounts={statusCounts}
      filterTabs={filterTabs}
      visibleOrdersCount={visibleOrdersCount}
      localSearch=""
      setLocalSearch={jest.fn()}
      showAdvanced={false}
      setShowAdvanced={jest.fn()}
      hasAdvancedFilters={false}
      hasActiveFilters={false}
      resetAll={jest.fn()}
      visibleFilterSections={["tabs"]}
      onFilterChange={jest.fn()}
    />,
  );

const buttonFor = (name: string) => screen.getByText(name).closest("button") as HTMLElement;

describe("PreparationTabsBar counts", () => {
  test("uses each tab's own count without rolling custom or unrepresented statuses into it", () => {
    renderTabs(
      {
        BDONKODTERBO: 6,
        PENDING_PREPARATION: 4,
        CONFIRMED: 4,
      },
      [
        { statusCode: "BDONKODTERBO", name: "بدون كود تروب" },
        { statusCode: "PENDING_PREPARATION", name: "في انتظار التجهيز" },
      ],
      10,
    );

    expect(buttonFor("بدون كود تروب")).toHaveTextContent("6");
    expect(buttonFor("في انتظار التجهيز")).toHaveTextContent("4");
    expect(buttonFor("preparation.filters.allStages")).toHaveTextContent("10");
  });

  test("shows zero for a tab with no matching rows instead of borrowing another status count", () => {
    renderTabs(
      { BDONKODTERBO: 6 },
      [
        { statusCode: "PENDING_PREPARATION", name: "في انتظار التجهيز" },
        { statusCode: "BDONKODTERBO", name: "بدون كود تروب" },
      ],
      6,
    );

    expect(buttonFor("في انتظار التجهيز")).toHaveTextContent("0");
    expect(buttonFor("بدون كود تروب")).toHaveTextContent("6");
  });
});
