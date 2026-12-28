// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Link } from "react-router-dom";

vi.mock("../StorefrontShell", () => ({
  default: () => (
    <div>
      <span>store shell</span>
      <Link to="/auth/customer-register?companyId=c1">account</Link>
      <Link to="/shop">shop</Link>
    </div>
  ),
}));

import StorefrontBootstrap from "../StorefrontBootstrap";

const stubLocationReplace = () => {
  const replace = vi.fn();
  const realLocation = window.location;
  vi.stubGlobal("location", {
    get href() {
      return realLocation.href;
    },
    get origin() {
      return realLocation.origin;
    },
    get pathname() {
      return realLocation.pathname;
    },
    get search() {
      return realLocation.search;
    },
    get hash() {
      return realLocation.hash;
    },
    replace,
  });
  return replace;
};

describe("StorefrontBootstrap platform handoff", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, "", "/");
  });

  it("hands off platform-only account links to the platform shell", async () => {
    const replace = stubLocationReplace();

    render(<StorefrontBootstrap />);

    expect(await screen.findByText("store shell")).toBeTruthy();
    fireEvent.click(screen.getByText("account"));

    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(replace).toHaveBeenCalledWith(
      "/auth/customer-register?companyId=c1",
    );
    await waitFor(() => expect(screen.queryByText("store shell")).toBeNull());
  });

  it("keeps storefront links inside the storefront shell", async () => {
    const replace = stubLocationReplace();

    render(<StorefrontBootstrap />);

    expect(await screen.findByText("store shell")).toBeTruthy();
    fireEvent.click(screen.getByText("shop"));

    await waitFor(() => expect(window.location.pathname).toBe("/shop"));
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText("store shell")).toBeTruthy();
  });
});
