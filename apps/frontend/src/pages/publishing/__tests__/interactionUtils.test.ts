import { describe, expect, it } from "vitest";
import {
  emptyRuleDraft,
  matchTypeLabel,
  runStatusLabel,
  validateRuleDraft,
} from "../interactionUtils";

describe("interactionUtils", () => {
  it("requires a name", () => {
    const draft = { ...emptyRuleDraft(), name: " " };
    expect(validateRuleDraft(draft)).toBe("اسم الأتمتة مطلوب");
  });

  it("requires keywords unless the rule matches any comment", () => {
    const draft = {
      ...emptyRuleDraft(),
      name: "سعر",
      replyTemplate: "أهلاً",
      keywords: "",
    };
    expect(validateRuleDraft(draft)).toContain("كلمة مفتاحية");
    expect(validateRuleDraft({ ...draft, matchType: "any" })).toBeNull();
  });

  it("requires at least one reply channel", () => {
    const draft = {
      ...emptyRuleDraft(),
      name: "سعر",
      keywords: "سعر",
    };
    expect(validateRuleDraft(draft)).toContain("رداً عاماً");
  });

  it("labels match types and run statuses", () => {
    expect(matchTypeLabel("word")).toBe("كلمة كاملة");
    expect(runStatusLabel("SENT")).toBe("تم الإرسال");
    expect(runStatusLabel("SKIPPED")).toBe("تم التخطي");
  });
});
