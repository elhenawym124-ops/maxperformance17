import { describe, expect, it } from "vitest";
import { campAgeLimit, campPriceForAge, campPrices, campPriceTiers } from "../campPrice";
import { formatEventTypeLabel } from "../../pages/admin/education-demo-day/helpers";

const agePrices = [
  { ageFrom: 6, ageTo: 8, price: 1500 },
  { ageFrom: 9, ageTo: 11, price: 1500 },
  { ageFrom: 12, ageTo: 14, price: 1600 },
];

describe("camp price", () => {
  it("follows the child's age when the camp has ages", () => {
    const camp = { price: 1500, agePrices };
    expect([6, 11, 12, 14].map((age) => campPriceForAge(camp, age))).toEqual([1500, 1500, 1600, 1600]);
    expect(campPriceForAge(camp, null)).toBeNull();
    expect(campPriceForAge(camp, 5)).toBeNull();
    expect(campAgeLimit(camp, 5)).toBe("6 إلى 14");
    expect(campAgeLimit(camp, 12)).toBeNull();
    expect(campPriceTiers(camp)).toEqual([
      { ageFrom: 6, ageTo: 11, price: 1500 },
      { ageFrom: 12, ageTo: 14, price: 1600 },
    ]);
    expect(campPrices(camp)).toEqual([1500, 1600]);
  });

  it("keeps the camp's own price when it has no ages", () => {
    expect(campPriceForAge({ price: 900 }, null)).toBe(900);
    expect(campPriceForAge({ price: 900 }, 40)).toBe(900);
    expect(campAgeLimit({ price: 900 }, 40)).toBeNull();
    expect(campPriceForAge({ price: null }, 10)).toBeNull();
  });

  it("shows the staff the range instead of one price", () => {
    expect(formatEventTypeLabel("CAMP", 1500, false, agePrices)).toBe("كامب مدفوع · 1500 إلى 1600 ج.م");
    expect(formatEventTypeLabel("CAMP", 1500)).toBe("كامب مدفوع · 1500 ج.م");
    expect(formatEventTypeLabel("CAMP", null)).toBe("كامب مدفوع");
    expect(formatEventTypeLabel("DEMO", null, false, agePrices)).toBe("ديمو مجاني");
  });
});
