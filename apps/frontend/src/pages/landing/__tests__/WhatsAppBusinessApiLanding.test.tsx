// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppBusinessApiLanding } from "../WhatsAppBusinessApiLanding";

vi.mock("../../../hooks/usePlatformSiteMetaPixel", () => ({
  usePlatformSiteMetaPixel: () => ({
    isReady: false,
    settings: { enabled: false },
  }),
}));

const FORBIDDEN_TOKENS = [
  "299",
  "2,936",
  "2936",
  "2,737",
  "2737",
  "66%",
  "64%",
  "37,830",
  "37830",
  "454",
  "9,300",
  "9300",
  "13,680",
  "13680",
  "163",
  "14 يوم",
  "مضمون",
  "خصم",
  "إشعارات واتساب بتوصل للتاجر",
];

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/lp/whatsapp-business-api"]}>
      <WhatsAppBusinessApiLanding />
    </MemoryRouter>,
  );

describe("WhatsAppBusinessApiLanding (WHATSAPP-API-LP-1)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    (window as unknown as { dataLayer?: unknown[] }).dataLayer = [];
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          slug: "whatsapp-business",
          monthlyPrice: 350,
          yearlyPrice: 3500,
          trialDays: 0,
        },
      }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("renders exact H1 inside wa-lp-hero", () => {
    renderPage();

    const hero = screen.getByTestId("wa-lp-hero");
    expect(hero).toBeInTheDocument();

    const h1 = screen.getByRole("heading", { level: 1 });
    expect(hero).toContainElement(h1);
    expect(h1.textContent?.trim()).toBe(
      "WhatsApp Business API لمتجرك — رسائل العملاء وردودها في مكان واحد",
    );
  });

  it("renders at least 6 FAQ items including the honest no-free-trial answer", () => {
    renderPage();

    const faqItems = screen.getAllByTestId("faq-item");
    expect(faqItems.length).toBeGreaterThanOrEqual(6);
    expect(
      screen.getAllByText(/التطبيق مفيش عليه فترة تجربة مجانية حاليًا/).length,
    ).toBeGreaterThan(0);
  });

  it("renders at least 2 signup CTAs pointing to /auth/register and pushes GTM event on click", () => {
    renderPage();

    const signupCtas = screen.getAllByTestId("cta-signup");
    expect(signupCtas.length).toBeGreaterThanOrEqual(2);
    signupCtas.forEach((el) => {
      expect(el.getAttribute("href")).toBe("/auth/register");
    });

    fireEvent.click(signupCtas[0]);
    const dataLayer = (window as unknown as { dataLayer?: Array<Record<string, unknown>> }).dataLayer || [];
    expect(dataLayer).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: "signup_click",
          source: "whatsapp-business-api-lp",
          target: "/auth/register",
        }),
      ]),
    );
  });

  it("displays monthly price 350 and yearly price 3,500 from marketplace API", async () => {
    renderPage();

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/v1/marketplace/apps/whatsapp-business",
        expect.anything(),
      );
    });

    const monthly = screen.getByTestId("price-monthly");
    const yearly = screen.getByTestId("price-yearly");
    expect(monthly.textContent).toContain("350");
    expect(yearly.textContent).toMatch(/3,500|3500/);
  });

  it("renders all 3 ecosystem app links with required slugs", () => {
    renderPage();

    const appLinks = screen.getAllByTestId("app-link");
    const hrefs = appLinks.map((el) => el.getAttribute("href"));

    expect(hrefs).toContain("/marketplace/apps/whatsapp-business");
    expect(hrefs).toContain(
      "/marketplace/apps/order-confirmation-distribution",
    );
    expect(hrefs).toContain("/marketplace/apps/order-shipping-turbo");
    expect(
      screen.getAllByText(/كل تطبيق بيتثبّت لوحده من متجر التطبيقات/).length,
    ).toBeGreaterThan(0);
  });

  it("contains zero forbidden numbers, promises, or claims in rendered text", async () => {
    const { container } = renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("price-monthly")).toHaveTextContent("350");
    });

    const renderedText = container.textContent || "";
    for (const token of FORBIDDEN_TOKENS) {
      expect(renderedText).not.toContain(token);
    }
  });

  it("keeps fallback prices 350 and 3,500 when fetch rejects", async () => {
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new Error("Network failure")) as unknown as typeof fetch;

    renderPage();

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/v1/marketplace/apps/whatsapp-business",
        expect.anything(),
      );
    });

    const monthly = screen.getByTestId("price-monthly");
    const yearly = screen.getByTestId("price-yearly");
    expect(monthly.textContent).toContain("350");
    expect(yearly.textContent).toMatch(/3,500|3500/);
  });
});
