import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../config/environment", () => ({
  envConfig: { apiUrl: "/api/v1", backendUrl: "http://localhost:3007" },
}));

import { buildProxyImageUrl, getInboxCustomerAvatarUrl, getInboxMessageMediaUrl } from "../imageUrl";
import { setMediaToken } from "../mediaToken";

describe("signed chat media links", () => {
  afterEach(() => setMediaToken(null));

  it("signs links that open media by message or customer", () => {
    setMediaToken("tok.sig");
    expect(getInboxMessageMediaUrl("m1", null)).toBe("/api/proxy-image?messageId=m1&mt=tok.sig");
    expect(getInboxMessageMediaUrl("m1", "/api/v1/proxy-image?messageId=m1")).toBe(
      "/api/v1/proxy-image?messageId=m1&mt=tok.sig",
    );
    expect(getInboxCustomerAvatarUrl("cu1", null)).toBe("/api/proxy-image?customerId=cu1&mt=tok.sig");
  });

  it("leaves public images unsigned, and every link as it was when signed out", () => {
    setMediaToken("tok.sig");
    expect(buildProxyImageUrl("https://lh3.googleusercontent.com/a")).not.toContain("mt=");
    setMediaToken(null);
    expect(getInboxMessageMediaUrl("m1", null)).toBe("/api/proxy-image?messageId=m1");
  });
});
