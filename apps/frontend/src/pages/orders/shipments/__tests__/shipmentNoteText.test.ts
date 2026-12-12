// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { cleanCarrierAddress, cleanCarrierNote } from "../shipmentNoteText";

describe("cleanCarrierNote", () => {
  it("removes a serialized carrier payload from a delay reason", () => {
    expect(
      cleanCarrierNote(
        'المندوب لم يرد {"city":"Giza","street":"","addressLine1":"الجيزة","governorate":"Giza"}'
      )
    ).toBe("المندوب لم يرد");
  });

  it("keeps plain text untouched", () => {
    expect(cleanCarrierNote("العميل رفض الاستلام")).toBe("العميل رفض الاستلام");
  });
});

describe("cleanCarrierAddress", () => {
  it("extracts the human address line from a destination payload", () => {
    expect(
      cleanCarrierAddress(
        '{"governorate":"الجيزة","city":"Giza","street":"كمبوند روك ايدن","address":"كمبوند روك ايدن","addressLine1":"كمبوند روك ايدن"}'
      )
    ).toBe("كمبوند روك ايدن");
  });

  it("rescues text that wraps an embedded payload", () => {
    expect(
      cleanCarrierAddress(
        'حدائق أكتوبر - {"governorate":"الجيزة","city":"Giza","addressLine1":"كمبوند روك ايدن"}'
      )
    ).toBe("حدائق أكتوبر - كمبوند روك ايدن");
  });

  it("falls back to stripping when the payload has no address line", () => {
    expect(cleanCarrierAddress('{"governorate":"الجيزة","city":"Giza"}')).toBe("الجيزة Giza");
  });

  it("passes plain addresses through", () => {
    expect(cleanCarrierAddress("١٢ شارع التحرير - الدقي")).toBe("١٢ شارع التحرير - الدقي");
    expect(cleanCarrierAddress("")).toBe("");
    expect(cleanCarrierAddress(null)).toBe("");
  });
});
