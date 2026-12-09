import {
  isValidAdAccountIdInput,
  normalizeAdAccountDigits,
  normalizeAdAccountIdInput,
  toComparableAdAccountId,
  toStoredAdAccountId,
} from "../agencyAdAccountLink";

describe("agencyAdAccountLink", () => {
  it("يوحّد الصيغة مع أو بدون act_", () => {
    expect(normalizeAdAccountIdInput("1234567890")).toBe("act_1234567890");
    expect(normalizeAdAccountIdInput("act_1234567890")).toBe("act_1234567890");
    expect(normalizeAdAccountIdInput(" ACT_1234567890 ")).toBe("act_1234567890");
  });

  it("يحافظ على المدخل غير الصالح كما هو بدل تخمين رقم", () => {
    expect(normalizeAdAccountIdInput("abc")).toBe("abc");
    expect(normalizeAdAccountIdInput("act_")).toBe("act_");
    expect(normalizeAdAccountIdInput("")).toBe("");
  });

  it("يقبل الفراغ كـ بدون ربط، ويرفض الصيغ الناقصة", () => {
    expect(isValidAdAccountIdInput("")).toBe(true);
    expect(isValidAdAccountIdInput("act_12345")).toBe(true);
    expect(isValidAdAccountIdInput("12345")).toBe(true);
    expect(isValidAdAccountIdInput("act_1234")).toBe(false);
    expect(isValidAdAccountIdInput("act_abc")).toBe(false);
    expect(isValidAdAccountIdInput("act_")).toBe(false);
  });

  it("يطابق ID العميل مع accountId الراجع من ميتا (أرقام فقط)", () => {
    expect(toComparableAdAccountId("act_1234567890")).toBe("1234567890");
    expect(toComparableAdAccountId("1234567890")).toBe("1234567890");
    expect(toStoredAdAccountId("1234567890")).toBe("act_1234567890");
    expect(normalizeAdAccountDigits(" ACT_1234567890 ")).toBe("1234567890");
  });
});
