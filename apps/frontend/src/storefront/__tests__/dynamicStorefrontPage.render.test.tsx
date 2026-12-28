/* @vitest-environment jsdom */

import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DynamicStorefrontPage from "../pages/DynamicStorefrontPage";
import CollectionCategoryPage from "../pages/CollectionCategoryPage";
import { StorefrontThemeProvider } from "../engine/ThemeProvider";

vi.mock("../hooks/useStorefrontSettings", () => ({
  useStorefrontSettings: () => ({
    settings: {
      company: { id: "comp-1" },
    },
    isLoading: false,
  }),
}));

const stored = vi.hoisted(() => ({ page: null as Record<string, unknown> | null }));
vi.mock("../../hooks/useStorePage", () => ({
  useStorePage: () => ({
    page: stored.page,
    loading: false,
    error: "Not found",
  }),
}));

vi.mock("../hooks/useCategories", () => ({
  useCategories: () => ({
    categories: [],
    loading: false,
  }),
}));

describe("Storefront dynamic pages 404 & Link references", () => {
  afterEach(() => {
    cleanup();
    stored.page = null;
  });

  it.each([
    ["ar", "سياسة الشحن", "نص عربي"],
    ["en", "Shipping Policy", "English text"],
  ])("shows a store page in the chosen language (%s)", (lang, title, text) => {
    stored.page = {
      title: "سياسة الشحن",
      content: "<p>نص عربي</p>",
      publishedContent: { i18n: { en: { title: "Shipping Policy", content: "<p>English text</p>" } } },
      updatedAt: "2026-12-27T17:37:35.090Z",
    };
    render(
      <MemoryRouter initialEntries={[`/pages/shipping-policy?lang=${lang}`]}>
        <StorefrontThemeProvider>
          <Routes>
            <Route path="/pages/:pageSlug" element={<DynamicStorefrontPage />} />
          </Routes>
        </StorefrontThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("renders 404 on DynamicStorefrontPage without throwing Link is not defined", () => {
    expect(() => {
      render(
        <MemoryRouter initialEntries={["/settings"]}>
          <StorefrontThemeProvider>
            <Routes>
              <Route path="/:pageSlug" element={<DynamicStorefrontPage />} />
            </Routes>
          </StorefrontThemeProvider>
        </MemoryRouter>,
      );
    }).not.toThrow();

    expect(screen.getByText(/404/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /العودة للرئيسية|Back to Home/ })).toBeTruthy();
  });

  it("renders 404 on CollectionCategoryPage without throwing Link is not defined", () => {
    expect(() => {
      render(
        <MemoryRouter initialEntries={["/collection/unknown-category"]}>
          <StorefrontThemeProvider>
            <Routes>
              <Route
                path="/collection/:categorySlug"
                element={<CollectionCategoryPage />}
              />
            </Routes>
          </StorefrontThemeProvider>
        </MemoryRouter>,
      );
    }).not.toThrow();

    expect(screen.getByText(/404/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /العودة للرئيسية|Back to Home/ })).toBeTruthy();
  });
});
