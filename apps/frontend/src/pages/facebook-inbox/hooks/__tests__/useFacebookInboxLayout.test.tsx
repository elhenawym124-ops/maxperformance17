// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { useFacebookInboxLayout } from "../useFacebookInboxLayout";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const Inbox = () => {
  useFacebookInboxLayout({
    selectedConversation: null,
    selectConversation: () => {},
    showNotes: false,
    setShowNotes: () => {},
  });
  return null;
};

// The shell keeps the same <main> across routes and only swaps its classes.
const Shell = ({ inbox }: { inbox: boolean }) => (
  <main className={inbox ? "p-0 overflow-hidden" : "p-4 overflow-y-auto"}>{inbox ? <Inbox /> : null}</main>
);

describe("useFacebookInboxLayout", () => {
  it("leaves the next page scrollable after the inbox closes", () => {
    const { container, rerender } = render(<Shell inbox />);
    rerender(<Shell inbox={false} />);
    expect(container.querySelector("main")?.className).toBe("p-4 overflow-y-auto");
  });
});
