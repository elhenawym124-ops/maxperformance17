import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useProduct } from "../../hooks/useProduct";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useCartStore } from "../../store/useCartStore";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { LUXURY_FASHION_PREVIEW_PRODUCTS } from "../../preview/luxuryFashionPreviewData";
import { LuxuryFashionCard, type LuxuryFashionCardModel } from "./LuxuryFashionCard";
import {
  LF_DEFAULT_COLORS,
  LF_DEFAULT_SIZES,
  LF_MEDIA,
} from "./luxuryFashionData";
import "./luxury-fashion.css";

const AccordionArrow = () => <span className="lq-desc-chevron" />;

const ZoomIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
const PrevIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.2" d="M15.75 10H4.25m0 0 4-4m-4 4 4 4" />
  </svg>
);
const NextIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.2" d="M4.25 10h11.5m0 0-4-4m4 4-4 4" />
  </svg>
);
const BagPlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" width="20" height="20" aria-hidden="true">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M16.608 9.421V6.906H3.392v8.016c0 .567.224 1.112.624 1.513.4.402.941.627 1.506.627H8.63M8.818 3h2.333c.618 0 1.212.247 1.649.686a2.35 2.35 0 0 1 .683 1.658v1.562H6.486V5.344c0-.622.246-1.218.683-1.658A2.33 2.33 0 0 1 8.82 3" />
    <path stroke="currentColor" strokeLinecap="round" strokeWidth="1.5" d="M14.608 12.563v5m2.5-2.5h-5" />
  </svg>
);

const DESCRIPTION =
  "Embrace effortless elegance with this signature piece, featuring a flattering neckline and a flowing silhouette that adds gentle movement. The artistic ONSON print, inspired by Isaan temple wall paintings, brings cultural storytelling and subtle sophistication to a modern, feminine look. Lightweight and expressive, it is perfect for occasions where grace and refinement are key.";

const PANELS = [
  {
    title: "Shipping & Delivery Policy",
    icon: "shipment",
    body: (
      <>
        <p>Orders are processed within <strong>1–2 business days</strong> after payment confirmation. Delivery time depends on the shipping location within Egypt.</p>
        <p><strong>Estimated delivery times:</strong></p>
        <ul>
          <li>Cairo &amp; Giza: 1–2 business days</li>
          <li>Alexandria &amp; Delta: 2–3 business days</li>
          <li>Upper Egypt &amp; remote areas: 3–5 business days</li>
        </ul>
      </>
    ),
  },
  {
    title: "Returns & Refund Policy",
    icon: "return",
    body: (
      <>
        <p>Customers may request a return within <strong>7 days</strong> of receiving the product.</p>
        <p>Item must be unused and in its original packaging. Proof of purchase is required.</p>
        <p>Refund processing may take <strong>3–7 business days</strong> after the returned item is received and inspected.</p>
      </>
    ),
  },
  {
    title: "Cash on Delivery (COD) Policy",
    icon: "card",
    body: (
      <>
        <p>We offer <strong>Cash on Delivery (COD)</strong> for customers across Egypt.</p>
        <p>Customers pay the order amount directly to the delivery representative upon receiving the package.</p>
      </>
    ),
  },
];

type LFPreviewProduct = (typeof LUXURY_FASHION_PREVIEW_PRODUCTS)[number] & {
  lfColors?: string[];
  lfSizes?: string[];
};

const LuxuryFashionProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);

  const previewThemeId = resolvePreviewThemeId(location.search);
  const isPreview = Boolean(previewThemeId) && resolvePreviewSource(location.search) === "marketplace";
  const demoProduct: LFPreviewProduct | undefined = isPreview
    ? LUXURY_FASHION_PREVIEW_PRODUCTS.find((item) => item.slug === id || item.id === id)
    : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 16 }, null, { enabled: !isPreview });

  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const priceLabel = (value: number) =>
    isPreview ? `${Math.round(value).toLocaleString("en-US")} EGP` : formatStorefrontCurrency(value, currency);

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const name = demoProduct?.name || product?.name || "";
  const price = demoProduct?.price ?? (Number(product?.price) || 0);
  const comparePrice = demoProduct ? demoProduct.comparePrice : Number(product?.comparePrice) || undefined;
  const description = demoProduct?.description || product?.description || DESCRIPTION;

  const gallery = useMemo(() => {
    if (demoProduct?.images?.length) return demoProduct.images;
    if (product?.images?.length) return product.images.filter(Boolean);
    if (product) return [getPrimaryProductImage(product) || `${LF_MEDIA}/products/1778801835444765842-fe8a51.webp`];
    return [`${LF_MEDIA}/products/1778801835444765842-fe8a51.webp`];
  }, [demoProduct?.images, product]);

  const colors = useMemo(() => {
    const fromDemo = demoProduct?.lfColors;
    if (Array.isArray(fromDemo) && fromDemo.length) return fromDemo as string[];
    const values = new Set<string>();
    (product?.variants || []).forEach((variant) => {
      const attrs = variant.attributes || {};
      Object.entries(attrs).forEach(([key, value]) => {
        if (/colou?r/i.test(key) && value) values.add(String(value));
      });
    });
    return values.size ? Array.from(values) : LF_DEFAULT_COLORS;
  }, [demoProduct, product?.variants]);

  const sizes = useMemo(() => {
    const fromDemo = demoProduct?.lfSizes;
    if (Array.isArray(fromDemo) && fromDemo.length) return fromDemo as string[];
    const values = new Set<string>();
    (product?.variants || []).forEach((variant) => {
      const attrs = variant.attributes || {};
      Object.entries(attrs).forEach(([key, value]) => {
        if (/size/i.test(key) && value) values.add(String(value));
      });
    });
    return values.size ? Array.from(values) : LF_DEFAULT_SIZES;
  }, [demoProduct, product?.variants]);

  const related = useMemo<LuxuryFashionCardModel[]>(() => {
    if (isPreview) {
      return LUXURY_FASHION_PREVIEW_PRODUCTS.filter((item) => item.id !== demoProduct?.id)
        .slice(0, 4)
        .map((item) => ({
          id: item.id,
          slug: item.slug || item.id,
          name: item.name,
          price: Number(item.price) || 0,
          comparePrice: Number(item.comparePrice) || undefined,
          image: getPrimaryProductImage(item) || "",
          hoverImage: item.images?.[1] || undefined,
        }));
    }
    return liveProducts
      .filter((item) => item.id !== product?.id)
      .slice(0, 4)
      .map((item) => ({
        id: item.id,
        slug: item.slug || item.id,
        name: item.name,
        price: Number(item.price) || 0,
        comparePrice: Number(item.comparePrice) || undefined,
        image: getPrimaryProductImage(item) || "",
        hoverImage: item.images?.[1] || undefined,
      }));
  }, [demoProduct?.id, isPreview, liveProducts, product?.id]);

  const [activeImage, setActiveImage] = useState(0);
  const [color, setColor] = useState(colors[0]);
  const [size, setSize] = useState(sizes[0]);
  const [quantity, setQuantity] = useState(1);
  const [openPanel, setOpenPanel] = useState<number | null>(0);
  const [zoomed, setZoomed] = useState(false);
  const [showFixedBar, setShowFixedBar] = useState(false);

  useEffect(() => {
    setColor(colors[0]);
  }, [colors]);

  useEffect(() => {
    setSize(sizes[0]);
  }, [sizes]);

  useEffect(() => {
    const onScroll = () => setShowFixedBar(window.scrollY > 720);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!zoomed) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomed(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [zoomed]);

  const addToCart = (buyNow: boolean) => {
    addItem(
      {
        productId: demoProduct?.id || product?.id || String(id),
        name,
        price,
        comparePrice,
        imageUrl: gallery[activeImage] || gallery[0],
        quantity,
        attributes: { Color: color, Size: size },
        productColor: color,
        productSize: size,
      },
      { openCart: true },
    );
    if (buyNow) {
      window.setTimeout(() => {
        const checkout = document.querySelector<HTMLAnchorElement>("a[href*='/checkout']");
        if (checkout) checkout.click();
      }, 900);
    }
  };

  if (isLoading && !demoProduct) {
    return (
      <div className="lf-theme lf-pdp-loading">
        <div className="lf-loading-inner">Loading product…</div>
      </div>
    );
  }

  if (!name) {
    return (
      <div className="lf-theme lf-pdp-loading">
        <div className="lf-loading-inner">Product not found.</div>
      </div>
    );
  }

  return (
    <div className="lf-theme lf-pdp">
      <div className="container_class lf-pdp-main">
        <div className="product_container">
          <nav className="ab-breadcrumbs" aria-label="Breadcrumb">
            <ol className="ab-breadcrumbs-list">
              <li className="ab-breadcrumbs-item">
                <Link to={href("/")}>Home</Link>
                <span className="ab-breadcrumbs-sep">/</span>
              </li>
              <li className="ab-breadcrumbs-item">
                <Link to={href("/shop")}>Shop</Link>
                <span className="ab-breadcrumbs-sep">/</span>
              </li>
              <li className="ab-breadcrumbs-item ab-breadcrumbs-current" aria-current="page">
                {name}
              </li>
            </ol>
          </nav>

          <div className="p_content_container relative">
            <div className="p_gallery_container">
              <div className="ab-gallery">
                <div className="ab-gallery-desktop-layout">
                  <div className="ab-gallery-thumbs">
                    {gallery.map((image, index) => (
                      <button
                        key={`${image}-${index}`}
                        className={`ab-gallery-thumb${activeImage === index ? " ab-active" : ""}`}
                        type="button"
                        onClick={() => setActiveImage(index)}
                        aria-label={`View image ${index + 1}`}
                      >
                        <img src={image} alt={name} loading="lazy" />
                      </button>
                    ))}
                  </div>

                  <div className="ab-gallery-slider">
                    <div
                      className="ab-gallery-track"
                      style={{ transform: `translateX(-${activeImage * 100}%)`, transitionDuration: "350ms" }}
                    >
                      {gallery.map((image, index) => (
                        <div
                          key={`slide-${image}-${index}`}
                          className={`ab-gallery-slide${activeImage === index ? " ab-active" : ""}`}
                          data-slide-index={index}
                        >
                          <img
                            src={image}
                            alt={name}
                            className="ab-gallery-main-media"
                            loading={index === 0 ? "eager" : "lazy"}
                          />
                        </div>
                      ))}
                    </div>
                    <button className="ab-gallery-zoom" type="button" aria-label="Zoom image" onClick={() => setZoomed(true)}>
                      <ZoomIcon />
                    </button>
                    <button
                      className="ab-dg-arrow ab-dg-prev"
                      type="button"
                      aria-label="Previous image"
                      onClick={() => setActiveImage((current) => (current - 1 + gallery.length) % gallery.length)}
                    >
                      <PrevIcon />
                    </button>
                    <button
                      className="ab-dg-arrow ab-dg-next"
                      type="button"
                      aria-label="Next image"
                      onClick={() => setActiveImage((current) => (current + 1) % gallery.length)}
                    >
                      <NextIcon />
                    </button>
                    <div className="ab-dg-counter">{activeImage + 1} / {gallery.length}</div>
                  </div>
                </div>
                <div className="ab-gallery-dots">
                  {gallery.map((image, index) => (
                    <button
                      key={`dot-${image}-${index}`}
                      className={`ab-gallery-dot${activeImage === index ? " ab-active" : ""}`}
                      type="button"
                      aria-label={`View image ${index + 1}`}
                      onClick={() => setActiveImage(index)}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="p_details_container">
              <div>
                <div className="ab-pd">
                  <h1 className="ab-pd-name">{name}</h1>
                  <div className="ab-pd-price-row">
                    <span className="ab-pd-price ab-pd-price-sale">{priceLabel(price)}</span>
                    {comparePrice && comparePrice > price ? (
                      <span className="ab-pd-price-old">{priceLabel(comparePrice)}</span>
                    ) : null}
                  </div>
                  <div className="ab-pd-divider" />
                  <p className="ab-pd-description">{description}</p>
                </div>

                <div className="lf-pdp-variants">
                  <div className="lf-pdp-variant-row">
                    <h2 className="variation_name text-base text-gray-900">Color: {color}</h2>
                    <div className="lf-pdp-option-list">
                      {colors.map((option) => (
                        <button
                          key={option}
                          type="button"
                          className={`lf-pdp-option${color === option ? " is-selected" : ""}`}
                          onClick={() => setColor(option)}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="lf-pdp-variant-row">
                    <h2 className="variation_name text-base text-gray-900">Size: {size}</h2>
                    <div className="lf-pdp-option-list">
                      {sizes.map((option) => (
                        <button
                          key={option}
                          type="button"
                          className={`lf-pdp-option${size === option ? " is-selected" : ""}`}
                          onClick={() => setSize(option)}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lf-pdp-actions">
                  <button type="button" className="lf-pdp-buy" onClick={() => addToCart(true)}>Buy now</button>
                  <div className="lf-pdp-add-row">
                    <button type="button" className="lf-pdp-add" onClick={() => addToCart(false)}>Add to cart</button>
                    <div className="lf-pdp-qty">
                      <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((value) => Math.max(1, value - 1))}>−</button>
                      <span>{quantity}</span>
                      <button type="button" aria-label="Increase quantity" onClick={() => setQuantity((value) => Math.min(99, value + 1))}>+</button>
                    </div>
                  </div>
                </div>

                <div className="lf-ship-card-static">
                  <span className="mb-4 block font-bold text-center text-[#202223]">
                    You&apos;re only 4999.00 <span className="font-[inherit]">EGP</span> away from free shipping! 🚚
                  </span>
                  <div className="w-full bg-[#c5d2de] rounded-full h-2">
                    <div className="bg-[#202223] h-2 rounded-full" style={{ width: "0%" }} />
                  </div>
                </div>

                <div className="lq-desc-accordion">
                  <div className="lq-desc-item">
                    <button className="lq-desc-toggle" type="button" aria-expanded={openPanel === 0} onClick={() => setOpenPanel(openPanel === 0 ? null : 0)}>
                      <span>Description</span>
                      <AccordionArrow />
                    </button>
                    <div className="lq-desc-panel" style={{ display: openPanel === 0 ? "block" : "none" }}>
                      <div className="lq-desc-content product_description">
                        <div className="ql-editor">{description}</div>
                      </div>
                    </div>
                  </div>
                  {PANELS.map((panel, index) => (
                    <div className="lq-desc-item" key={panel.title}>
                      <button className="lq-desc-toggle" type="button" aria-expanded={openPanel === index + 1} onClick={() => setOpenPanel(openPanel === index + 1 ? null : index + 1)}>
                        <span className="lq-desc-toggle-label">
                          <img src={`${LF_MEDIA}/products/lf-icon-${panel.icon}.svg`} alt="" className="lq-desc-icon" />
                          <span>{panel.title}</span>
                        </span>
                        <AccordionArrow />
                      </button>
                      <div className="lq-desc-panel" style={{ display: openPanel === index + 1 ? "block" : "none" }}>
                        <div className="lq-desc-content">{panel.body}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ab-reviews">
          <div className="ab-reviews-header">
            <h2 className="ab-reviews-title">Real customer reviews</h2>
            <div className="ab-reviews-summary">★★★★★ 0.0 (0 Reviews)</div>
            <button className="ab-reviews-write-btn" type="button">Share Your Review</button>
          </div>
          <div className="ab-reviews-list" />
          <p className="ab-reviews-empty">No Reviews</p>
        </div>

        <div className="lf-related-wrap">
          <section className="ab-plist ab-plist--related">
            <div className="ab-plist-header">
              <h2 className="ab-plist-title">You may also like</h2>
            </div>
            <div className="ab-plist-track">
              {related.map((card) => (
                <LuxuryFashionCard key={`rel-${card.id}`} card={card} variant="list" isPreview={isPreview} />
              ))}
            </div>
          </section>
        </div>
      </div>\n\n      <div className={`ab-fixed-buy${showFixedBar ? " ab-fixed-buy--visible" : ""}`}>
        <div className="ab-fixed-buy-preview">
          <img className="ab-fixed-buy-thumb" src={gallery[activeImage] || gallery[0]} alt={name} />
          <div className="ab-fixed-buy-info">
            <span className="ab-fixed-buy-name">{name}</span>
            <div className="ab-fixed-buy-price-row">
              {comparePrice && comparePrice > price ? <span className="ab-fixed-buy-price-old">{priceLabel(comparePrice)}</span> : null}
              <span className="ab-fixed-buy-price ab-fixed-buy-price-sale">{priceLabel(price)}</span>
            </div>
          </div>
        </div>
        <button className="ab-fixed-buy-btn" type="button" onClick={() => addToCart(false)}>
          <BagPlusIcon />
          <span className="btn-text">Buy now</span>
        </button>
      </div>

      <div className={`ab-dg-modal${zoomed ? " ab-open" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) setZoomed(false); }}>
        <button className="ab-dg-modal-close" type="button" aria-label="Close zoom" onClick={() => setZoomed(false)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="ab-dg-modal-body">
          {gallery.map((image) => (
            <img key={`zoom-${image}`} className="ab-dg-modal-img" src={image} alt={name} loading="lazy" />
          ))}
        </div>
      </div>
    </div>
  );
};

export default LuxuryFashionProduct;
