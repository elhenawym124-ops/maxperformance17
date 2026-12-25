import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminBottomNav from "../AdminBottomNav";
import type { SidebarSection } from "../../../../types/layout";

const mockUseAuth = jest.fn();

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ar" } }),
}));
jest.mock("../../../../hooks/useAuthSimple", () => ({ useAuth: () => mockUseAuth() }));

const section = (id: string, to: string, hidden = false) =>
  ({ id, title: id, hidden, items: [{ to, label: to }] }) as unknown as SidebarSection;

const ALL = [section("main", "/company-dashboard"), section("whatsapp", "/whatsapp"), section("my-account", "/my-attendance")];

const tabs = (role: string, sections: SidebarSection[], path = "/apps") => {
  mockUseAuth.mockReturnValue({ user: { role } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <AdminBottomNav sections={sections} />
    </MemoryRouter>,
  );
  return screen.getAllByRole("link").map((link) => `${link.textContent} ${link.getAttribute("href")}`);
};

describe("AdminBottomNav", () => {
  it("gives staff an attendance tab", () => {
    expect(tabs("AGENT", ALL)[0]).toBe("حضوري /my-attendance");
  });

  it("keeps the business home for the owner", () => {
    expect(tabs("OWNER", ALL)[0]).toBe("الرئيسية /apps/main");
  });

  it("never offers a tab the user cannot open", () => {
    expect(tabs("AGENT", [section("whatsapp", "/whatsapp", true)])).toEqual([
      "التطبيقات /apps",
      "الإشعارات /notifications",
      "حسابي /profile",
    ]);
  });

  it("highlights the tab after the app moves to its real address", () => {
    tabs("AGENT", ALL, "/my-dashboard");
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("حسابي");
  });
});
