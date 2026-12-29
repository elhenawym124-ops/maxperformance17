import { describe, expect, it } from "vitest";
import { findClosestSidebarSectionId, isSidebarPathActive } from "../matchSidebarPath";

describe("isSidebarPathActive helper", () => {
  it("returns true on exact path matches", () => {
    expect(isSidebarPathActive("/orders", "/orders")).toBe(true);
    expect(isSidebarPathActive("/hr/employees", "/hr/employees")).toBe(true);
  });

  it("returns false on unrelated paths", () => {
    expect(isSidebarPathActive("/orders", "/products")).toBe(false);
  });

  it("returns true on general resource sub-paths", () => {
    expect(isSidebarPathActive("/orders/123", "/orders")).toBe(true);
    expect(isSidebarPathActive("/orders/new", "/orders")).toBe(true);
    expect(isSidebarPathActive("/products/edit/456", "/products")).toBe(true);
  });

  it("returns false on base dashboards sub-paths to prevent duplicate highlighting", () => {
    expect(isSidebarPathActive("/hr/employees", "/hr")).toBe(false);
    expect(isSidebarPathActive("/admin/booking/doctors", "/admin/booking")).toBe(false);
    expect(isSidebarPathActive("/manufacturing/orders", "/manufacturing")).toBe(false);
    expect(isSidebarPathActive("/manufacturing/orders", "/manufacturing/orders")).toBe(true);
    expect(isSidebarPathActive("/manufacturing/orders/123", "/manufacturing/orders")).toBe(true);
    expect(isSidebarPathActive("/accounting/entries", "/accounting")).toBe(false);
    expect(isSidebarPathActive("/my-work/orders", "/my-work")).toBe(false);
    expect(isSidebarPathActive("/settings/store/tools/boughtTogether", "/settings")).toBe(false);
    expect(isSidebarPathActive("/settings/store/tools/boughtTogether", "/settings/store")).toBe(false);
    expect(isSidebarPathActive("/settings/store/tools/boughtTogether", "/settings/store/tools")).toBe(true);
  });

  it("respects search query parameters when present on target", () => {
    expect(isSidebarPathActive("/orders?tab=active", "/orders?tab=active")).toBe(true);
    expect(isSidebarPathActive("/orders?tab=active", "/orders")).toBe(true); // target has no search params, so it matches parent
    expect(isSidebarPathActive("/orders?tab=inactive", "/orders?tab=active")).toBe(false);
  });

  it("does not activate every tab link on a page nested under the same base", () => {
    // صفحة العميل بقت تاب «العملاء» مش لوحة التحكم، ومفيش تنشيط مزدوج للتابات
    expect(isSidebarPathActive("/agency/clients/c1", "/agency?tab=clients")).toBe(true);
    expect(isSidebarPathActive("/agency/clients/c1", "/agency?tab=invoices")).toBe(false);
    expect(isSidebarPathActive("/agency/clients/c1", "/agency")).toBe(false);
    expect(isSidebarPathActive("/agency?tab=clients", "/agency?tab=clients")).toBe(true);
    expect(isSidebarPathActive("/agency?tab=clients", "/agency")).toBe(false);
    expect(isSidebarPathActive("/agency?tab=overview", "/agency")).toBe(true);
    // صيغة المسار القديمة /agency/:tab تتفهم كأنها ?tab=
    expect(isSidebarPathActive("/agency/invoices", "/agency?tab=invoices")).toBe(true);
    expect(isSidebarPathActive("/agency/invoices", "/agency")).toBe(false);
    expect(isSidebarPathActive("/agency", "/agency")).toBe(true);
  });
});

describe("findClosestSidebarSectionId", () => {
  const sections = [
    { id: "home", visibleItems: [{ to: "/" }, { to: "/admin/help" }] },
    { id: "orders", visibleItems: [{ to: "/admin/orders" }] },
    { id: "education", visibleItems: [{ to: "/admin/education/dashboard" }, { to: "/admin/education/rooms" }] },
  ];

  it("keeps an unlisted module page in its module", () => {
    expect(findClosestSidebarSectionId(sections, "/admin/education/exams")).toBe("education");
    expect(findClosestSidebarSectionId(sections, "/admin/education/rooms/availability?date=1")).toBe("education");
  });

  it("does not decide on a shared /admin alone", () => {
    expect(findClosestSidebarSectionId(sections, "/admin/unknown/page")).toBe("");
    expect(findClosestSidebarSectionId(sections, "/somewhere")).toBe("");
  });
});
