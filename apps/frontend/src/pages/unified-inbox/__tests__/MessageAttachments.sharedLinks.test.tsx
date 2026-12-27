// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MessageAttachments } from "../components/thread/MessageAttachments";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

// The API rewrites every Facebook and Instagram address to the proxy form.
const proxied = (url: string) =>
  url.startsWith("https://shop.example/")
    ? url
    : `/api/v1/proxy-image?${new URLSearchParams({ url, messageId: "message-1" })}`;

const renderAttachment = (url: string, type: string) =>
  render(
    <MessageAttachments
      onOpenImage={vi.fn()}
      message={{
        id: "message-1",
        platform: "facebook",
        content: proxied(url),
        type: "file",
        isFromCustomer: true,
        timestamp: "2026-05-05T10:00:00.000Z",
        status: "delivered",
        mediaUrl: proxied(url),
        mediaType: type,
        mediaFileName: null,
        attachments: [{ url: proxied(url), type, attachmentIndex: 0 }],
        quotedMessage: null,
        sender: "customer",
        interactiveData: null,
      }}
    />,
  ).container;

const POST = "https://www.facebook.com/example.page/posts/123?ref=share&v=1";

describe("links shared in the unified inbox", () => {
  it.each([
    ["a shared post", POST, "fallback"],
    ["a shared page on another site", "https://shop.example/wp-content/uploads/a", "fallback"],
    ["a post without a known type", POST, "file"],
  ])("opens %s itself in a new tab", (_name, url, type) => {
    const link = renderAttachment(url, type).querySelector("a");

    expect(link?.getAttribute("href")).toBe(url);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noopener");
  });

  it.each([
    ["a document", "https://cdn.fbsbx.com/v/t59/invoice.pdf?oh=1", "file", "a", "href"],
    ["a voice note", "https://cdn.fbsbx.com/audioclip-1.mp4", "audio", "a", "href"],
    ["a video", "https://video.xx.fbcdn.net/clip.mp4", "video", "a", "href"],
    ["an image", "https://scontent.xx.fbcdn.net/photo.jpg", "image", "img", "src"],
    ["an address that is not http or https", "javascript:alert(1)", "fallback", "a", "href"],
  ])("keeps %s on the proxy", (_name, url, type, tag, attribute) => {
    const element = renderAttachment(url, type).querySelector(tag);

    expect(element?.getAttribute(attribute)).toContain("/api/v1/proxy-image?");
  });
});
