import { formatTemplateLabel } from "../formatTemplateLabel";

describe("formatTemplateLabel", () => {
  it("humanizes long raw Meta keys and drops the trailing hash", () => {
    expect(formatTemplateLabel("education_demo_day_registeredmwqeonyg")).toBe("Education Demo Day Registered");
  });

  it("keeps short or human readable template names untouched", () => {
    expect(formatTemplateLabel("welcome_offer")).toBe("welcome_offer");
    expect(formatTemplateLabel("قالب تأكيد الحجز")).toBe("قالب تأكيد الحجز");
    expect(formatTemplateLabel("order_delivered_v2")).toBe("order_delivered_v2");
  });

  it("falls back to the raw value for empty input", () => {
    expect(formatTemplateLabel("")).toBe("");
  });
});
