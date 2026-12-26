// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { DentalLabCase } from "../../../shared";
import { buildCasesListHtml } from "../printCasesList";

const c = {
  id: "1",
  caseNumber: "DL-1",
  patientName: "<b>x</b>",
  workTypeName: "PFM",
  status: "DESIGN",
  priority: "NORMAL",
  unitsCount: 3,
  total: 98765,
  remaining: 98765,
} as DentalLabCase;

describe("buildCasesListHtml", () => {
  it("prints units and overdue days, without dues or actions, and escapes text", () => {
    const html = buildCasesListHtml([c, { ...c, id: "2", unitsCount: 2 }], { daysOverdue: () => 2 });
    expect(html).toContain(`الوحدات: ${(5).toLocaleString("ar-EG")}`);
    expect(html).toContain("متأخر");
    expect(html).not.toMatch(/المستحقات|إجراءات|98765|٩٨/);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});
