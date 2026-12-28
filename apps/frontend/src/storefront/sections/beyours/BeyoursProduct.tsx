import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useProduct } from "../../hooks/useProduct";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useCartStore } from "../../store/useCartStore";
import type { Product } from "../../hooks/useProducts";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import {
  BY_PDP_TABS,
  BY_PRODUCTS,
  byPick,
  type ByProduct,
} from "./beyoursData";
import { BEYOURS_PREVIEW_PRODUCTS } from "./beyoursPreviewData";
import { BeyoursCard } from "./BeyoursCard";
import {
  BeyoursBeforeAfter,
  BeyoursFaq,
  BeyoursFormula,
  BeyoursGallery,
  BeyoursTimeline,
  BeyoursUgc,
} from "./BeyoursProductStory";
import { BeyoursBuildSet, BeyoursPromises } from "./BeyoursHomeSections";
import { BeyoursTestimonials } from "./BeyoursHomeSocial";
import { ByIcon, ByPrice, ByStars, byScrollTo, useByHref, useByLocale } from "./beyoursShared";
import { useBeyoursCatalog } from "./useBeyoursCatalog";
import "./beyours.css";

export const BeyoursProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const href = useByHref();
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const { settings } = useStorefrontSettings();
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const addItem = useCartStore((state) => state.addItem);
  const { withData } = useBeyoursCatalog(24);

  const isPreview =
    Boolean(resolvePreviewThemeId(window.location.search)) &&
    resolvePreviewSource(window.location.search) === "marketplace";
  const demo = isPreview
    ? (BEYOURS_PREVIEW_PRODUCTS.find((item) => item.slug === id || item.id === id) as Product | undefined)
    : undefined;
  const { product } = useProduct(id, { enabled: Boolean(id) && !demo });
  const current = (demo || product || BEYOURS_PREVIEW_PRODUCTS[2] || BEYOURS_PREVIEW_PRODUCTS[0]!) as Product;
  const slug = current.slug || current.id;
  const data: ByProduct =
    BY_PRODUCTS.find((item) => item.slug === slug) || BY_PRODUCTS[2]!;
  const name = isAr ? data.nameAr : data.name;
  const price = Number(current.price) || data.price;
  const comparePrice = Number(current.comparePrice) || data.comparePrice || 0;

  const gallery = useMemo(() => {
    const images = current.images?.filter(Boolean) || [];
    return images.length ? images : data.images;
  }, [current.images, data.images]);

  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState("product");
  const [shippingOpen, setShippingOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [stickyVisible, setStickyVisible] = useState(false);

  useEffect(() => {
    setActiveImage(0);
    setQuantity(1);
    window.scrollTo({ top: 0 });
  }, [id]);

  useEffect(() => {
    const onScroll = () => setStickyVisible(window.scrollY > 720);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const ids = BY_PDP_TABS.map((tab) => tab.id);
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveTab(entry.target.id);
        });
      },
      { rootMargin: "-140px 0px -65% 0px", threshold: 0 },
    );
    ids.forEach((sectionId) => {
      const node = document.getElementById(sectionId);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, []);

  const add = (openCart = true) => {
    addItem(
      {
        productId: current.id || slug,
        name,
        price,
        comparePrice: comparePrice > price ? comparePrice : undefined,
        imageUrl: gallery[activeImage] || gallery[0],
        quantity,
      },
      { openCart },
    );
  };

  const addAndCheckout = () => {
    add(false);
    window.setTimeout(() => navigate(href("/checkout")), 120);
  };

  const related = withData.filter(({ product: item }) => (item.slug || item.id) !== slug).slice(0, 4);
  const tabs = BY_PDP_TABS.map((tab, index) =>
    index === 0 ? { ...tab, label: { ar: data.nameAr, en: data.name } } : tab,
  );

  return (
    <div className="by-theme by-pdp" dir={isAr ? "rtl" : "ltr"}>
      <section className="by-pdp__main" id="product">
        <div className="by-pdp__breadcrumb">
          <a href={href("/")}>{isAr ? "الرئيسية" : "HOME"}</a>
          <span>/</span>
          <span>{isAr ? data.vendorAr : data.vendor}</span>
        </div>

        <div className="by-pdp__grid">
          <div className="by-pdp__gallery">
            <div className="by-pdp__mainimg">
              <img src={gallery[activeImage] || gallery[0] || ""} alt={name} />
              {data.badge ? (
                <span className={`by-badge by-badge--${data.badgeStyle || "outline"}`}>
                  {isAr ? data.badgeAr : data.badge}
                </span>
              ) : null}
              <button
                type="button"
                className="by-pdp__arrow by-pdp__arrow--prev"
                onClick={() => setActiveImage((value) => (value - 1 + gallery.length) % gallery.length)}
                aria-label={isAr ? "السابق" : "Previous"}
              >
                <ByIcon name="arrowLeft" size={18} />
              </button>
              <button
                type="button"
                className="by-pdp__arrow by-pdp__arrow--next"
                onClick={() => setActiveImage((value) => (value + 1) % gallery.length)}
                aria-label={isAr ? "التالي" : "Next"}
              >
                <ByIcon name="arrow" size={18} />
              </button>
            </div>
            <div className="by-pdp__thumbs">
              {gallery.map((image, index) => (
                <button
                  type="button"
                  key={image + index}
                  className={index === activeImage ? "is-active" : ""}
                  onClick={() => setActiveImage(index)}
                  aria-label={`${isAr ? "صورة" : "Image"} ${index + 1}`}
                >
                  <img src={image} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </div>

          <div className="by-pdp__info">
            <span className="by-eyebrow">{isAr ? data.vendorAr : data.vendor}</span>
            <h1 className="by-display">{name}</h1>
            {isPreview ? <ByStars rating={data.rating} count={data.reviewCount} locale={locale} /> : null}
            <ByPrice amount={price} compare={comparePrice} currency={currency} locale={locale} className="by-pdp__price" />

            <div className="by-pdp__specs">
              {data.specs.map((row) => (
                <div className="by-spec" key={row.label}>
                  <span className="by-spec__label">{isAr ? row.labelAr : row.label}</span>
                  <span className="by-spec__dots" aria-hidden="true" />
                  <span className="by-spec__value">
                    <ByIcon name={row.label === "TEXTURE" ? "star" : row.label === "BEST FOR" ? "leaf" : "shield"} size={13} />
                    {isAr ? row.valueAr : row.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="by-pdp__actions">
              <button type="button" className="by-btn by-btn--outline by-btn--wide" onClick={() => add()}>
                {isAr ? "أضيفي للسلة" : "ADD TO CART"}
              </button>
              <button type="button" className="by-btn by-btn--dark by-btn--wide" onClick={addAndCheckout}>
                {isAr ? "اشتري الآن" : "BUY IT NOW"}
              </button>
            </div>

            <div className="by-pdp__pickup">
              <span><ByIcon name="check" size={16} /> {isAr ? "متاح للاستلام من مخزن القاهرة" : "Pickup available at Cairo Warehouse"}</span>
              <small>{isAr ? "جاهز عادةً خلال 24 ساعة" : "Usually ready in 24 hours"}</small>
              <button type="button">{isAr ? "عرض معلومات المتجر" : "View store information"}</button>
            </div>

            <div className="by-urgency">
              <span>{isAr ? "أسرعي، بقي 14 قطعة فقط في المخزون!" : "HURRY, ONLY 14 ITEMS LEFT IN STOCK!"}</span>
              <i />
            </div>

            <p className="by-pdp__demo">
              {isAr
                ? "هذا متجر تجريبي. يمكنك شراء منتجات كهذه من العلامة الأصلية."
                : "This is a demonstration store. You can purchase products like this from the original brand."}
            </p>
            <p className="by-pdp__desc">{isAr ? data.descriptionAr : data.description}</p>
            <p className="by-pdp__size">{isAr ? "الحجم: 30 مل" : "Size: 30 ml"}</p>

            <div className="by-pdp__accordions">
              <button type="button" className="by-accordion__head" onClick={() => setShippingOpen((value) => !value)}>
                <span><ByIcon name="truck" size={17} /> {isAr ? "معلومات الشحن" : "SHIPPING INFORMATION"}</span>
                <ByIcon name="chevronDown" size={16} className={shippingOpen ? "is-open" : ""} />
              </button>
              {shippingOpen ? (
                <div className="by-accordion__body">
                  {isAr
                    ? "توصيل خلال 2-4 أيام عمل داخل القاهرة والجيزة، و3-6 أيام لبقية المحافظات. الدفع عند الاستلام متاح."
                    : "Delivery in 2–4 business days in Cairo and Giza, and 3–6 days elsewhere. Cash on delivery available."}
                </div>
              ) : null}
              <button type="button" className="by-accordion__head" onClick={() => setDetailsOpen((value) => !value)}>
                <span><ByIcon name="arrow" size={17} /> {isAr ? "عرض التفاصيل الكاملة" : "VIEW FULL DETAILS"}</span>
                <ByIcon name="chevronDown" size={16} className={detailsOpen ? "is-open" : ""} />
              </button>
              {detailsOpen ? (
                <div className="by-accordion__body">
                  {isAr
                    ? "المكوّنات الكاملة: ماء، جليسرين، سنتيلا آسيوية، بابونج، هيالورونيك، نياسيناميد، سكوالان. خالٍ من البارابين والعطور."
                    : "Full ingredients: Aqua, Glycerin, Centella Asiatica, Chamomile, Hyaluronic Acid, Niacinamide, Squalane. Free from parabens and fragrance."}
                </div>
              ) : null}
            </div>

            <div className="by-payment-row">
              {["VISA", "MC", "AMEX", "PAYPAL", "APPLE PAY", "SHOP PAY"].map((item) => <span key={item}>{item}</span>)}
            </div>
          </div>
        </div>
      </section>

      <nav className="by-pdp__tabs" aria-label={isAr ? "أقسام المنتج" : "Product sections"}>
        <div className="by-pdp__tabsrail">
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              className={activeTab === tab.id ? "is-active" : ""}
              onClick={() => {
                setActiveTab(tab.id);
                byScrollTo(tab.id);
              }}
            >
              {byPick(tab.label, locale)}
            </button>
          ))}
        </div>
      </nav>

      <BeyoursFormula locale={locale} />
      <BeyoursBeforeAfter locale={locale} />
      <BeyoursTimeline locale={locale} />
      <BeyoursUgc locale={locale} currency={currency} />
      <div id="reviews">
        <BeyoursTestimonials locale={locale} />
      </div>
      <div id="set">
        <BeyoursBuildSet locale={locale} currency={currency} />
      </div>
      <div id="promise">
        <BeyoursPromises locale={locale} />
      </div>
      <BeyoursFaq locale={locale} />
      <BeyoursGallery locale={locale} href={href("/shop")} />

      <section className="by-section by-related">
        <div className="by-shell">
          <div className="by-section__head by-section__head--title">
            <h2 className="by-display">{isAr ? "أكملي روتينك" : "COMPLETE YOUR ROUTINE"}</h2>
            <a className="by-textlink" href={href("/shop")}>{isAr ? "تسوّقي الكل" : "Shop all"} <ByIcon name="arrow" size={15} /></a>
          </div>
          <div className="by-grid by-grid--4">
            {related.map(({ product: item, data: itemData }, index) => (
              <BeyoursCard key={item.id} product={item} data={itemData} currency={currency} locale={locale} index={index} />
            ))}
          </div>
        </div>
      </section>

      {stickyVisible ? (
        <div className="by-stickybuy">
          <img src={gallery[0] || ""} alt="" />
          <div>
            <strong>{name}</strong>
            <ByPrice amount={price} currency={currency} locale={locale} />
          </div>
          <button type="button" className="by-btn by-btn--dark" onClick={() => add()}>
            {isAr ? "أضيفي للسلة" : "ADD TO CART"}
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default BeyoursProduct;
