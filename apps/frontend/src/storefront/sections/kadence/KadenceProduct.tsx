import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useProduct } from "../../hooks/useProduct";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { formatStorefrontCurrency } from "../../utils/currency";
import { getPrimaryProductImage } from "../../utils/productImages";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import { KADENCE_PREVIEW_PRODUCTS } from "../../preview/kadencePreviewData";
import type { Product } from "../../hooks/useProducts";
import { KadenceCard } from "./KadenceCard";
import "./kadence.css";

const ZoomIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7.4" />
    <path d="m16.6 16.6 4.1 4.1" />
  </svg>
);
const PrevIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M15.75 10H4.25m0 0 4-4m-4 4 4 4" />
  </svg>
);
const NextIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M4.25 10h11.5m0 0-4-4m4 4-4 4" />
  </svg>
);

type PreviewProduct = Product & { nameAr?: string; descriptionAr?: string };

const localized = (product: PreviewProduct | undefined, locale: "ar" | "en", key: "name" | "description") => {
  if (!product) return "";
  if (locale === "ar") {
    const value = key === "name" ? product.nameAr : product.descriptionAr;
    if (value) return value;
  }
  return key === "name" ? product.name : product.description || "";
};

export const KadenceProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { locale } = useStorefrontLocale("ar");
  const isAr = locale !== "en";
  const addItem = useCartStore((state) => state.addItem);

  const isPreview =
    Boolean(resolvePreviewThemeId(location.search)) &&
    resolvePreviewSource(location.search) === "marketplace";
  const demoProduct = isPreview
    ? (KADENCE_PREVIEW_PRODUCTS.find((item) => item.slug === id || item.id === id) as PreviewProduct | undefined)
    : undefined;
  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) && !demoProduct });
  const { products: liveProducts } = useProducts({ limit: 12 }, null, { enabled: !isPreview });

  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const current = (demoProduct || product) as PreviewProduct | undefined;
  const name = localized(current, locale, "name");
  const description = localized(current, locale, "description");
  const price = Number(current?.price) || 0;
  const comparePrice = Number(current?.comparePrice) || 0;

  const gallery = useMemo(() => {
    const images = current?.images?.filter(Boolean) || [];
    if (images.length) return images;
    return ["/assets/themes/tpl-018-shoes-kadence-clean/media/product-wallet-camel.webp"];
  }, [current?.images]);

  const related = useMemo(() => {
    const pool: Product[] = isPreview ? KADENCE_PREVIEW_PRODUCTS : liveProducts || [];
    return pool.filter((item) => item.id !== current?.id).slice(0, 4);
  }, [current?.id, isPreview, liveProducts]);

  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [openTab, setOpenTab] = useState<"description" | "reviews">("description");
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setActiveImage(0);
    setQuantity(1);
    setOpenTab("description");
  }, [id]);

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

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const addToCart = () => {
    if (!current) return;
    addItem(
      {
        productId: current.id,
        name,
        price,
        comparePrice: comparePrice > price ? comparePrice : undefined,
        imageUrl: gallery[activeImage] || gallery[0],
        quantity,
      },
      { openCart: true },
    );
  };

  if (isLoading && !demoProduct) {
    return (
      <div className="kd-theme kd-pdp">
        <div className="kd-container kd-pdp__state">{isAr ? "جاري تحميل المنتج…" : "Loading product…"}</div>
      </div>
    );
  }

  if (!current || !name) {
    return (
      <div className="kd-theme kd-pdp">
        <div className="kd-container kd-pdp__state">{isAr ? "المنتج غير موجود." : "Product not found."}</div>
      </div>
    );
  }

  const rawCategoryName =
    typeof current.category === "object" && current.category?.name
      ? current.category.name
      : String(current.categoryId || "");
  const categoryName = isAr
    ? rawCategoryName === "Wallets"
      ? "محافظ"
      : rawCategoryName === "Bags"
        ? "حقائب"
        : rawCategoryName
    : rawCategoryName;

  return (
    <div className="kd-theme kd-pdp" dir={isAr ? "rtl" : "ltr"}>
      <div className="kd-container kd-pdp__inner">
        <nav className="kd-breadcrumbs" aria-label={isAr ? "مسار التنقل" : "Breadcrumb"}>
          <Link to={href("/")}>{isAr ? "الرئيسية" : "Home"}</Link>
          <span>/</span>
          <Link to={href("/shop")}>{isAr ? "المتجر" : "Shop"}</Link>
          <span>/</span>
          <span className="kd-breadcrumbs__current">{name}</span>
        </nav>

        <div className="kd-pdp__grid">
          <div className="kd-pdp__gallery">
            <div className="kd-pdp__main">
              <img src={gallery[activeImage]} alt={name} />
              <button type="button" className="kd-pdp__zoom" aria-label={isAr ? "تكبير الصورة" : "Zoom image"} onClick={() => setZoomed(true)}>
                <ZoomIcon />
              </button>
              {gallery.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="kd-pdp__arrow kd-pdp__arrow--prev"
                    aria-label={isAr ? "السابق" : "Previous image"}
                    onClick={() => setActiveImage((index) => (index - 1 + gallery.length) % gallery.length)}
                  >
                    <PrevIcon />
                  </button>
                  <button
                    type="button"
                    className="kd-pdp__arrow kd-pdp__arrow--next"
                    aria-label={isAr ? "التالي" : "Next image"}
                    onClick={() => setActiveImage((index) => (index + 1) % gallery.length)}
                  >
                    <NextIcon />
                  </button>
                </>
              ) : null}
            </div>
            {gallery.length > 1 ? (
              <div className="kd-pdp__thumbs">
                {gallery.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    className={activeImage === index ? "is-active" : ""}
                    aria-label={`${isAr ? "صورة" : "Image"} ${index + 1}`}
                    onClick={() => setActiveImage(index)}
                  >
                    <img src={image} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="kd-pdp__info">
            <h1>{name}</h1>
            <div className="kd-pdp__price">
              <span>{formatStorefrontCurrency(price, currency)}</span>
              {comparePrice > price ? <del>{formatStorefrontCurrency(comparePrice, currency)}</del> : null}
            </div>
            <p className="kd-pdp__description">{description}</p>

            <form
              className="kd-pdp__form"
              onSubmit={(event) => {
                event.preventDefault();
                addToCart();
              }}
            >
              <div className="kd-pdp__qty">
                <button type="button" aria-label={isAr ? "تقليل" : "Decrease quantity"} onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
                  −
                </button>
                <span>{quantity}</span>
                <button type="button" aria-label={isAr ? "زيادة" : "Increase quantity"} onClick={() => setQuantity((value) => Math.min(99, value + 1))}>
                  +
                </button>
              </div>
              <button type="submit" className="kd-btn kd-btn--gold">
                {isAr ? "أضف للسلة" : "Add to cart"}
              </button>
            </form>

            {categoryName ? (
              <p className="kd-pdp__meta">
                {isAr ? "الفئة:" : "Category:"} <span>{categoryName}</span>
              </p>
            ) : null}
          </div>
        </div>

        <div className="kd-pdp__tabs">
          <div className="kd-pdp__tab-buttons" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={openTab === "description"}
              className={openTab === "description" ? "is-active" : ""}
              onClick={() => setOpenTab("description")}
            >
              {isAr ? "الوصف" : "Description"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={openTab === "reviews"}
              className={openTab === "reviews" ? "is-active" : ""}
              onClick={() => setOpenTab("reviews")}
            >
              {isAr ? "التقييمات (0)" : "Reviews (0)"}
            </button>
          </div>
          <div className="kd-pdp__tab-panel" role="tabpanel">
            {openTab === "description" ? (
              <>
                <h2>{isAr ? "الوصف" : "Description"}</h2>
                <p>{description}</p>
                <p>
                  {isAr
                    ? "كل قطعة تُقطع وتُخاط وتُصقل في ورشتنا. الجلد طبيعي 100%، وبياخد لون وحكاية مع الاستخدام. العناية: قطعة قماش جافة ومرطب جلد كل عدة شهور."
                    : "Every piece is cut, stitched and burnished in our workshop. 100% natural leather that takes on colour and a story with wear. Care: a dry cloth and leather conditioner every few months."}
                </p>
              </>
            ) : (
              <div className="kd-pdp__reviews-empty">
                <h2>{isAr ? "التقييمات" : "Reviews"}</h2>
                <p>{isAr ? "لسه مفيش تقييمات على المنتج ده. كن أول من يشارك رأيه." : "No reviews yet. Be the first to share your thoughts."}</p>
              </div>
            )}
          </div>
        </div>

        {related.length ? (
          <section className="kd-pdp__related">
            <h2>{isAr ? "منتجات مشابهة" : "Related Products"}</h2>
            <div className="kd-products-grid kd-products-grid--4">
              {related.map((item) => (
                <KadenceCard key={item.id} product={item} currency={currency} locale={locale} />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {zoomed ? (
        <div className="kd-pdp__lightbox" role="dialog" aria-modal="true" onClick={() => setZoomed(false)}>
          <button type="button" aria-label={isAr ? "إغلاق" : "Close"} onClick={() => setZoomed(false)}>
            ×
          </button>
          <img src={gallery[activeImage]} alt={name} />
        </div>
      ) : null}
    </div>
  );
};

export default KadenceProduct;
