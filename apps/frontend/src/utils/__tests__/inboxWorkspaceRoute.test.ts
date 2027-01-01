import { describe, expect, it } from "vitest";
import { isInboxWorkspaceRoute } from "../inboxWorkspaceRoute";

describe("isInboxWorkspaceRoute", () => {
  it.each(["/facebook-inbox", "/instagram-inbox/", "/tiktok-inbox", "/unified-inbox", "/whatsapp", "/whatsapp/chat", "/whatsapp-chat/2010", "/conversations"])("%s is a message page", (path) => {
    expect(isInboxWorkspaceRoute(path)).toBe(true);
  });
  it.each(["/whatsapp/settings", "/whatsapp/templates", "/unified-inbox/connections", "/orders", "/facebook-inbox-report"])("%s is an ordinary page", (path) => {
    expect(isInboxWorkspaceRoute(path)).toBe(false);
  });
});
