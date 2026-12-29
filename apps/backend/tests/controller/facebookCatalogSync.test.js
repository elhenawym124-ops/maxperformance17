jest.mock("axios");
const axios = require("axios");

const mockPrisma = {
  company: { findUnique: jest.fn(async () => ({ facebookAdsAccessToken: "ads-token" })) },
  product: { findMany: jest.fn() },
  overlayCampaignProduct: { findMany: jest.fn(async () => []) },
  facebookProductCatalog: { update: jest.fn(), findFirst: jest.fn(async () => null), create: jest.fn(), findMany: jest.fn(async () => []) },
  facebookCatalogProduct: { findFirst: jest.fn(async () => null), create: jest.fn(), update: jest.fn() },
};
jest.mock("../../services/sharedDatabase", () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock("../../services/facebookSystemUserTokenService", () => ({
  resolveSystemUserDirectToken: jest.fn(async (_id, _key, { dedicatedToken }) => dedicatedToken),
}));
const mockBusinesses = jest.fn();
jest.mock("../../services/facebookAdsService", () => jest.fn(() => ({ getBusinesses: mockBusinesses })));

const controller = require("../../controller/facebookCatalogController");

beforeEach(() => jest.clearAllMocks());

test("a product reaches Meta with its price in minor units and the feed's id and link", async () => {
  axios.post.mockResolvedValue({ data: { id: "meta-item-1" } });
  mockPrisma.product.findMany.mockResolvedValue([{
    id: "prod-1", slug: "bag", sku: "SKU-9", name: "Bag", description: null, price: "499.99", stock: 3,
    images: JSON.stringify(["/uploads/a.jpg", "https://cdn.example.com/b.jpg"]),
    company: { name: "Shop", slug: "shop", currency: "EGP" }, category: null,
  }]);

  const result = await controller.syncProductsToFacebook({ id: "cat-1", companyId: "c1", facebookCatalogId: "fb-cat" }, "c1", null, true);

  expect(result.data).toMatchObject({ successful: 1, failed: 0 });
  const [url, body] = axios.post.mock.calls[0];
  expect(url).toMatch(/\/fb-cat\/products$/);
  expect(body).toMatchObject({
    price: 49999, currency: "EGP", retailer_id: "prod-1", description: "Bag",
    url: "https://shop.maxp.online/product/bag",
    additional_image_urls: ["https://cdn.example.com/b.jpg"],
  });
  expect(body.image_url).toMatch(/^https?:\/\/.+\/uploads\/a\.jpg$/);
});

const list = async (query = {}) => {
  const res = { json: jest.fn(), status: jest.fn(() => res) };
  await controller.getCatalogs({ user: { companyId: "c1" }, query }, res);
  return res.json.mock.calls[0][0];
};

test("the list finds the portfolios by itself, and one refused portfolio does not hide the others", async () => {
  mockBusinesses.mockResolvedValue({ success: true, data: [{ id: "b1" }, { id: "b2" }] });
  axios.get.mockImplementation(async (url) => {
    if (url.includes("/b1/")) throw new Error("refused");
    return { data: { data: [{ id: "fb-2", name: "Two", vertical: "commerce", product_count: 7 }] } };
  });
  await list();
  expect(mockPrisma.facebookProductCatalog.create).toHaveBeenCalledTimes(1);
  expect(mockPrisma.facebookProductCatalog.create.mock.calls[0][0].data).toMatchObject({ facebookCatalogId: "fb-2", totalProducts: 7 });
});

test("no portfolio at all is an empty list, not an error", async () => {
  mockBusinesses.mockResolvedValue({ success: true, data: [] });
  expect(await list()).toMatchObject({ success: true, data: [], meta: { reason: "NO_BUSINESS_ID" } });
});
