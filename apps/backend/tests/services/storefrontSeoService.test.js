const {
  buildStorefrontSeoMetadata,
  injectProductFirstView,
  injectStorefrontSeoTags,
  isHtmlRouteRequest,
  resolveProductSeoOverrides,
  resolveRouteContext,
} = require("../../services/storefrontSeoService");

describe("storefrontSeoService", () => {
  test("uses company-specific metadata for storefront homepage", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: {
        name: "Swan",
        logo: "/uploads/brands/swan-logo.png",
        settings: JSON.stringify({
          description: "أحذية عصرية بتصميمات مريحة للحياة اليومية.",
        }),
      },
      storefrontSettings: {
        designTokens: {
          storeName: "Swan Store",
        },
      },
      templateContent: {
        settings: {
          seo: {
            titleTemplate: "%s | {{store}}",
          },
        },
      },
    });

    expect(metadata.title).toBe("Swan Store");
    expect(metadata.description).toBe("أحذية عصرية بتصميمات مريحة للحياة اليومية.");
    expect(metadata.image).toBe("https://swan.maxp.online/uploads/brands/swan-logo.png");
    expect(metadata.faviconUrl).toBe("https://swan.maxp.online/uploads/brands/swan-logo.png");
  });

  test("uses designTokens.seo and designTokens.pages.home.seo when configured", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://bto3-e3lanat.maxp.online/",
      company: {
        name: "Bto3 e3lanat",
        logo: null,
        settings: "{}",
      },
      storefrontSettings: {
        designTokens: {
          storeName: "Bto3 e3lanat",
          themeId: "marketplace-avenue-ar",
          seo: {
            title: "Bto3 e3lanat | متجر بتوع إعلانات",
            description: "متجر بتوع إعلانات للأجهزة المنزلية والإلكترونيات.",
            keywords: "بتوع إعلانات, إلكترونيات",
            ogImage: "https://bto3-e3lanat.maxp.online/cover.jpg",
          },
          pages: {
            home: {
              seo: {
                title: "Bto3 e3lanat | الصفحة الرئيسية للأجهزة والإلكترونيات",
                description: "تسوق أفضل عروض الإلكترونيات والأجهزة المنزلية.",
              },
            },
          },
        },
      },
      templateContent: {},
    });

    expect(metadata.title).toBe("Bto3 e3lanat | الصفحة الرئيسية للأجهزة والإلكترونيات");
    expect(metadata.description).toBe("تسوق أفضل عروض الإلكترونيات والأجهزة المنزلية.");
    expect(metadata.image).toBe("https://bto3-e3lanat.maxp.online/cover.jpg");
    expect(metadata.keywords).toBe("بتوع إعلانات, إلكترونيات");
    expect(metadata.author).toBe("Bto3 e3lanat");

    const html = `<html><head><title>Default</title><meta name="description" content="old"><meta name="keywords" content="platform"><meta name="author" content="Platform"></head><body></body></html>`;
    const injected = injectStorefrontSeoTags(html, metadata);
    expect(injected).toContain("<title>Bto3 e3lanat | الصفحة الرئيسية للأجهزة والإلكترونيات</title>");
    expect(injected).toContain('content="تسوق أفضل عروض الإلكترونيات والأجهزة المنزلية."');
    expect(injected).toContain('name="keywords" content="بتوع إعلانات, إلكترونيات"');
    expect(injected).toContain('name="author" content="Bto3 e3lanat"');
  });

  test("prefers product metadata for product routes", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/swan-motion",
      currentUrl: "https://swan.maxp.online/product/swan-motion",
      company: {
        name: "Swan",
        logo: "/uploads/brands/swan-logo.png",
        settings: "{}",
      },
      storefrontSettings: {
        designTokens: {},
      },
      templateContent: {
        settings: {
          seo: {
            titleTemplate: "%s | {{store}}",
            description: "وصف افتراضي للمتجر",
          },
        },
      },
      product: {
        name: "Swan Motion",
        description: "<p>حذاء خفيف بوسادة مريحة.</p>",
        metaTitle: "Swan Motion | Swan",
        metaDescription: "حذاء نسائي خفيف بوسادة مريحة للارتداء اليومي.",
        mainImage: "/uploads/products/swan-motion-main.jpg",
        images: JSON.stringify(["/uploads/products/swan-motion-2.jpg"]),
      },
    });

    expect(metadata.title).toBe("Swan Motion | Swan");
    expect(metadata.description).toBe("حذاء نسائي خفيف بوسادة مريحة للارتداء اليومي.");
    expect(metadata.image).toBe(
      "https://swan.maxp.online/uploads/products/swan-motion-main.jpg",
    );
    expect(metadata.type).toBe("product");
  });

  // SLUG-404 regression: the canonical/og URL must stay on an address the
  // storefront can actually resolve. A stored "Hagar_Khfaf" cannot be reached
  // as "Hagar-Khfaf" (the product lookup never resolves an underscore alias),
  // so canonicalising it published a dead canonical URL.
  test("keeps the stored underscore slug in the product canonical URL", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/Hagar_Khfaf",
      currentUrl: "https://ahmedgad.maxp.online/product/Hagar_Khfaf",
      company: { name: "Ahmed Gad", logo: "", settings: "{}" },
      storefrontSettings: { designTokens: {} },
      templateContent: { settings: { seo: { titleTemplate: "%s | {{store}}" } } },
      product: {
        name: "كرتونة حجر خفاف – 120 قطعة",
        slug: "Hagar_Khfaf",
        description: "<p>حجر خفاف من المصنع.</p>",
        price: 1200,
        mainImage: "/uploads/products/product-a11daf6e.png",
        images: "[]",
      },
    });

    expect(metadata.url).toBe(
      "https://ahmedgad.maxp.online/product/Hagar_Khfaf",
    );
  });

  test("still hyphenates a space-based product slug in the canonical URL", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/swan%20edge",
      currentUrl: "https://swan.maxp.online/product/swan%20edge",
      company: { name: "Swan", logo: "", settings: "{}" },
      storefrontSettings: { designTokens: {} },
      templateContent: { settings: { seo: { titleTemplate: "%s | {{store}}" } } },
      product: {
        name: "Swan Edge",
        slug: "swan edge",
        description: "<p>حذاء.</p>",
        price: 500,
        mainImage: "/uploads/products/swan-edge.jpg",
        images: "[]",
      },
    });

    expect(metadata.url).toBe("https://swan.maxp.online/product/swan-edge");
  });

  test("reads product seo overrides from product metadata payloads", () => {
    const product = resolveProductSeoOverrides({
      name: "Boot Swan",
      description: "Fallback description",
      metadata: JSON.stringify({
        metaTitle: "Boot Swan SEO",
        seo: {
          metaDescription: "وصف SEO محفوظ داخل metadata",
        },
      }),
    });

    expect(product.metaTitle).toBe("Boot Swan SEO");
    expect(product.metaDescription).toBe("وصف SEO محفوظ داخل metadata");
  });

  test("injects updated seo tags into the storefront shell", () => {
    const html = `<!DOCTYPE html>
<html lang="ar">
<head>
  <meta name="description" content="old description" />
  <meta property="og:title" content="old title" />
  <meta property="og:description" content="old og description" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://example.com" />
  <meta property="og:image" content="/old.png" />
  <meta name="twitter:title" content="old twitter title" />
  <meta name="twitter:description" content="old twitter description" />
  <link rel="icon" href="/vite.svg" />
  <title>Old Title</title>
</head>
<body></body>
</html>`;

    const updated = injectStorefrontSeoTags(html, {
      title: "Swan Store",
      description: "وصف خاص بمتجر Swan",
      image: "https://swan.maxp.online/uploads/swan-og.jpg",
      faviconUrl: "https://swan.maxp.online/uploads/swan-icon.png",
      siteName: "Swan Store",
      url: "https://swan.maxp.online/",
      type: "website",
    });

    expect(updated).toContain("<title>Swan Store</title>");
    expect(updated).toContain('property="og:title" content="Swan Store"');
    expect(updated).toContain('name="description" content="وصف خاص بمتجر Swan"');
    expect(updated).toContain('name="twitter:image" content="https://swan.maxp.online/uploads/swan-og.jpg"');
    expect(updated).toContain('rel="icon" href="https://swan.maxp.online/uploads/swan-icon.png"');
    expect(updated).toContain('rel="canonical" href="https://swan.maxp.online/"');
  });

  test.each([
    ["its own photo", { images: '["/uploads/products/black.jpg"]' }, "black.jpg"],
    ["the photo set for its color", { images: null }, "color-black.jpg"],
    ["no photo", { name: "أبيض - 38", images: "[]" }, "main.jpg"],
  ])("preloads the photo the product page opens on: first option with %s", (_label, variant, file) => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/boot",
      currentUrl: "https://shop.maxp.online/product/boot",
      company: { id: "c1", name: "Shop", slug: "shop" },
      product: {
        id: "p1",
        name: "Boot",
        slug: "boot",
        price: 100,
        mainImage: "/uploads/products/main.jpg",
        images: '["/uploads/products/main.jpg"]',
        metadata: JSON.stringify({
          variantSettings: { attributeImages: { Color: { "أسود": "/uploads/products/color-black.jpg" } } },
        }),
        productVariants: [{ name: "أسود - 37", metadata: null, ...variant }],
      },
    });
    const html = injectStorefrontSeoTags("<html><head></head><body></body></html>", metadata);
    const preload = html.match(/<link rel="preload" as="image"[^>]*>/)[0];

    expect(preload).toContain(encodeURIComponent(`/uploads/products/${file}`));
    expect(html).toContain('property="og:image" content="https://shop.maxp.online/uploads/products/main.jpg"');
  });

  describe("product first view", () => {
    const shell = '<html><head></head><body><div id="initial-loading"></div><div id="root"><p>app</p></div></body></html>';
    const productMetadata = (product = {}) =>
      buildStorefrontSeoMetadata({
        pathname: "/product/boot",
        currentUrl: "https://shop.maxp.online/product/boot",
        company: { id: "c1", name: "Shop", slug: "shop" },
        product: { id: "p1", name: "Boot", slug: "boot", price: 100, mainImage: "/uploads/products/main.jpg", ...product },
      });

    test("puts the photo and the name before the app root, with the photo the page preloads", () => {
      const metadata = productMetadata();
      const html = injectProductFirstView(injectStorefrontSeoTags(shell, metadata), metadata, {
        name: 'Boot <b>"2in1"</b>',
      });
      const firstView = html.match(/<div data-sf-first-view[\s\S]*?<\/h1><\/div><\/div>/)[0];
      const preloadSrcset = html.match(/imagesrcset="([^"]+)"/)[1];

      expect(html.indexOf("data-sf-first-view")).toBeLessThan(html.indexOf('<div id="root">'));
      expect(html).toContain('<div id="root"><p>app</p></div>');
      expect(firstView).toContain(`srcset="${preloadSrcset}"`);
      expect(firstView).toContain("<h1>Boot &lt;b&gt;&quot;2in1&quot;&lt;/b&gt;</h1>");
      expect(firstView).toContain('dir="rtl"');
      // never stays on top by itself, and replaces the spinner
      expect(firstView).toContain("12s forwards");
      expect(firstView).toContain("#initial-loading{display:none!important}");
    });

    test("is left out when there is no photo it can resize, no name, or the page is not a product", () => {
      const external = productMetadata({ mainImage: "https://cdn.example.com/a.jpg" });
      const home = buildStorefrontSeoMetadata({
        pathname: "/",
        currentUrl: "https://shop.maxp.online/",
        company: { id: "c1", name: "Shop", slug: "shop" },
      });

      expect(injectProductFirstView(shell, external, { name: "Boot" })).toBe(shell);
      expect(injectProductFirstView(shell, productMetadata(), { name: " " })).toBe(shell);
      expect(injectProductFirstView(shell, home, { name: "Boot" })).toBe(shell);
    });
  });

  test("injects product JSON-LD schema and hero image preload for product routes", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/swan-motion",
      currentUrl: "https://swan.maxp.online/product/swan-motion",
      company: { name: "Swan", currency: "EGP" },
      product: {
        name: "Swan Motion",
        price: 499,
        currency: "EGP",
        mainImage: "/uploads/products/swan-motion.jpg",
      },
    });

    expect(metadata.jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Swan Motion",
      offers: {
        "@type": "Offer",
        price: 499,
        priceCurrency: "EGP",
        availability: "https://schema.org/InStock",
      },
    });

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('rel="preload" as="image"');
    expect(updated).toContain('fetchpriority="high"');
    expect(updated).toContain('application/ld+json');
    expect(updated).toContain('"@type":"Product"');
  });

  test("treats HEAD storefront shell probes as HTML route requests", () => {
    expect(
      isHtmlRouteRequest({
        method: "HEAD",
        path: "/shop",
        headers: {
          accept: "text/html,application/xhtml+xml",
        },
      }),
    ).toBe(true);
  });

  test("cleans tracking parameters from canonical URL", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/shop",
      currentUrl: "https://swan.maxp.online/shop?utm_source=facebook&fbclid=123456&gclid=789",
      company: { name: "Swan" },
    });

    expect(metadata.url).toBe("https://swan.maxp.online/shop");
    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);
    expect(updated).toContain('<link rel="canonical" href="https://swan.maxp.online/shop" />');
    expect(updated).not.toContain("fbclid");
    expect(updated).not.toContain("utm_source");
  });

  test("builds category SEO metadata and CollectionPage schema", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/collections/summer-shoes",
      currentUrl: "https://swan.maxp.online/collections/summer-shoes",
      company: { name: "Swan" },
      category: {
        name: "Summer Shoes",
        slug: "summer-shoes",
        metaTitle: "أحذية صيفية مريحة | Swan",
        metaDescription: "تسوق أفضل الأحذية الصيفية المريحة بأفضل الأسعار.",
        image: "/uploads/categories/shoes.jpg",
      },
    });

    expect(metadata.title).toBe("أحذية صيفية مريحة | Swan");
    expect(metadata.description).toBe("تسوق أفضل الأحذية الصيفية المريحة بأفضل الأسعار.");
    expect(metadata.jsonLd).toMatchObject({
      "@context": "https://schema.org",
      // T14: collection pages now emit ItemList (was CollectionPage) so Google
      // can render the category carousel; the breadcrumb schema is unchanged.
      "@type": "ItemList",
      name: "أحذية صيفية مريحة | Swan",
    });
    expect(metadata.breadcrumbsJsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
    });
  });

  test("includes reviews aggregate rating in product schema and commerce meta tags", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/swan-pro",
      currentUrl: "https://swan.maxp.online/product/swan-pro",
      company: { name: "Swan", currency: "EGP" },
      product: {
        name: "Swan Pro",
        price: 750,
        currency: "EGP",
        sku: "SWAN-PRO-01",
        trackInventory: true,
        stock: 15,
      },
      reviews: {
        avgRating: 4.8,
        count: 24,
      },
    });

    expect(metadata.jsonLd.aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: "4.8",
      reviewCount: 24,
      bestRating: "5",
      worstRating: "1",
    });
    expect(metadata.jsonLd.offers.availability).toBe("https://schema.org/InStock");
    expect(metadata.jsonLd.sku).toBe("SWAN-PRO-01");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);
    expect(updated).toContain('<meta property="product:price:amount" content="750" />');
    expect(updated).toContain('<meta property="product:price:currency" content="EGP" />');
    expect(updated).toContain('<meta property="product:availability" content="https://schema.org/InStock" />');
    expect(updated).toContain('<meta property="product:retailer_item_id" content="SWAN-PRO-01" />');
  });

  test("detects out-of-stock product and reflects OutOfStock in schema and meta", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/swan-zero",
      currentUrl: "https://swan.maxp.online/product/swan-zero",
      company: { name: "Swan", currency: "EGP" },
      product: {
        name: "Swan Zero",
        price: 300,
        trackInventory: true,
        stock: 0,
      },
    });

    expect(metadata.jsonLd.offers.availability).toBe("https://schema.org/OutOfStock");
    expect(metadata.availability).toBe("https://schema.org/OutOfStock");
  });

  test("injects Google and Facebook site verification meta tags", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: {
        name: "Swan",
        settings: JSON.stringify({
          googleSiteVerification: "google-xyz-12345",
          facebookDomainVerification: "fb-domain-67890",
        }),
      },
    });

    expect(metadata.googleSiteVerification).toBe("google-xyz-12345");
    expect(metadata.facebookDomainVerification).toBe("fb-domain-67890");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);
    expect(updated).toContain('<meta name="google-site-verification" content="google-xyz-12345" />');
    expect(updated).toContain('<meta name="facebook-domain-verification" content="fb-domain-67890" />');
  });

  test("builds OnlineStore JSON-LD schema with social links and contact info for homepage", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: {
        name: "Swan",
        phone: "+201000000000",
        email: "support@swan.com",
        settings: JSON.stringify({
          facebook: "https://facebook.com/swanstore",
          instagram: "https://instagram.com/swanstore",
          tiktok: "https://tiktok.com/@swanstore",
        }),
      },
    });

    expect(metadata.secondaryJsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "OnlineStore",
      name: "Swan",
      url: "https://swan.maxp.online/",
      telephone: "+201000000000",
      email: "support@swan.com",
      priceRange: "$$",
      sameAs: [
        "https://facebook.com/swanstore",
        "https://instagram.com/swanstore",
        "https://tiktok.com/@swanstore",
      ],
    });
  });

  test.each([
    ["shown", { email: "hello@swan.com", showEmail: true }, "hello@swan.com"],
    ["hidden", { email: "hello@swan.com", showEmail: false }, undefined],
    ["empty", { email: "", showEmail: true }, undefined],
    ["never set", null, "account@swan.com"],
  ])("gives search engines the footer email, not the account one: %s", (_case, footerSettings, expected) => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: { name: "Swan", email: "account@swan.com", settings: "{}" },
      footerSettings,
    });

    expect(metadata.secondaryJsonLd.email).toBe(expected);
  });

  test("injects preconnect and dns-prefetch resource hints for external CDN image origins", () => {
    const metadata = {
      title: "Test Store",
      description: "Test description",
      url: "https://mystore.com/",
      image: "https://cdn.images.net/products/item1.jpg",
      siteName: "Test Store",
      direction: "rtl",
    };

    const html = `<!DOCTYPE html><html lang="ar"><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('<link rel="preconnect" href="https://cdn.images.net" crossorigin />');
    expect(updated).toContain('<link rel="dns-prefetch" href="https://cdn.images.net" />');
    expect(updated).toContain('<link rel="preload" href="/api/v1/public/storefront/settings" as="fetch" crossorigin="use-credentials" />');
  });

  test("injects dynamic html lang and dir matching theme direction (LTR/RTL)", () => {
    const metadataLtr = {
      title: "English Store",
      description: "English desc",
      url: "https://en.mystore.com/",
      siteName: "English Store",
      direction: "ltr",
    };

    const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><title>Old</title></head><body></body></html>`;
    const updatedLtr = injectStorefrontSeoTags(html, metadataLtr);
    expect(updatedLtr).toContain('<html lang="en" dir="ltr">');

    const metadataRtl = {
      title: "Arabic Store",
      description: "Arabic desc",
      url: "https://ar.mystore.com/",
      siteName: "Arabic Store",
      direction: "rtl",
    };
    const updatedRtl = injectStorefrontSeoTags(html, metadataRtl);
    expect(updatedRtl).toContain('<html lang="ar" dir="rtl">');
  });

  test("builds tailored SEO descriptions for store pages /shop, /collections, and /sale", () => {
    const shopMeta = buildStorefrontSeoMetadata({
      pathname: "/shop",
      currentUrl: "https://swan.maxp.online/shop",
      company: { name: "Swan" },
    });
    expect(shopMeta.title).toBe("المتجر | Swan");
    expect(shopMeta.description).toContain("Swan");
    expect(shopMeta.description).not.toContain("تعطيل JavaScript");

    const collMeta = buildStorefrontSeoMetadata({
      pathname: "/collections",
      currentUrl: "https://swan.maxp.online/collections",
      company: { name: "Swan" },
    });
    expect(collMeta.title).toBe("التصنيفات | Swan");
    expect(collMeta.description).toContain("Swan");

    const saleMeta = buildStorefrontSeoMetadata({
      pathname: "/sale",
      currentUrl: "https://swan.maxp.online/sale?page=2",
      company: { name: "Swan" },
    });
    expect(saleMeta.title).toBe("التخفيضات | Swan");
    expect(saleMeta.description).toContain("Swan");
  });

  test("uses product slug or category fallback instead of generic 'المنتج' title", () => {
    // When product is null on /product/three-line route
    const fallbackMeta = buildStorefrontSeoMetadata({
      pathname: "/product/three-line",
      currentUrl: "https://swan.maxp.online/product/three-line",
      company: { name: "Swan" },
    });
    expect(fallbackMeta.title).toBe("three line | Swan");
    expect(fallbackMeta.description).toContain("three line");

    // When product exists but has no name or metaTitle
    const productWithCategory = buildStorefrontSeoMetadata({
      pathname: "/product/prod-123",
      currentUrl: "https://swan.maxp.online/product/prod-123",
      company: { name: "Swan" },
      product: {
        category: { name: "أحذية رياضية" },
      },
    });
    expect(productWithCategory.title).toBe("منتج أحذية رياضية | Swan");
  });

  test("uses custom storePage title, metaTitle, and metaDescription when provided", () => {
    // When custom storePage has metaTitle and metaDescription
    const customPageMeta = buildStorefrontSeoMetadata({
      pathname: "/vip-club",
      currentUrl: "https://swan.maxp.online/vip-club",
      company: { name: "Swan" },
      storePage: {
        title: "نادي كبار العملاء",
        metaTitle: "انضم إلى نادي كبار العملاء في سوان",
        metaDescription: "برنامج ولاء خاص ومكافآت حصرية لعملاء سوان.",
        slug: "vip-club",
      },
    });
    expect(customPageMeta.title).toBe("انضم إلى نادي كبار العملاء في سوان");
    expect(customPageMeta.description).toBe("برنامج ولاء خاص ومكافآت حصرية لعملاء سوان.");

    // When custom storePage has title only (no metaTitle or metaDescription)
    const titleOnlyMeta = buildStorefrontSeoMetadata({
      pathname: "/custom-warranty",
      currentUrl: "https://swan.maxp.online/custom-warranty",
      company: {
        name: "Swan",
        settings: JSON.stringify({ description: "احذية فاخرة" }),
      },
      storePage: {
        title: "سياسة الضمان المعتمد",
        slug: "custom-warranty",
      },
    });
    expect(titleOnlyMeta.title).toBe("سياسة الضمان المعتمد | Swan");
    expect(titleOnlyMeta.description).toBe("سياسة الضمان المعتمد — Swan. احذية فاخرة");
  });

  test("translates common English policy and store page slugs to Arabic and starts description with page title", () => {
    // /terms with store description
    const termsMeta = buildStorefrontSeoMetadata({
      pathname: "/terms",
      currentUrl: "https://swan.maxp.online/terms",
      company: {
        name: "Swan",
        settings: JSON.stringify({ description: "احذية فاخرة" }),
      },
    });
    expect(termsMeta.title).toBe("الشروط والأحكام | Swan");
    expect(termsMeta.description).toBe("الشروط والأحكام — Swan. احذية فاخرة");
    expect(termsMeta.description.startsWith("الشروط والأحكام")).toBe(true);

    // /about-us without store description
    const aboutMeta = buildStorefrontSeoMetadata({
      pathname: "/about-us",
      currentUrl: "https://tato.maxp.online/about-us",
      company: { name: "TATO" },
    });
    expect(aboutMeta.title).toBe("من نحن | TATO");
    expect(aboutMeta.description.startsWith("من نحن")).toBe(true);
    expect(aboutMeta.description).toContain("TATO");

    // /privacy, /contact, /shipping-policy, /return-policy, /refund-policy
    const privacyMeta = buildStorefrontSeoMetadata({
      pathname: "/privacy",
      currentUrl: "https://swan.maxp.online/privacy",
      company: { name: "Swan" },
    });
    expect(privacyMeta.title).toBe("سياسة الخصوصية | Swan");
    expect(privacyMeta.description.startsWith("سياسة الخصوصية")).toBe(true);

    const contactMeta = buildStorefrontSeoMetadata({
      pathname: "/contact",
      currentUrl: "https://swan.maxp.online/contact",
      company: { name: "Swan" },
    });
    expect(contactMeta.title).toBe("اتصل بنا | Swan");

    const shippingMeta = buildStorefrontSeoMetadata({
      pathname: "/shipping-policy",
      currentUrl: "https://swan.maxp.online/shipping-policy",
      company: { name: "Swan" },
    });
    expect(shippingMeta.title).toBe("سياسة الشحن والتوصيل | Swan");

    const returnMeta = buildStorefrontSeoMetadata({
      pathname: "/return-policy",
      currentUrl: "https://swan.maxp.online/return-policy",
      company: { name: "Swan" },
    });
    expect(returnMeta.title).toBe("سياسة الاستبدال والاسترجاع | Swan");

    const refundMeta = buildStorefrontSeoMetadata({
      pathname: "/refund-policy",
      currentUrl: "https://swan.maxp.online/refund-policy",
      company: { name: "Swan" },
    });
    expect(refundMeta.title).toBe("سياسة الاسترداد | Swan");
  });

  test("normalizes product canonical URL when product slug contains spaces or special characters", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/%C5%9E%C4%B1k-Sole",
      currentUrl: "https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole",
      company: { name: "Swan" },
      product: {
        id: "prod_123",
        name: "Şık Sole",
        slug: "Şık Sole", // Raw slug with spaces in DB
        price: 1200,
      },
    });

    expect(metadata.url).toBe("https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole");
    expect(metadata.jsonLd.offers.url).toBe("https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('rel="canonical" href="https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole"');
    expect(updated).toContain('property="og:url" content="https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole"');
    expect(updated).toContain('"url":"https://swan.maxp.online/product/%C5%9E%C4%B1k-Sole"');
  });

  test("builds indexable course SEO metadata on max-p subdomain", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/portal/course/cmuzmwaxs07r2juml2v04xon5",
      currentUrl: "https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5",
      company: { id: "cmopgxu3a07i4jujj6f1oh32h", name: "Max P", slug: "max-p" },
      course: {
        title: "كورس MaxP — من أول إعلان لأول نظام",
        description: "25 درس لصاحب المحل المصري",
        image: "https://maxp.online/og/p1_course-path_1200x628.png",
        price: 500,
        currency: "EGP",
        type: "product",
      },
      noIndex: false,
      robots: "index, follow",
    });

    expect(metadata.title).toBe("كورس MaxP — من أول إعلان لأول نظام");
    expect(metadata.description).toBe("25 درس لصاحب المحل المصري");
    expect(metadata.url).toBe("https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5");
    expect(metadata.noIndex).toBe(false);
    expect(metadata.robots).toBe("index, follow");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('<title>كورس MaxP — من أول إعلان لأول نظام</title>');
    expect(updated).toContain('<meta name="robots" content="index, follow" />');
    expect(updated).toContain('<link rel="canonical" href="https://max-p.maxp.online/portal/course/cmuzmwaxs07r2juml2v04xon5" />');
    expect(updated).toContain('<meta property="og:title" content="كورس MaxP — من أول إعلان لأول نظام" />');
    expect(updated).toContain('<meta property="og:image" content="https://maxp.online/og/p1_course-path_1200x628.png" />');
  });

  test("injects robots noindex on other tenant course or portal routes", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/portal/course/test-course",
      currentUrl: "https://swan.maxp.online/portal/course/test-course",
      company: { id: "cmopgxu3a07i4jujj6f1oh32h_swan", name: "Swan", slug: "swan" },
      noIndex: true,
      robots: "noindex, follow",
    });

    expect(metadata.noIndex).toBe(true);
    expect(metadata.robots).toBe("noindex, follow");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('<meta name="robots" content="noindex, follow" />');
  });

  test("part 1: product page metadata sets clean entityName without store suffix while title keeps suffix", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/sswan",
      currentUrl: "https://swan.maxp.online/product/sswan",
      company: { name: "Swan" },
      templateContent: {
        settings: {
          seo: {
            titleTemplate: "%s | {{store}}",
          },
        },
      },
      product: {
        name: "كوتشي الاسكوتش من سوان",
        price: 399,
        currency: "EGP",
        slug: "sswan",
      },
    });

    // Clean entity name has no store suffix
    expect(metadata.entityName).toBe("كوتشي الاسكوتش من سوان");
    // <title> keeps the store suffix
    expect(metadata.title).toBe("كوتشي الاسكوتش من سوان | Swan");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body><div id="root"></div></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    // og:title uses clean entityName
    expect(updated).toContain('<meta property="og:title" content="كوتشي الاسكوتش من سوان" />');
    // <title> still carries store suffix
    expect(updated).toContain('<title>كوتشي الاسكوتش من سوان | Swan</title>');

    // Product JSON-LD schema is present and keeps clean name and offers
    expect(metadata.jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "كوتشي الاسكوتش من سوان",
      offers: {
        "@type": "Offer",
        price: 399,
        priceCurrency: "EGP",
      },
    });
  });

  test("part 1: category page metadata sets clean entityName without store suffix while title keeps suffix", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/collections/shoes",
      currentUrl: "https://swan.maxp.online/collections/shoes",
      company: { name: "Swan" },
      templateContent: {
        settings: {
          seo: {
            titleTemplate: "%s | {{store}}",
          },
        },
      },
      category: {
        name: "أحذية رياضية",
        slug: "shoes",
      },
    });

    expect(metadata.entityName).toBe("أحذية رياضية");
    expect(metadata.title).toBe("أحذية رياضية | Swan");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('<meta property="og:title" content="أحذية رياضية" />');
    expect(updated).toContain('<title>أحذية رياضية | Swan</title>');
  });

  test("part 1: route fallback for product/category returns entityName without store suffix", () => {
    const metadata = buildStorefrontSeoMetadata({
      pathname: "/product/sswan",
      currentUrl: "https://swan.maxp.online/product/sswan",
      company: { name: "Swan" },
      templateContent: {
        settings: {
          seo: {
            titleTemplate: "%s | {{store}}",
          },
        },
      },
    });

    expect(metadata.entityName).toBe("sswan");
    expect(metadata.title).toBe("sswan | Swan");

    const html = `<!DOCTYPE html><html><head><title>Old</title></head><body></body></html>`;
    const updated = injectStorefrontSeoTags(html, metadata);

    expect(updated).toContain('<meta property="og:title" content="sswan" />');
    expect(updated).toContain('<title>sswan | Swan</title>');
  });

  test("Task 2 regression: og:image falls back to companySettings.storeLogo, designTokens logo, or first product before platform cover", () => {
    // 1. Fallback to companySettings.storeLogo when company.logo is null
    const metaWithSettingsLogo = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: {
        name: "Swan",
        logo: null,
        settings: JSON.stringify({ storeLogo: "/uploads/stores/swan-custom-logo.png" }),
      },
    });
    expect(metaWithSettingsLogo.image).toBe("https://swan.maxp.online/uploads/stores/swan-custom-logo.png");

    // 2. Fallback to designTokens.header.logo when company settings logo is absent
    const metaWithTokensLogo = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: { name: "Swan", logo: null },
      storefrontSettings: {
        designTokens: {
          header: { logo: "https://swan.maxp.online/uploads/stores/header-logo.png" },
        },
      },
    });
    expect(metaWithTokensLogo.image).toBe("https://swan.maxp.online/uploads/stores/header-logo.png");

    // 3. Fallback to firstProductImage when no logo exists
    const metaWithProductFallback = buildStorefrontSeoMetadata({
      pathname: "/",
      currentUrl: "https://swan.maxp.online/",
      company: { name: "Swan", logo: null },
      products: [
        { id: "prod-1", name: "كوتشي لمسه", mainImage: "/uploads/products/kotchii-lamsa-10.png" },
      ],
    });
    expect(metaWithProductFallback.image).toBe("https://swan.maxp.online/uploads/products/kotchii-lamsa-10.png");
  });
});

describe("storefrontSeoService — nested store page routes (SHOP-PAGE-SSR-1)", () => {
  const company = {
    name: "Swan",
    settings: JSON.stringify({ description: "احذية فاخرة" }),
  };
  // Mirrors the controller select: title/metaTitle/metaDescription only (no slug).
  const storePage = {
    title: "سياسة الشحن والتوصيل",
    metaTitle: null,
    metaDescription: null,
  };

  test("resolves the store page slug from /shop/page/:slug and /pages/:slug", () => {
    const shopRoute = resolveRouteContext("/shop/page/shipping-policy");
    expect(shopRoute.pageSegment).toBe("shop");
    expect(shopRoute.storePageSlug).toBe("shipping-policy");
    expect(shopRoute.isNestedStorePageRoute).toBe(true);

    const pagesRoute = resolveRouteContext("/pages/shipping-policy");
    expect(pagesRoute.pageSegment).toBe("pages");
    expect(pagesRoute.storePageSlug).toBe("shipping-policy");
    expect(pagesRoute.isNestedStorePageRoute).toBe(true);

    // Deep links keep resolving to the first slug segment.
    expect(resolveRouteContext("/shop/page/return-policy/faq").storePageSlug).toBe("return-policy");
    // Query strings (e.g. ?preview=1) do not change the slug.
    expect(resolveRouteContext("/shop/page/shipping-policy?preview=1").storePageSlug).toBe(
      "shipping-policy",
    );
    expect(resolveRouteContext("/pages/about-us").storePageSlug).toBe("about-us");
  });

  test("leaves /shop, short slugs and catalog routes untouched", () => {
    expect(resolveRouteContext("/shop").storePageSlug).toBeNull();
    expect(resolveRouteContext("/shop").isNestedStorePageRoute).toBe(false);
    expect(resolveRouteContext("/shop/page").storePageSlug).toBeNull();
    expect(resolveRouteContext("/shop/page").isNestedStorePageRoute).toBe(false);
    expect(resolveRouteContext("/shipping-policy").storePageSlug).toBe("shipping-policy");
    expect(resolveRouteContext("/shipping-policy").isNestedStorePageRoute).toBe(false);
    expect(resolveRouteContext("/product/swan-sky").storePageSlug).toBeNull();
    expect(resolveRouteContext("/collections/shoes").storePageSlug).toBeNull();
    expect(resolveRouteContext("/articles/news").storePageSlug).toBeNull();
    expect(resolveRouteContext("/lp/offer").storePageSlug).toBeNull();
    expect(resolveRouteContext("/").storePageSlug).toBeNull();
    expect(resolveRouteContext("/store").storePageSlug).toBeNull();
  });

  test("uses the store page title/description/canonical on /shop/page/:slug", () => {
    const meta = buildStorefrontSeoMetadata({
      pathname: "/shop/page/shipping-policy",
      currentUrl: "https://swan.maxp.online/shop/page/shipping-policy",
      company,
      storePage,
    });

    expect(meta.title).toBe("سياسة الشحن والتوصيل | Swan");
    expect(meta.description).toBe("سياسة الشحن والتوصيل — Swan. احذية فاخرة");
    // Canonical is the official short URL of the same page (no duplicate content).
    expect(meta.url).toBe("https://swan.maxp.online/shipping-policy");
    expect(meta.noIndex).toBe(false);
    expect(meta.robots).toBe("index, follow");
  });

  test("uses the store page title/description/canonical on /pages/:slug", () => {
    const meta = buildStorefrontSeoMetadata({
      pathname: "/pages/shipping-policy",
      currentUrl: "https://swan.maxp.online/pages/shipping-policy",
      company,
      storePage,
    });

    expect(meta.title).toBe("سياسة الشحن والتوصيل | Swan");
    expect(meta.description).toBe("سياسة الشحن والتوصيل — Swan. احذية فاخرة");
    expect(meta.url).toBe("https://swan.maxp.online/shipping-policy");
    expect(meta.robots).toBe("index, follow");
  });

  test("keeps the generic /shop metadata (control)", () => {
    const meta = buildStorefrontSeoMetadata({
      pathname: "/shop",
      currentUrl: "https://swan.maxp.online/shop",
      company,
    });

    expect(meta.title).toBe("المتجر | Swan");
    expect(meta.description).toBe("تسوق جميع منتجات Swan أونلاين. احذية فاخرة");
    expect(meta.url).toBe("https://swan.maxp.online/shop");
    expect(meta.robots).toBe("index, follow");
  });

  test("honours metaTitle/metaDescription of the store page verbatim", () => {
    const meta = buildStorefrontSeoMetadata({
      pathname: "/shop/page/about-us",
      currentUrl: "https://swan.maxp.online/shop/page/about-us",
      company,
      storePage: {
        title: "عن المتجر",
        metaTitle: "تعرّف على Swan — قصتنا وقيمنا",
        metaDescription: "قصة Swan ورسالتنا في صناعة الأحذية.",
      },
    });

    expect(meta.title).toBe("تعرّف على Swan — قصتنا وقيمنا");
    expect(meta.description).toBe("قصة Swan ورسالتنا في صناعة الأحذية.");
    expect(meta.url).toBe("https://swan.maxp.online/about-us");
  });
});

