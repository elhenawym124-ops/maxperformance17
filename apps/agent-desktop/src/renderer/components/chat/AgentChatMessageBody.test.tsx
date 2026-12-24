import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import AgentChatMessageBody from "./AgentChatMessageBody";

it("draws links, and names the site a renamed one goes to", () => {
  render(<AgentChatMessageBody text={"شوف [الحملة](https://www.facebook.com/ads/1) أو **https://maxp.online/orders/5**."} />);
  const [ad, order] = screen.getAllByRole("link");
  expect(ad).toHaveAttribute("href", "https://www.facebook.com/ads/1");
  expect(ad).toHaveTextContent("الحملة (facebook.com)");
  expect(order).toHaveAttribute("href", "https://maxp.online/orders/5");
});

it("draws the platform's pictures only; another site's stays a link", () => {
  render(<AgentChatMessageBody text={"![منتج](https://maxp.online/a.png)\n![x](https://evil.test/p.png?d=1)"} />);
  expect(screen.getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual(["https://maxp.online/a.png"]);
  expect(screen.getAllByRole("link")).toHaveLength(2);
});

it("draws code blocks and rules without their marks", () => {
  const { container } = render(<AgentChatMessageBody text={"```js\nconst a = 1;\n```\n---\nبعد"} />);
  expect(container.querySelector("pre")).toHaveTextContent("const a = 1;");
  expect(container.querySelector("hr")).not.toBeNull();
  expect(container.textContent).toBe("const a = 1;بعد");
});
