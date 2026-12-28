import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { useProduct } from "../../hooks/useProduct";
import { CHANTILLY_PREVIEW_PRODUCTS } from "../../preview/chantillyPreviewData";
import { resolvePreviewSource, resolvePreviewThemeId } from "../../preview/previewContext";
import {
  chLocalizedProductDescription,
  chLocalizedProductName,
  chProductColors,
  chProductRating,
  chProductReviews,
  chProductSizes,
  useChantillyCatalog,
} from "./chantillyHelpers";
import { ChantillyCard } from "./ChantillyCard";
import { CH_IMAGE_TEXT_ONE, CH_IMAGE_TEXT_TWO, CH_PRODUCT_COPY, CH_THEME_ID, chPick } from "./chantillyData";
import "./chantilly.css";

const Stars: React.FC<{ rating: number }> = ({ rating }) => {
  const width = Math.max(0, Math.min(100, (rating / 5) * 100));
  return (
    <span className="ch-stars" aria-label={`${rating} out of 5 stars`}>
      <span className="ch-stars__base">★★★★★</span>
      <span className="ch-stars__fill" style={{ width: `${width}%` }}>★★★★★</span>
    </span>
  );
};

const TrustIcon: React.FC<{ name: string }> = ({ name }) => {
  if (name === "ship") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
        <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
        <circle cx="7" cy="18" r="1.6" /><circle cx="17.5" cy="18" r="1.6" />
      </svg>
    );
  }
  if (name === "beach") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
        <path d="M12 4v16M5 9c3-4 11-4 14 0M7 14h10" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
      <path d="M12 21c-4-4-7-7.2-7-11a7 7 0 0 1 14 0c0 3.8-3 7-7 11Z" />
      <path d="M9 10c2 2 4 2 6 0" />
    </svg>
  );
};

const ChantillyProduct: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { products, locale, price, href } = useChantillyCatalog();
  const previewThemeId = resolvePreviewThemeId(location.search);
  const preview = previewThemeId === CH_THEME_ID && resolvePreviewSource(location.search) === "marketplace";
  const demo = preview
    ? CHANTILLY_PREVIEW_PRODUCTS.find((item) => item.slug === id || item.id === id)
    : undefined;
  const { product: liveProduct } = useProduct(id, { enabled: Boolean(id) && !demo });
  const product = demo || liveProduct || products.find((item) => item.slug === id || item.id === id);

  const [activeImage, setActiveImage] = useState(0);
  const [colorIndex, setColorIndex] = useState(0);
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const addItem = useCartStore((state) => state.addItem);

  const colors = product ? chProductColors(product) : [];
  const sizes = product ? chProductSizes(product) : [];
  const rating = product ? chProductRating(product) : 0;
  const reviewCount = product ? chProductReviews(product) : 0;
  const gallery = product?.images?.length ? product.images : [];
  const compare = Number(product?.comparePrice) > Number(product?.price) ? Number(product?.comparePrice) : undefined;
  const soldOut = Boolean((product as any)?.chSoldOut);
  const preOrder = Boolean((product as any)?.chPreOrder);

  useEffect(() => {
    setActiveImage(0);
    setColorIndex(0);
    setSize(sizes[0] || "");
    setQuantity(1);
    setAdded(false);
  }, [id, sizes.join("|")]);

  const related = useMemo(
    () => products.filter((item) => item.id !== product?.id).slice(0, 4),
    [product?.id, products],
  );

  if (!product) {
    return (
      <div className="ch-theme ch-product ch-container">
        <p className="ch-empty">{locale === "ar" ? "المنتج غير موجود." : "Product not found."}</p>
        <Link to={href("/shop")} className="ch-btn ch-btn--dark">{locale === "ar" ? "رجوع للمتجر" : "Back to shop"}</Link>
      </div>
    );
  }

  const selectedColor = colors[colorIndex]?.name || "";
  const addToCart = (open: boolean) => {
    if (!size && sizes.length) {
      return;
    }
    addItem(
      {
        productId: String(product.id),
        name: chLocalizedProductName(product, locale),
        price: Number(product.price) || 0,
        comparePrice: compare,
        imageUrl: gallery[activeImage] || gallery[0],
        quantity,
        attributes: {
          [locale === "ar" ? "اللون" : "Color"]: selectedColor,
          [locale === "ar" ? "المقاس" : "Size"]: size,
        },
      },
      { openCart: open },
    );
    setAdded(true);
    if (!open) navigate(href("/checkout"));
  };

  return (
    <div className="ch-theme ch-product" dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="ch-product__top ch-container--wide">
        <div className="ch-gallery">
          <div className="ch-gallery__main">
            <img src={gallery[activeImage]} alt={chLocalizedProductName(product, locale)} />
            {gallery.length > 1 ? (
              <>
                <button type="button" className="ch-gallery__nav ch-gallery__nav--prev" aria-label="Previous image" onClick={() => setActiveImage((current) => (current - 1 + gallery.length) % gallery.length)}>‹</button>
                <button type="button" className="ch-gallery__nav ch-gallery__nav--next" aria-label="Next image" onClick={() => setActiveImage((current) => (current + 1) % gallery.length)}>›</button>
              </>
            ) : null}
          </div>
          <div className="ch-gallery__thumbs">
            {gallery.map((image, index) => (
              <button key={`${image}-${index}`} type="button" className={activeImage === index ? "is-active" : ""} onClick={() => setActiveImage(index)}>
                <img src={image} alt="" />
              </button>
            ))}
          </div>
        </div>

        <div className="ch-product__info">
          <h1>{chLocalizedProductName(product, locale)}</h1>
          <div className="ch-product__price-row">
            <p className="ch-product__price">
              {compare ? <del>{price(compare)}</del> : null}
              <span>{price(product.price)}</span>
              {preOrder ? <em>{chPick(CH_PRODUCT_COPY.preOrder, locale)}</em> : null}
            </p>
            {rating > 0 ? (
              <div className="ch-product__reviews">
                <Stars rating={rating} />
                {reviewCount > 0 ? (
                  <span>{reviewCount} {chPick(CH_PRODUCT_COPY.reviews, locale)}</span>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="ch-product__divider" />

          <div className="ch-option">
            <p className="ch-option__label">
              {chPick(CH_PRODUCT_COPY.color, locale)}: <span>{selectedColor}</span>
            </p>
            <div className="ch-swatches">
              {colors.map((color, index) => (
                <button
                  key={color.name}
                  type="button"
                  className={`ch-swatch${colorIndex === index ? " is-active" : ""}`}
                  style={{ background: color.hex || undefined, backgroundImage: color.image ? `url(${color.image})` : undefined }}
                  aria-label={color.name}
                  aria-pressed={colorIndex === index}
                  onClick={() => setColorIndex(index)}
                />
              ))}
            </div>
          </div>

          <div className="ch-option">
            <div className="ch-option__label-row">
              <p className="ch-option__label">{chPick(CH_PRODUCT_COPY.size, locale)}</p>
              <span className="ch-size-guide">{chPick(CH_PRODUCT_COPY.sizeGuide, locale)}</span>
            </div>
            <div className="ch-sizes">
              {sizes.map((item) => (
                <button key={item} type="button" className={size === item ? "is-active" : ""} onClick={() => setSize(item)}>
                  {item}
                </button>
              ))}
            </div>
          </div>

          <p className="ch-stock">
            <span className="ch-stock__dot" /> {soldOut ? chPick(CH_PRODUCT_COPY.soldOut, locale) : `${(product as any).chStock ?? 5} ${chPick(CH_PRODUCT_COPY.inStock, locale)}`}
          </p>

          <div className="ch-fit">
            <p>{chPick(CH_PRODUCT_COPY.fitGuide, locale)}</p>
            <div className="ch-fit__bar"><i /></div>
            <div className="ch-fit__labels">
              <span>{chPick(CH_PRODUCT_COPY.small, locale)}</span>
              <span>{chPick(CH_PRODUCT_COPY.trueToSize, locale)}</span>
              <span>{chPick(CH_PRODUCT_COPY.large, locale)}</span>
            </div>
          </div>

          <div className="ch-buybox">
            <div className="ch-qty">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="-">−</button>
              <span>{quantity}</span>
              <button type="button" onClick={() => setQuantity((value) => value + 1)} aria-label="+">+</button>
            </div>
            <div className="ch-buybox__actions">
              <button type="button" className="ch-btn ch-btn--outline" disabled={soldOut} onClick={() => addToCart(true)}>
                {soldOut ? chPick(CH_PRODUCT_COPY.soldOut, locale) : chPick(CH_PRODUCT_COPY.addToCart, locale)}
              </button>
              <button type="button" className="ch-btn ch-btn--dark" disabled={soldOut} onClick={() => addToCart(false)}>
                {chPick(CH_PRODUCT_COPY.buyNow, locale)}
              </button>
            </div>
            {added ? <p className="ch-added">{chPick(CH_PRODUCT_COPY.addSuccess, locale)}</p> : null}
          </div>

          <div className="ch-trust-row">
            <div><TrustIcon name="ship" /><span>{chPick(CH_PRODUCT_COPY.freeShipping, locale)}<br />{chPick(CH_PRODUCT_COPY.worldwide, locale)}</span></div>
            <div><TrustIcon name="beach" /><span>{chPick(CH_PRODUCT_COPY.beachReady, locale)}<br />{chPick(CH_PRODUCT_COPY.stylesForAll, locale)}</span></div>
            <div><TrustIcon name="eco" /><span>{chPick(CH_PRODUCT_COPY.ecoSwimwear, locale)}<br />{chPick(CH_PRODUCT_COPY.sustainable, locale)}</span></div>
          </div>

          <div className="ch-accordions">
            <details open>
              <summary>{chPick(CH_PRODUCT_COPY.description, locale)}</summary>
              <p>{chLocalizedProductDescription(product, locale) || chPick(CH_PRODUCT_COPY.defaultDescription, locale)}</p>
            </details>
            <details>
              <summary>{chPick(CH_PRODUCT_COPY.shipping, locale)}</summary>
              <p>
                {locale === "ar"
                  ? "الشحن خلال 2-4 أيام عمل. الاستبدال خلال 14 يومًا على القطع غير المستخدمة."
                  : "Ships within 2–4 business days. Exchanges accepted within 14 days on unworn pieces."}
              </p>
            </details>
            {demo ? (
              <details>
                <summary>{chPick(CH_PRODUCT_COPY.reviewsTab, locale)}</summary>
                <div className="ch-pdp-review">
                  <Stars rating={rating} />
                  <p>
                    {locale === "ar"
                      ? "«مقاس مثالي وخامة رائعة، طلبتها لصديقتي وأحببتها.» — سارة، القاهرة"
                      : "“Perfect fit and lovely quality — ordered one for my friend too.” — Sara, Cairo"}
                  </p>
                </div>
              </details>
            ) : null}
          </div>
        </div>
      </div>

      <section className="ch-related ch-container--wide">
        <div className="ch-section-head">
          <h2>{chPick(CH_PRODUCT_COPY.related, locale)}</h2>
        </div>
        <div className="ch-grid ch-grid--related">
          {related.map((item) => (
            <ChantillyCard key={item.id} product={item} locale={locale} price={price} href={href} variant="grid" />
          ))}
        </div>
      </section>

      <section className="ch-image-text ch-container">
        <div className="ch-image-text__copy">
          <p className="ch-eyebrow">{locale === "ar" ? "مجموعات مختارة" : "REFINED COLLECTIONS"}</p>
          <h2>{locale === "ar" ? "ماركات مختارة بعناية" : "Hand picked brands"}</h2>
          <p>
            {locale === "ar"
              ? "اخترنا مجموعاتنا بعناية من الماركات التي نحبها، بعمق في الستايلات التي نؤمن بها، لنقدم المقاس المثالي لكل امرأة."
              : "We refined our collections; hand picking our brands, buying deep in the styles we love, slowly evolving into a perfectly balanced store offering the ideal fit for every woman."}
          </p>
          <Link to={href("/shop")} className="ch-btn ch-btn--dark">{locale === "ar" ? "تسوقي المجموعات" : "SHOP COLLECTIONS"}</Link>
        </div>
        <div className="ch-image-text__media">
          <img className="ch-image-text__main" src={CH_IMAGE_TEXT_ONE.main} alt="" loading="lazy" />
          <img className="ch-image-text__sub" src={CH_IMAGE_TEXT_ONE.secondary} alt="" loading="lazy" />
        </div>
      </section>

      <section className="ch-image-text ch-image-text--reverse ch-container">
        <div className="ch-image-text__media">
          <img className="ch-image-text__main" src={CH_IMAGE_TEXT_TWO.main} alt="" loading="lazy" />
          <img className="ch-image-text__sub" src={CH_IMAGE_TEXT_TWO.secondary} alt="" loading="lazy" />
        </div>
        <div className="ch-image-text__copy">
          <p className="ch-eyebrow">{locale === "ar" ? "كاليفورنيا كوول" : "CALIFORNIA COOL"}</p>
          <h2>{locale === "ar" ? "أفضل للكوكب" : "Better for the planet"}</h2>
          <p>
            {locale === "ar"
              ? "ملتزمون بالاستدامة من الأساس، من التغليف المعاد تدويره إلى الألياف والطبعات المستوحاة من الأرض. لأن ملابس السباحة يجب أن تساعد في تنظيف مياهنا لا أن تلوثها."
              : "Committed to sustainability from the ground up. From recycled packaging, fibers, and even earth-inspired prints. Because we think swimwear should help clean up our waters, not pollute them."}
          </p>
          <Link to={href("/contact")} className="ch-btn ch-btn--dark">{locale === "ar" ? "اقرئي الأسئلة الشائعة" : "READ OUR FAQS"}</Link>
        </div>
      </section>
    </div>
  );
};

export default ChantillyProduct;
