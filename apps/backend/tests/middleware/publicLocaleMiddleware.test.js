"use strict";

const mockQuery = jest.fn();
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClientAsync: jest.fn().mockResolvedValue({ $queryRawUnsafe: (...args) => mockQuery(...args) }),
}));

const { localizePublicResponse } = require("../../middleware/publicLocaleMiddleware");

const product = {
  id: "p1",
  name: "عباية عائشة",
  description: "<p>وصف</p>",
  category: { id: "c1", name: "عبايات" },
  metadata: JSON.stringify({ i18n: { en: { description: "<p>Text</p>" } } }),
};

const respond = (lang, companyId, payload) => new Promise((resolve) => {
  const res = { json: resolve };
  localizePublicResponse({ query: { lang }, companyId }, res, () => res.json(payload));
});

describe("publicLocaleMiddleware", () => {
  beforeEach(() => {
    mockQuery.mockReset()
      .mockResolvedValueOnce([{ id: "p1", nameEn: "Aisha Abaya" }])
      .mockResolvedValueOnce([{ id: "c1", nameEn: "Abayas" }]);
  });

  it("returns the English name, category and description for ?lang=en", async () => {
    const { data } = await respond("en", "company-a", { data: product });
    expect(data).toMatchObject({ name: "Aisha Abaya", description: "<p>Text</p>", category: { id: "c1", name: "Abayas" } });
  });

  it("keeps the Arabic description when there is no English one", async () => {
    const { data } = await respond("en", "company-b", { data: [{ ...product, metadata: "not json" }] });
    expect(data[0]).toMatchObject({ name: "Aisha Abaya", description: "<p>وصف</p>" });
  });

  it("leaves Arabic requests untouched", async () => {
    const payload = { data: product };
    expect(await respond("", "company-c", payload)).toBe(payload);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
