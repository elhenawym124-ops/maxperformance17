import { describe, expect, it } from "vitest";
import { whatsappShareUrl } from "../format";

describe("whatsappShareUrl", () => {
  it("adds the Egyptian country code and leaves other numbers alone", () => {
    expect(whatsappShareUrl("hi", "010 1234 5678")).toBe("https://wa.me/201012345678?text=hi");
    expect(whatsappShareUrl("hi", "+201012345678")).toBe("https://wa.me/201012345678?text=hi");
    expect(whatsappShareUrl("hi", "00966501234567")).toBe("https://wa.me/966501234567?text=hi");
    expect(whatsappShareUrl("hi", null)).toBe("https://wa.me/?text=hi");
  });
});
