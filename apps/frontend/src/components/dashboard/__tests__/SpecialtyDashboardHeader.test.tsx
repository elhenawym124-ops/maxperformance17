import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, jest } from "@jest/globals";
import { SpecialtyDashboardHeader } from "../SpecialtyDashboardHeader";

jest.mock("react-router-dom", () => ({
  useNavigate: () => jest.fn(),
}));

describe("SpecialtyDashboardHeader", () => {
  it("does not fall back to education header when explicit e-commerce specialty is set", () => {
    const { container } = render(
      <SpecialtyDashboardHeader
        dashboard={{
          company: { id: "c1", name: "سوفي" },
          businessSpecialty: { slug: "ecommerce-retail", nameAr: "التجارة والمتاجر" },
          installedApps: [{ slug: "education-app", name: "Education" }],
          specialtyMetrics: {},
          counts: { customers: 24, products: 20, users: 6, orders: 56 },
        } as any}
      />
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("لوحة إدارة الأكاديمية والتعليم")).not.toBeInTheDocument();
  });

  it("falls back to installed vertical app header when no businessSpecialty is set", () => {
    render(
      <SpecialtyDashboardHeader
        dashboard={{
          company: { id: "c2", name: "أكاديمية" },
          businessSpecialty: null,
          installedApps: [{ slug: "education-app", name: "Education" }],
          specialtyMetrics: { education: { todayClasses: 2 } },
          counts: { customers: 10, products: 5, users: 2, orders: 0 },
        } as any}
      />
    );

    expect(screen.getByText("لوحة إدارة الأكاديمية والتعليم")).toBeInTheDocument();
  });
});
