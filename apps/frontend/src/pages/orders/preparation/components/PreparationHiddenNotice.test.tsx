// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../../../locales/ar/sections/preparationExits.json";
import en from "../../../../locales/en/sections/preparationExits.json";
import PreparationHiddenNotice, { type PreparationHiddenNoticeProps } from "./PreparationHiddenNotice";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));

const show = (props: Partial<PreparationHiddenNoticeProps> = {}) => {
  const onShowAll = vi.fn();
  render(
    <MemoryRouter>
      <PreparationHiddenNotice hiddenCount={0} search="" showExitsLink onShowAll={onShowAll} {...props} />
    </MemoryRouter>,
  );
  return onShowAll;
};

describe("PreparationHiddenNotice", () => {
  afterEach(cleanup);

  it("says how many orders the filters hide and brings them back", () => {
    const onShowAll = show({ hiddenCount: 43 });
    expect(screen.getByRole("status")).toHaveTextContent('"count":43');
    fireEvent.click(screen.getByRole("button"));
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });

  it("shows only the report link when nothing is hidden", () => {
    show();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/orders/preparation-exits");
  });

  it("carries the search to the report", () => {
    show({ search: "ORD 12&3" });
    expect(screen.getByRole("link")).toHaveAttribute("href", "/orders/preparation-exits?q=ORD%2012%263");
  });

  it("has its wording in the report's text file, in both languages", () => {
    [ar, en].forEach((texts) => {
      expect(texts.title && texts.hidden && texts.showAll && texts.searchEverywhere).toBeTruthy();
    });
  });

  it("renders nothing for a merchant with nothing hidden", () => {
    show({ showExitsLink: false });
    expect(screen.queryByRole("link")).toBeNull();
  });
});
