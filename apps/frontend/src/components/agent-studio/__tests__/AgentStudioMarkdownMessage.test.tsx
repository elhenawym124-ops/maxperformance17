// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { AgentStudioMarkdownMessage } from "../AgentStudioMarkdownMessage";

afterEach(cleanup);

describe("AgentStudioMarkdownMessage links", () => {
  const hrefs = (content: string) => {
    const { container } = render(<AgentStudioMarkdownMessage content={content} />);
    return Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
  };

  test("a link opens however the agent wrote it", () => {
    const url = "https://maxp.online/settings/storefront/editor?draft=1&theme=atelier-chronos";
    expect(hrefs(`المسودة جاهزة: ${url}. راجعها`)).toEqual([url]);
    expect(hrefs(`**${url}**`)).toEqual([url]);
    expect(hrefs(`افتح \`${url}\``)).toEqual([url]);
    expect(hrefs(`- [المسودة](${url})`)).toEqual([url]);
    expect(hrefs("المتجر: swfy.maxp.online/shop")).toEqual(["https://swfy.maxp.online/shop"]);
  });

  test("plain text, code and emphasis are left alone", () => {
    const { container } = render(<AgentStudioMarkdownMessage content={"راسل help@maxp.online و`SCALE` و**مهم** و`npm run dev`"} />);
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.querySelector("strong")?.textContent).toBe("مهم");
    expect(container.querySelector("code")?.textContent).toBe("npm run dev");
  });
});
