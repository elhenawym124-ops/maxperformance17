// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import MessageBubble from "./MessageBubble";
import type { Message } from "./components/types";

vi.mock("@/services/apiClient", () => ({ apiClient: { post: vi.fn() } }));

afterEach(cleanup);

// The API rewrites every Facebook and Instagram address to the proxy form.
const proxied = (url: string) =>
  url.startsWith("https://shop.example/")
    ? url
    : `/api/v1/proxy-image?${new URLSearchParams({ url, messageId: "message-1" })}`;

const renderMessage = (overrides: Partial<Message>) =>
  render(
    <MessageBubble
      message={{
        id: "message-1",
        content: "",
        senderId: "customer-1",
        senderName: "Customer",
        timestamp: new Date("2026-05-05T10:00:00.000Z"),
        type: "FILE",
        isFromCustomer: true,
        status: "delivered",
        conversationId: "conversation-1",
        ...overrides,
      }}
    />,
  ).container;

const POST = "https://www.facebook.com/example.page/posts/123?ref=share&v=1";
const DOCUMENT = "https://cdn.fbsbx.com/v/t59/invoice.pdf?oh=1";

describe("links shared in chat", () => {
  it.each([
    ["a shared post", POST, "fallback"],
    ["a shared Instagram reel", "https://www.instagram.com/reel/abc/", "fallback"],
    ["a shared page on another site", "https://shop.example/wp-content/uploads/a", "fallback"],
    ["a post without a known type", POST, undefined],
  ])("opens %s itself in a new tab", (_name, url, type) => {
    const link = renderMessage({
      content: proxied(url),
      attachments: type ? [{ type, url: proxied(url) }] : [],
    }).querySelector("a");

    expect(link?.getAttribute("href")).toBe(url);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noopener");
  });

  it("opens a link that was not rewritten by the API", () => {
    const link = renderMessage({ content: POST }).querySelector("a");

    expect(link?.getAttribute("href")).toBe(POST);
  });

  it.each([
    ["a document", DOCUMENT],
    ["a file on Facebook's media host", "https://lookaside.facebook.com/file?id=1"],
  ])("keeps %s on the proxy", (_name, url) => {
    const link = renderMessage({
      content: proxied(url),
      attachments: [{ type: "file", url: proxied(url) }],
    }).querySelector("a");

    expect(link?.getAttribute("href")).toContain("/api/v1/proxy-image?");
  });

  it("keeps a document on the proxy when a link came with it", () => {
    const link = renderMessage({
      content: proxied(DOCUMENT),
      attachments: [
        { type: "file", url: proxied(DOCUMENT) },
        { type: "fallback", url: proxied(POST) },
      ],
    }).querySelector("a");

    expect(link?.getAttribute("href")).toContain("/api/v1/proxy-image?");
  });

  it.each([
    ["IMAGE", "image", "img", "https://scontent.xx.fbcdn.net/photo.jpg"],
    ["VIDEO", "video", "video", "https://video.xx.fbcdn.net/clip.mp4"],
    ["AUDIO", "audio", "audio", "https://cdn.fbsbx.com/audioclip-1.mp4"],
  ] as const)("keeps %s messages on the proxy", (type, kind, tag, url) => {
    const media = renderMessage({
      type,
      content: proxied(url),
      attachments: [{ type: kind, url: proxied(url) }],
    }).querySelector(tag);

    expect(media?.getAttribute("src")).toContain("/api/v1/proxy-image?");
  });

  it("never opens an address that is not http or https", () => {
    const url = "javascript:alert(1)";
    const link = renderMessage({
      content: proxied(url),
      attachments: [{ type: "fallback", url: proxied(url) }],
    }).querySelector("a");

    expect(link?.getAttribute("href")).toContain("/api/v1/proxy-image?");
  });
});
