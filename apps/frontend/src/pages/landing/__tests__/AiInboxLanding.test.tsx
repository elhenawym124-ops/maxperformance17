// @vitest-environment jsdom
import fs from "fs";
import path from "path";
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AiInboxLanding from "../AiInboxLanding";

vi.mock("../../../hooks/usePlatformSiteMetaPixel", () => ({
  usePlatformSiteMetaPixel: () => ({ isReady: false, settings: { enabled: false } }),
}));

/**
 * AI-INBOX-BUNDLE-CHANNELS-1 (route ب — copy only).
 *
 * The live ai-inbox-bundle sells two apps (unified-inbox + ai-chat-basic) and
 * zero channel apps, while /lp/ai-inbox used to promise WhatsApp + Telegram +
 * Instagram + Messenger ("٤ منصات"). The page must now describe the delivered
 * components and say, explicitly, that channels are connected/bought
 * separately from the marketplace. Prices stay dynamic from the LP API.
 */

const COMPONENT_PATH = path.join(__dirname, "..", "AiInboxLanding.tsx");
const componentSource = () => fs.readFileSync(COMPONENT_PATH, "utf8");

const BANNED_COPY = [
  "انستجرام",
  "إنستجرام",
  "ماسنجر",
  "٤ منصات",
  "٥ دقايق",
  "فيسبوك OAuth",
  "٦٠٪",
  "٤٠٪",
  "٨٠٪",
  "غير محدود رسايل",
  "لكل المنصات",
  "منصات المحادثات",
];

const CHANNELS_SOLD_SEPARATELY =
  "القنوات تُربط وتُشترى بشكل منفصل من الماركت بليس";

const mockLpBundle = (monthlyPrice: number) => {
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      bundle: {
        slug: "ai-inbox-bundle",
        name: "AI + Inbox Bundle",
        monthlyPrice,
        discount: 0,
        appSlugs: ["ai-chat-basic", "unified-inbox"],
      },
      activationType: "both",
    }),
  }) as unknown as typeof fetch;
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/lp/ai-inbox"]}>
      <AiInboxLanding />
    </MemoryRouter>,
  );

const waitForPrice = async (formatted: string) => {
  await waitFor(() => {
    expect(document.querySelector(".ai-price")?.textContent).toContain(formatted);
  });
};

describe("AiInboxLanding (AI-INBOX-BUNDLE-CHANNELS-1)", () => {
  const originalFetch = globalThis.fetch;
  const originalMatchMedia = window.matchMedia;
  const originalIntersectionObserver = (
    globalThis as unknown as { IntersectionObserver?: unknown }
  ).IntersectionObserver;

  beforeEach(() => {
    if (!window.matchMedia) {
      window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia;
    }
    if (!(globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver) {
      (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
        observe() { /* noop */ }
        unobserve() { /* noop */ }
        disconnect() { /* noop */ }
        takeRecords() { return []; }
      };
    }
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    window.matchMedia = originalMatchMedia;
    (
      globalThis as unknown as { IntersectionObserver?: unknown }
    ).IntersectionObserver = originalIntersectionObserver;
  });

  it("source never promises Instagram/Messenger/Facebook OAuth or 4 platforms", () => {
    const source = componentSource();
    for (const banned of BANNED_COPY) {
      expect(source, `banned copy still in source: ${banned}`).not.toContain(banned);
    }
  });

  it("rendered page never shows platform names or the unsourced speed/savings percentages", async () => {
    mockLpBundle(999);
    const { container } = renderPage();
    await waitForPrice("٩٩٩");

    const text = container.textContent || "";
    for (const banned of BANNED_COPY) {
      expect(text, `banned copy still rendered: ${banned}`).not.toContain(banned);
    }
  });

  it("says in the hero and in the pricing card that channels are connected and bought separately", async () => {
    mockLpBundle(999);
    const { container } = renderPage();
    await waitForPrice("٩٩٩");

    expect(container.querySelector(".ai-lead")?.textContent).toContain(
      CHANNELS_SOLD_SEPARATELY,
    );
    expect(container.querySelector(".ai-pricing-card")?.textContent).toContain(
      CHANNELS_SOLD_SEPARATELY,
    );
  });

  it("renders the live bundle price (999) from the LP API and keeps the 7-day trial CTA", async () => {
    mockLpBundle(999);
    const { container } = renderPage();
    await waitForPrice("٩٩٩");

    expect(globalThis.fetch).toHaveBeenCalledWith("/api/v1/public/lp-pages/ai-inbox");
    expect(container.textContent).toContain("جرب مجانا ٧ أيام");
  });

  it("keeps the price dynamic — no hardcoded bundle price in the component", async () => {
    mockLpBundle(1234);
    const { container } = renderPage();
    await waitForPrice("١٬٢٣٤");

    expect(componentSource()).not.toMatch(/\b999\b/);
  });

  it("describes AI usage as billed by consumption instead of unlimited messages", async () => {
    mockLpBundle(999);
    const { container } = renderPage();
    await waitForPrice("٩٩٩");

    expect(container.textContent).toContain("بيتحاسب على الاستهلاك");
  });
});
