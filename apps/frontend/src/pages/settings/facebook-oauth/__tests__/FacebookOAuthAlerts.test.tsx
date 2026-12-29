import "@testing-library/jest-dom/vitest";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FacebookOAuthAlerts } from "../FacebookOAuthAlerts";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

const renderAlerts = (userRole: string) =>
  render(
    <FacebookOAuthAlerts
      {...({ lostPages: [], affectedCompanies: [], userRole } as any)}
      skippedPages={[{ id: "s1", pageId: "p1", pageName: "Page" } as any]}
      onForceDisconnectPage={vi.fn()}
    />,
  );

test.each(["OWNER", "COMPANY_ADMIN", "MANAGER"])("%s sees why the page was not linked, without a way to take it", (role) => {
  renderAlerts(role);
  expect(screen.getByText("facebookOAuth.skippedPagesNote")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "facebookOAuth.claimPageToCompany" })).not.toBeInTheDocument();
});

test("a super admin can move it", () => {
  renderAlerts("SUPER_ADMIN");
  expect(screen.getByRole("button", { name: "facebookOAuth.claimPageToCompany" })).toBeInTheDocument();
});
