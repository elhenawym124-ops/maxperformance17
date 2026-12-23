// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CarrierStagesBar } from "../CarrierStagesBar";

afterEach(() => {
  cleanup();
});

const counts = {
  all: 9803,
  incomplete: 12,
  turbo_sent: 48,
  processing: 391,
  out_for_delivery: 2076,
  delayed: 233,
  delivered: 2076,
  returned_to_company: 2035,
  returned_to_customer: 17,
  returned_destroyed: 8,
  returned_missing: 3,
  returned_resent: 51,
  remitted: 640,
  returned_received: 77,
  cancelled: 120,
  archived: 4,
};

const renderBar = (over: Record<string, unknown> = {}) => {
  const onSelectStage = vi.fn();
  render(
    <CarrierStagesBar
      selectedStage="ALL"
      onSelectStage={onSelectStage}
      stageCounts={counts}
      onOpenCreateShipment={vi.fn()}
      {...over}
    />
  );
  return { onSelectStage };
};

describe("CarrierStagesBar", () => {
  it("shows the seven daily stages inline with their counts", () => {
    renderBar();

    ["كل الشحنات", "غير مكتملة", "قيد الإنتظار", "قيد التنفيذ", "مسلمة للمندوب", "مؤجلة مع المندوب"].forEach(
      (label) => expect(screen.getByRole("button", { name: new RegExp(label) })).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: /تم التسليم/ })).toHaveTextContent("2076");
    expect(screen.getByRole("button", { name: /كل الشحنات/ })).toHaveTextContent("9803");
  });

  it("keeps the return stages behind the menu until it is opened", () => {
    const { onSelectStage } = renderBar();

    expect(screen.queryByText("مرتجعات في الشركة")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /حالات أخرى/ }));

    const item = screen.getByRole("menuitemradio", { name: /مرتجعات في الشركة/ });
    expect(item).toHaveTextContent("2035");
    expect(screen.getByRole("menuitemradio", { name: /مرتجعة للعميل/ })).toHaveTextContent("17");
    expect(screen.getByRole("menuitemradio", { name: /مؤرشفة/ })).toHaveTextContent("4");

    fireEvent.click(item);
    expect(onSelectStage).toHaveBeenCalledWith("returned_to_company");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("surfaces the selected secondary stage on the trigger", () => {
    renderBar({ selectedStage: "remitted" });

    const trigger = screen.getByRole("button", { name: /تم التوريد/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("حالات أخرى")).not.toBeInTheDocument();
  });

  it("closes the menu on escape", () => {
    renderBar();

    fireEvent.click(screen.getByRole("button", { name: /حالات أخرى/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
