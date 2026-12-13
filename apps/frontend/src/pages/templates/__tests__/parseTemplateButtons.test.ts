import { describe, it, expect } from "vitest";
import { parseTemplateButtons } from "../utils";

/** زر الرابط لازم يفضل رابط بعد الحفظ — قبل كده type/url كانوا بيتشالوا. */
describe("parseTemplateButtons", () => {
  it("preserves URL button url + variable so saving does not downgrade it to a quick reply", () => {
    const raw = JSON.stringify([
      {
        id: "url_1",
        text: "الوصول للورشة",
        action: "URL",
        type: "URL",
        url: "https://maxp.online/api/v1/education/demo-day/public/join/{{1}}",
        urlVariable: "demoDayId",
        exampleParam: "demo_1",
      },
      { id: "reschedule", text: "طلب موعد بديل", action: "RESCHEDULE", type: "QUICK_REPLY" },
    ]);

    const parsed = parseTemplateButtons(raw);

    expect(parsed[0]).toMatchObject({
      type: "URL",
      url: "https://maxp.online/api/v1/education/demo-day/public/join/{{1}}",
      urlVariable: "demoDayId",
      exampleParam: "demo_1",
    });
    expect(parsed[1].type).toBe("QUICK_REPLY");
    expect(parsed[1].url).toBeUndefined();
  });
});
