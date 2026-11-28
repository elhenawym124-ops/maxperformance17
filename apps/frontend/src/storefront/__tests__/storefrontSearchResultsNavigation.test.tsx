// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { StorefrontSearchResults } from "../components/StorefrontSearchResults";
import type { Product } from "../hooks/useProducts";

vi.mock("../hooks/useStorefrontSettings", () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { currency: "EGP" },
      storefront: { settings: { currency: "EGP" } },
    },
  }),
}));

describe("StorefrontSearchResults navigation and regression tests", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const mockProductWithSlug: Product = {
    id: "cmprod_113_swan",
    name: "كوتشي لمسه",
    slug: "kotchii-lamsa-10",
    sku: "sw-113",
    price: 550,
    mainImage: "/uploads/products/kotchii-lamsa-10.png",
    isActive: true,
  } as unknown as Product;

  const mockProductWithoutSlug: Product = {
    id: "cmprod_no_slug_99",
    name: "سنيكرز بدون رابط",
    sku: "sw-99",
    price: 450,
    isActive: true,
  } as unknown as Product;

  it("navigates to /product/:slug when product has slug (regression for task fb34424d: click opening home page)", () => {
    const handleClose = vi.fn();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <StorefrontSearchResults
          results={[mockProductWithSlug]}
          isLoading={false}
          close={handleClose}
        />
      </MemoryRouter>
    );

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/product/kotchii-lamsa-10");
    expect(link.getAttribute("href")).not.toBe("/product/");
    expect(link.getAttribute("href")).not.toBe("/");

    fireEvent.click(link);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("navigates to /product/:id as safe fallback when product slug is missing", () => {
    const handleClose = vi.fn();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <StorefrontSearchResults
          results={[mockProductWithoutSlug]}
          isLoading={false}
          close={handleClose}
        />
      </MemoryRouter>
    );

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/product/cmprod_no_slug_99");

    fireEvent.click(link);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it("renders empty state message when no results match", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <StorefrontSearchResults
          results={[]}
          isLoading={false}
          close={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("لا توجد منتجات تطابق بحثك.")).toBeInTheDocument();
  });
});
