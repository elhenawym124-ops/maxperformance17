/**
 * @vitest-environment jsdom
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import routeSeoData from "../public-routes.json";
import { ROUTE_SEO } from "../publicRouteSeo";

const LocationEcho: React.FC = () => {
  const { pathname } = useLocation();
  return React.createElement("div", { "data-testid": "loc" }, pathname);
};

describe("Marketplace Authwall SEO & Unauthenticated Redirect (MARKETPLACE-AUTHWALL-1)", () => {
  afterEach(() => {
    cleanup();
  });

  it("excludes /marketplace from public-routes.json and ROUTE_SEO", () => {
    const paths = (routeSeoData.routes || []).map((r: { path: string }) => r.path);
    expect(paths).not.toContain("/marketplace");
    expect(ROUTE_SEO["/marketplace"]).toBeUndefined();
  });

  it("declares unauthenticated /marketplace and /marketplace/* redirects to /for-merchants before catch-all in App.tsx", () => {
    const appPath = path.resolve(__dirname, "../../App.tsx");
    const appSrc = fs.readFileSync(appPath, "utf8");
    const idxRoot = appSrc.indexOf(
      '<Route path="/marketplace" element={<Navigate to="/for-merchants" replace />} />',
    );
    const idxWild = appSrc.indexOf(
      '<Route path="/marketplace/*" element={<Navigate to="/for-merchants" replace />} />',
    );
    const idxCatchAll = appSrc.lastIndexOf('<Route path="*" element={<RedirectToLogin />} />');

    expect(idxRoot).toBeGreaterThan(-1);
    expect(idxWild).toBeGreaterThan(idxRoot);
    expect(idxCatchAll).toBeGreaterThan(idxWild);
  });

  it.each([
    "/marketplace",
    "/marketplace/",
    "/marketplace/medical-system",
    "/marketplace/bundle/financial-pricing-suite",
    "/marketplace/apps/medical-system",
  ])("redirects %s to /for-merchants under React Router v6 routes", (initialPath) => {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [initialPath] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: "/for-merchants",
            element: React.createElement(LocationEcho),
          }),
          React.createElement(Route, {
            path: "/marketplace",
            element: React.createElement(Navigate, { to: "/for-merchants", replace: true }),
          }),
          React.createElement(Route, {
            path: "/marketplace/*",
            element: React.createElement(Navigate, { to: "/for-merchants", replace: true }),
          }),
          React.createElement(Route, {
            path: "*",
            element: React.createElement("div", { "data-testid": "loc" }, "/auth/login"),
          }),
        ),
      ),
    );

    expect(screen.getByTestId("loc").textContent).toBe("/for-merchants");
  });
});
