/** @vitest-environment jsdom */

import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MaxPMerchantsLanding from "../MaxPMerchantsLanding";

const VALID_DEMO_HREF_PATTERNS = [
  /^https:\/\/wa\.me\/201123087745/,
  /^\/demo([/?#]|$)/,
  /^\/auth\/register/,
];

describe("MaxPMerchantsLanding demo CTAs (MERCHANT-LP-DEMO-CTA-1)", () => {
  afterEach(() => {
    cleanup();
  });

  it("routes all demo CTAs away from /register/merchant to a valid demo path", () => {
    render(
      <MemoryRouter>
        <MaxPMerchantsLanding />
      </MemoryRouter>,
    );

    const demoLinks = screen.getAllByRole("link", {
      name: /^(اطلب ديمو|احجز ديمو)$/,
    });

    expect(demoLinks.length).toBeGreaterThanOrEqual(3);

    const registerMerchantMatches = demoLinks.filter((el) =>
      (el.getAttribute("href") || "").includes("/register/merchant"),
    );
    expect(registerMerchantMatches).toHaveLength(0);

    for (const link of demoLinks) {
      const href = link.getAttribute("href") || "";
      const matchesValidTarget = VALID_DEMO_HREF_PATTERNS.some((pattern) =>
        pattern.test(href),
      );
      expect(matchesValidTarget).toBe(true);
    }
  });

  it("provides at least one free trial CTA pointing to /auth/register", () => {
    render(
      <MemoryRouter>
        <MaxPMerchantsLanding />
      </MemoryRouter>,
    );

    const trialLinks = screen.getAllByRole("link", {
      name: /ابدأ التجربة المجانية/,
    });

    expect(trialLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of trialLinks) {
      expect(link.getAttribute("href")).toBe("/auth/register");
    }
  });
});
