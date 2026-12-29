"use strict";

const mockPrisma = {
  product: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  category: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  article: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  storePage: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  academyCourse: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  productLandingPage: {
    findFirst: jest.fn(),
  },
  homepageTemplate: {
    findFirst: jest.fn(),
  },
  storefrontSettings: {
    findUnique: jest.fn(),
  },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClientAsync: jest.fn().mockImplementation(async () => mockPrisma),
  safeQuery: jest.fn((fn, fallback) => fn().catch(() => fallback)),
}));

const { handleStorefrontRobots } = require("../../controller/storefrontRobotsController");
const { handleStorefrontSitemap } = require("../../controller/storefrontSitemapController");
const {
  handleStorefrontShell,
  clearStorefrontHtmlCache,
} = require("../../controller/storefrontHtmlController");

describe("Storefront SEO Controllers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.product.findMany.mockResolvedValue([]);
    mockPrisma.category.findMany.mockResolvedValue([]);
    mockPrisma.article.findMany.mockResolvedValue([]);
    mockPrisma.storePage.findMany.mockResolvedValue([]);
    mockPrisma.academyCourse.findMany.mockResolvedValue([]);
    mockPrisma.product.findFirst.mockResolvedValue(null);
    mockPrisma.category.findFirst.mockResolvedValue(null);
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.storePage.findFirst.mockResolvedValue(null);
    mockPrisma.academyCourse.findFirst.mockResolvedValue(null);
    mockPrisma.productLandingPage.findFirst.mockResolvedValue(null);
    mockPrisma.homepageTemplate.findFirst.mockResolvedValue(null);
    mockPrisma.storefrontSettings.findUnique.mockResolvedValue(null);
  });

  describe("storefrontRobotsController", () => {
    it("returns standard robots.txt with sitemap reference and disallow rules", async () => {
      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "swan.maxp.online" : null)),
        protocol: "https",
        company: { isActive: true },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontRobots(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.headers["Content-Type"]).toBe("text/plain; charset=utf-8");
      expect(res.send).toHaveBeenCalled();
      const output = res.send.mock.calls[0][0];
      expect(output).toContain("Disallow: /cart");
      expect(output).toContain("Disallow: /checkout");
      expect(output).toContain("Disallow: /*?search=*");
      expect(output).toContain("Sitemap: https://swan.maxp.online/sitemap.xml");
    });

    it("returns Disallow all if company is inactive", async () => {
      const req = {
        get: jest.fn(() => "swan.maxp.online"),
        protocol: "https",
        company: { isActive: false },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontRobots(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.send).toHaveBeenCalledWith("User-agent: *\nDisallow: /\n");
    });
  });

  describe("storefrontSitemapController", () => {
    it("generates valid XML sitemap with homepage, categories, products, and articles", async () => {
      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: "prod-1",
          slug: "summer-dress",
          name: "فستان صيفي",
          updatedAt: new Date("2026-08-01T12:00:00Z"),
          images: JSON.stringify(["https://img.cdn/dress1.jpg"]),
        },
      ]);
      mockPrisma.category.findMany.mockResolvedValue([
        {
          id: "cat-1",
          slug: "dresses",
          name: "فساتين",
          updatedAt: new Date("2026-07-15T10:00:00Z"),
        },
      ]);
      mockPrisma.article.findMany.mockResolvedValue([
        {
          id: "art-1",
          slug: "summer-trends",
          title: "صيحات الصيف",
          publishedAt: new Date("2026-08-10T09:00:00Z"),
          updatedAt: new Date("2026-08-10T09:00:00Z"),
          heroImage: "https://img.cdn/trend.jpg",
        },
      ]);
      mockPrisma.storePage.findMany.mockResolvedValue([
        {
          id: "page-1",
          slug: "about-us",
          updatedAt: new Date("2026-06-01T00:00:00Z"),
        },
      ]);

      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "swan.maxp.online" : null)),
        protocol: "https",
        company: { id: "company-123", isActive: true },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontSitemap(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.headers["Content-Type"]).toBe("application/xml; charset=utf-8");
      expect(res.headers["X-Robots-Tag"]).toBe("index, follow");
      expect(res.send).toHaveBeenCalled();
      const xml = res.send.mock.calls[0][0];

      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain("<loc>https://swan.maxp.online/</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/shop</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/collections/dresses</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/product/summer-dress</loc>");
      expect(xml).toContain("<image:loc>https://img.cdn/dress1.jpg</image:loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/articles/summer-trends</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/about-us</loc>");
    });

    it("advertises exact reachable slug for products with underscores (e.g. Hagar_Khfaf) instead of dead 404 links", async () => {
      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: "cmv45r1uz19oxjup993hrp3ov",
          slug: "Hagar_Khfaf",
          name: "كرتونة حجر خفاف",
          updatedAt: new Date("2026-10-22T12:00:00Z"),
          images: JSON.stringify(["https://img.cdn/hagar.jpg"]),
        },
      ]);

      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "ahmedgad.maxp.online" : null)),
        protocol: "https",
        company: { id: "cmttxw3hg1wq4ju430g8muja0", isActive: true },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontSitemap(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(200);
      const xml = res.send.mock.calls[0][0];

      // Must advertise the reachable URL that returns 200, NEVER the dead hyphenated one
      expect(xml).toContain("<loc>https://ahmedgad.maxp.online/product/Hagar_Khfaf</loc>");
      expect(xml).not.toContain("<loc>https://ahmedgad.maxp.online/product/Hagar-Khfaf</loc>");
    });

    it("includes published academy courses on company subdomain without 302 apex redirects", async () => {
      mockPrisma.academyCourse.findMany.mockResolvedValue([
        {
          id: "cmuzmwaxs07r2juml2v04xon5",
          slug: "cmuzmwaxs07r2juml2v04xon5",
          title: "كورس MaxP — من أول إعلان لأول نظام",
          thumbnailUrl: "https://maxp.online/og/p1_course-path_1200x628.png",
          updatedAt: new Date("2026-10-18T10:00:00Z"),
        },
      ]);

      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "max-p.maxp.online" : null)),
        protocol: "https",
        company: { id: "cmopgxu3a07i4jujj6f1oh32h", slug: "max-p", isActive: true },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontSitemap(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(200);
      const xml = res.send.mock.calls[0][0];

      expect(xml).toContain("<loc>https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5</loc>");
      expect(xml).not.toContain("<loc>https://maxp.online/portal/course/");
    });

    it("omits academy courses for non-max-p tenants whose course pages are noindex (SITEMAP-COURSE-NOINDEX-1)", async () => {
      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: "prod-swan",
          slug: "swan-shirt",
          name: "تيشيرت سوان",
          updatedAt: new Date("2026-11-01T12:00:00Z"),
          images: JSON.stringify([]),
        },
      ]);
      mockPrisma.academyCourse.findMany.mockResolvedValue([
        {
          id: "swan-demo-course-id",
          slug: "swan-demo-course",
          title: "دورة تسويق وإدارة متجر سوان — تجريبية",
          thumbnailUrl: "https://swan.maxp.online/og/swan-course.png",
          updatedAt: new Date("2026-12-02T10:00:00Z"),
        },
      ]);

      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "swan.maxp.online" : null)),
        protocol: "https",
        company: { id: "swan-company-id", slug: "swan", isActive: true },
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontSitemap(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(200);
      const xml = res.send.mock.calls[0][0];

      // Course pages on non-max-p tenants are served "noindex, follow" by
      // storefrontHtmlController, so the sitemap must not advertise them.
      expect(xml).not.toContain("/portal/course/");
      expect(xml).not.toContain("/academy/course/");

      // Every other sitemap section keeps working.
      expect(xml).toContain("<loc>https://swan.maxp.online/</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/shop</loc>");
      expect(xml).toContain("<loc>https://swan.maxp.online/product/swan-shirt</loc>");
    });

    it("serves apex public routes sitemap with canonical course subdomain when called without company on apex", async () => {
      const req = {
        get: jest.fn((header) => (header.toLowerCase() === "host" ? "maxp.online" : null)),
        protocol: "https",
        company: null,
      };
      const res = {
        headers: {},
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        status: jest.fn().mockReturnThis(),
        send: jest.fn(),
      };

      await handleStorefrontSitemap(req, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(200);
      const xml = res.send.mock.calls[0][0];

      expect(xml).toContain("<loc>https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5</loc>");
      expect(xml).not.toContain("<loc>https://maxp.online/portal/course/");
    });
  });

  describe("storefrontHtmlController — nested store page SSR (SHOP-PAGE-SSR-1)", () => {
    const buildShellRequest = (path) => ({
      method: "GET",
      path,
      url: path,
      originalUrl: path,
      query: {},
      companyId: "swan-company-id",
      company: {
        id: "swan-company-id",
        name: "Swan",
        slug: "swan",
        currency: "EGP",
        settings: JSON.stringify({ description: "احذية فاخرة" }),
      },
      headers: {
        host: "swan.maxp.online",
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      get: jest.fn((header) =>
        String(header).toLowerCase() === "host" ? "swan.maxp.online" : null,
      ),
      protocol: "https",
    });

    const buildShellResponse = () => {
      const res = {
        headers: {},
        statusCode: null,
        body: null,
        set: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        setHeader: jest.fn((key, value) => {
          res.headers[key] = value;
        }),
        getHeader: jest.fn((key) => res.headers[key] ?? null),
        removeHeader: jest.fn(),
        status: jest.fn((code) => {
          res.statusCode = code;
          return res;
        }),
        send: jest.fn((body) => {
          res.body = body;
        }),
        redirect: jest.fn(),
      };
      return res;
    };

    describe("product first view", () => {
      const product = {
        id: "p1",
        name: "Swan Boot",
        slug: "swan-boot",
        price: 650,
        mainImage: "/uploads/products/boot.jpg",
        images: '["/uploads/products/boot.jpg"]',
        productVariants: [],
        productReviews: [],
      };
      const render = async (path, query = {}) => {
        clearStorefrontHtmlCache();
        mockPrisma.product.findFirst.mockResolvedValue(product);
        const res = buildShellResponse();
        await handleStorefrontShell({ ...buildShellRequest(path), query }, res, jest.fn());
        return res;
      };

      it("sends the photo and name on a plain product page", async () => {
        const res = await render("/product/swan-boot");

        expect(res.statusCode).toBe(200);
        expect(res.body).toContain("data-sf-first-view");
        expect(res.body).toContain("<h1>Swan Boot</h1>");
      });

      it("sends none in previews, on admin product addresses and when the product is missing", async () => {
        expect((await render("/product/swan-boot", { previewTheme: "modern-minimal" })).body || "").not.toContain("data-sf-first-view");
        expect((await render("/product/swan-boot", { preview: "1" })).body || "").not.toContain("data-sf-first-view");
        expect((await render("/products/new")).body || "").not.toContain("data-sf-first-view");
        expect((await render("/products/swan-boot/edit")).body || "").not.toContain("data-sf-first-view");

        clearStorefrontHtmlCache();
        mockPrisma.product.findFirst.mockResolvedValue(null);
        const missing = buildShellResponse();
        await handleStorefrontShell(buildShellRequest("/product/gone"), missing, jest.fn());
        expect(missing.body || "").not.toContain("data-sf-first-view");
      });
    });

    beforeEach(() => {
      clearStorefrontHtmlCache();
    });

    it("serves /shop/page/:slug with the store page meta and index,follow", async () => {
      mockPrisma.storePage.findFirst.mockResolvedValue({
        title: "سياسة الشحن والتوصيل",
        metaTitle: null,
        metaDescription: null,
      });

      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/shop/page/shipping-policy"), res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("<title>سياسة الشحن والتوصيل | Swan</title>");
      expect(res.body).toContain('<meta name="robots" content="index, follow" />');
      expect(res.body).toContain(
        '<link rel="canonical" href="https://swan.maxp.online/shipping-policy" />',
      );
      expect(mockPrisma.storePage.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: "swan-company-id", slug: "shipping-policy", isActive: true },
        }),
      );
    });

    it("serves /pages/:slug with the store page meta and index,follow", async () => {
      mockPrisma.storePage.findFirst.mockResolvedValue({
        title: "سياسة الشحن والتوصيل",
        metaTitle: null,
        metaDescription: null,
      });

      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/pages/shipping-policy"), res, jest.fn());

      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("<title>سياسة الشحن والتوصيل | Swan</title>");
      expect(res.body).toContain('<meta name="robots" content="index, follow" />');
      expect(res.body).toContain(
        '<link rel="canonical" href="https://swan.maxp.online/shipping-policy" />',
      );
    });

    it("returns 404 + noindex for a missing /shop/page/:slug (no soft 404)", async () => {
      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/shop/page/nope-xyz"), res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('<meta name="robots" content="noindex, follow" />');
      expect(res.body).not.toContain('<meta name="robots" content="index, follow" />');
      // A store-page miss must never be redirected to a product/landing slug.
      expect(mockPrisma.product.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.productLandingPage.findFirst).not.toHaveBeenCalled();
    });

    it("returns 404 + noindex for a missing /pages/:slug (no soft 404)", async () => {
      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/pages/nope-xyz"), res, jest.fn());

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('<meta name="robots" content="noindex, follow" />');
      expect(res.body).not.toContain('<meta name="robots" content="index, follow" />');
    });

    it("returns 404 + noindex when the store page exists but isActive=false", async () => {
      // The shared storePage lookup filters isActive: true, so an inactive row is null here.
      mockPrisma.storePage.findFirst.mockResolvedValue(null);

      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/shop/page/return-policy"), res, jest.fn());

      expect(res.statusCode).toBe(404);
      expect(res.body).toContain('<meta name="robots" content="noindex, follow" />');
      expect(mockPrisma.storePage.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: "swan-company-id", slug: "return-policy", isActive: true },
        }),
      );
    });

    it("keeps /shop untouched: 200 with the generic store meta", async () => {
      const res = buildShellResponse();
      await handleStorefrontShell(buildShellRequest("/shop"), res, jest.fn());

      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("<title>المتجر | Swan</title>");
      expect(res.body).toContain('<meta name="robots" content="index, follow" />');
      expect(res.body).toContain('<link rel="canonical" href="https://swan.maxp.online/shop" />');
      expect(mockPrisma.storePage.findFirst).not.toHaveBeenCalled();
    });
  });
});
