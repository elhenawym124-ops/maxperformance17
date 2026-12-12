import React, { useState } from "react";
import { useCartStore } from "../../store/useCartStore";
import {
  BY_COMPARISON,
  BY_PRODUCTS,
  BY_PROMISES,
  byPick,
  type ByLocale,
} from "./beyoursData";
import { ByIcon, ByPrice, ByStars, useByHref } from "./beyoursShared";

const MEDIA = "/assets/themes/tpl-033-skincare-derme-editorial/media";

export const BeyoursMarquee: React.FC = () => {
  const items = [
    "FREE SHIPPING over EGP 1,500",
    "EASY RETURNS 30-day",
    "10% OFF your first order — FIRST10",
    "CLEAN FORMULAS",
    "DERMATOLOGIST TESTED",
  ];
  return (
    <div className="by-marquee" aria-hidden="true">
      <div className="by-marquee__track">
        {[0, 1].map((copy) => (
          <div className="by-marquee__group" key={copy}>
            {items.map((item) => (
              <React.Fragment key={item + copy}>
                <span>{item}</span>
                <i>✦</i>
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export const BeyoursPromises: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-section by-promises">
      <div className="by-shell">
        <h2 className="by-display by-center">{isAr ? "وعدنا" : "OUR PROMISE"}</h2>
        <div className="by-promises__grid">
          {BY_PROMISES.map((item) => (
            <div className="by-promise" key={item.title.en}>
              <span className="by-promise__icon">
                <ByIcon name={item.icon as "leaf" | "globe" | "recycle" | "shield"} size={30} strokeWidth={1.2} />
              </span>
              <h3>{byPick(item.title, locale)}</h3>
              <p>{byPick(item.text, locale)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export const BeyoursFeaturedProduct: React.FC<{ locale: ByLocale; currency: string }> = ({ locale, currency }) => {
  const product = BY_PRODUCTS[2]!;
  const isAr = locale === "ar";
  const href = useByHref();
  const addItem = useCartStore((state) => state.addItem);
  const [openShipping, setOpenShipping] = useState(false);
  const [quantity, setQuantity] = useState(1);

  const add = () => {
    addItem(
      {
        productId: product.slug,
        name: isAr ? product.nameAr : product.name,
        price: product.price,
        comparePrice: product.comparePrice,
        imageUrl: product.images[0],
        quantity,
      },
      { openCart: true },
    );
  };

  return (
    <section className="by-section by-featured">
      <div className="by-shell by-featured__grid">
        <div className="by-featured__media">
          <div className="by-featured__main">
            <img src={product.images[0]} alt={isAr ? product.nameAr : product.name} loading="lazy" />
            <span className="by-badge by-badge--outline">{isAr ? product.badgeAr : product.badge}</span>
          </div>
          <div className="by-featured__thumbs">
            {product.images.slice(0, 4).map((image, index) => (
              <span key={image} className={index === 0 ? "is-active" : ""}>
                <img src={image} alt="" loading="lazy" />
              </span>
            ))}
          </div>
        </div>

        <div className="by-featured__info">
          <span className="by-eyebrow">{isAr ? product.vendorAr : product.vendor}</span>
          <h2 className="by-display">{isAr ? product.nameAr : product.name}</h2>
          <ByStars rating={product.rating} count={product.reviewCount} locale={locale} />
          <ByPrice amount={product.price} compare={product.comparePrice} currency={currency} locale={locale} />
          <p className="by-featured__note">
            {isAr
              ? "هذا متجر تجريبي. يمكنك شراء منتجات كهذه من العلامة الأصلية."
              : "This is a demonstration store. You can purchase products like this from the original brand."}
          </p>
          <p>
            {isAr
              ? "سيروم مهدّئ مثالي لتغذية البشرة وتهدئتها بعد الشمس أو التلوث أو التكييف أو السفر أو قلة النوم. بتركيبة من السنتيلا والبابونج، لطيف على البشرة الحساسة وخالٍ من البارابين والعطور."
              : "This calming serum is ideal for nourishing and soothing the complexion after sun exposure, environmental pollution, air conditioning, travel and sleep loss. Formulated with centella and chamomile, gentle on sensitive skin and free from PEG, GMO, parabens and fragrance."}
          </p>
          <p>{isAr ? "مناسب لجميع أنواع البشرة، بما فيها الحساسة. الحجم: 30 مل." : "Suitable for all skin types, including sensitive skin. Size: 30 ml."}</p>

          <div className="by-featured__qty">
            <div className="by-qty">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label={isAr ? "تقليل" : "Decrease"}>
                <ByIcon name="minus" size={14} />
              </button>
              <span>{quantity}</span>
              <button type="button" onClick={() => setQuantity((value) => value + 1)} aria-label={isAr ? "زيادة" : "Increase"}>
                <ByIcon name="plus" size={14} />
              </button>
            </div>
            <button type="button" className="by-btn by-btn--dark by-featured__add" onClick={add}>
              {isAr ? "أضيفي للسلة" : "ADD TO CART"}
            </button>
            <a className="by-btn by-btn--outline" href={href(`/product/${product.slug}`)}>
              {isAr ? "اشتري الآن" : "BUY IT NOW"}
            </a>
          </div>

          <div className="by-accordion">
            <button type="button" className="by-accordion__head" onClick={() => setOpenShipping((value) => !value)}>
              <span><ByIcon name="truck" size={17} /> {isAr ? "معلومات الشحن" : "SHIPPING INFORMATION"}</span>
              <ByIcon name="chevronDown" size={16} className={openShipping ? "is-open" : ""} />
            </button>
            {openShipping ? (
              <div className="by-accordion__body">
                {isAr
                  ? "توصيل خلال 2-4 أيام عمل داخل القاهرة والجيزة، و3-6 أيام لبقية المحافظات. الدفع عند الاستلام متاح."
                  : "Delivery in 2–4 business days in Cairo and Giza, and 3–6 days elsewhere. Cash on delivery available."}
              </div>
            ) : null}
            <a className="by-accordion__link" href={href(`/product/${product.slug}`)}>
              <ByIcon name="arrow" size={16} /> {isAr ? "عرض التفاصيل الكاملة" : "VIEW FULL DETAILS"}
            </a>
          </div>
          <div className="by-payment-row" aria-label={isAr ? "طرق الدفع" : "Payment methods"}>
            {["VISA", "MC", "AMEX", "PAYPAL", "APPLE PAY"].map((item) => <span key={item}>{item}</span>)}
          </div>
        </div>
      </div>
    </section>
  );
};

export const BeyoursComparison: React.FC<{ locale: ByLocale; currency: string }> = ({ locale, currency }) => {
  const isAr = locale === "ar";
  const href = useByHref();
  const addItem = useCartStore((state) => state.addItem);

  return (
    <section className="by-section by-comparison">
      <div className="by-shell">
        <h2 className="by-display by-center">{isAr ? "اختاري الروتين الصحيح" : "CHOOSE THE RIGHT ROUTINE"}</h2>
        <div className="by-comparison__scroll">
          <div className="by-comparison__grid">
            {BY_COMPARISON.columns.map((column, index) => (
              <article className={`by-compare-col ${index === 0 ? "is-featured" : ""}`} key={column.product.slug}>
                <div className="by-compare-col__head">
                  <div className="by-compare-col__media">
                    <img src={column.product.images[0]} alt={isAr ? column.product.nameAr : column.product.name} loading="lazy" />
                  </div>
                  {column.badge.en ? (
                    <span className={`by-compare-col__badge ${index === 0 ? "is-lime" : index === 1 ? "is-dark" : ""}`}>
                      {byPick(column.badge, locale)}
                    </span>
                  ) : null}
                  <h3>{isAr ? column.product.nameAr : column.product.name}</h3>
                  <a className="by-btn by-btn--compare" href={href(`/product/${column.product.slug}`)}>
                    {isAr ? "تسوّقي" : "SHOP"}
                  </a>
                </div>
                {BY_COMPARISON.rowLabels.map((row, rowIndex) => (
                  <div className="by-compare-col__row" key={row.en}>
                    <span className="by-compare-col__label">{byPick(row, locale)}</span>
                    <ul>
                      {(isAr ? (column.rows[rowIndex]?.ar || []) : (column.rows[rowIndex]?.en || [])).map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div className="by-compare-col__foot">
                  <ByPrice amount={column.product.price} currency={currency} locale={locale} />
                  <button
                    type="button"
                    className="by-btn by-btn--dark"
                    onClick={() =>
                      addItem(
                        {
                          productId: column.product.slug,
                          name: isAr ? column.product.nameAr : column.product.name,
                          price: column.product.price,
                          imageUrl: column.product.images[0],
                          quantity: 1,
                        },
                        { openCart: true },
                      )
                    }
                  >
                    {isAr ? "أضيفي" : "ADD"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

const STORY = [
  {
    index: "01 — RADIANCE",
    title: { ar: "إشراقة معززة", en: "RADIANCE BOOST" },
    body: {
      ar: "طبقة حريرية خفيفة تحتفظ بالماء في الطبقات العليا من البشرة. استخدميها صباحاً تحت واقي الشمس.",
      en: "A silky, lightweight layer that holds water in the upper skin. Use it in the morning, under SPF.",
    },
    cta: { ar: "تعرفي على فيتامين C", en: "MEET THE GOOD C" },
    image: `${MEDIA}/brand-story-1.jpg`,
    dark: true,
  },
  {
    index: "02 — TEXTURE",
    title: { ar: "إيسنس موحّد للإشراق", en: "GLOW-ENHANCING ESSENCE" },
    body: {
      ar: "سريع الامتصاص وخالٍ من العطور. يلطّف ملمس البشرة خلال ثمانية أسابيع من الاستخدام اليومي.",
      en: "Fast-absorbing, fragrance-free. Softens the look of texture over eight weeks of daily use.",
    },
    cta: { ar: "تسوّقي الهيالورونيك", en: "SHOP THE HYALURONIC" },
    image: `${MEDIA}/brand-story-2.jpg`,
    dark: false,
  },
  {
    index: "03 — REPAIR",
    title: { ar: "سيروم ليلي منعش", en: "REVITALISING NIGHT SERUM" },
    body: {
      ar: "يعمل طوال الليل لاستعادة الترطيب وتوحيد اللون. ضعيه أخيراً فوق الإيسنس.",
      en: "Works overnight to restore moisture and even out tone. Layer it last, over the essence.",
    },
    cta: { ar: "استكشفي الليل", en: 'EXPLORE THE "NIGHT"' },
    image: `${MEDIA}/brand-story-3.jpg`,
    dark: true,
  },
];

export const BeyoursBrandStory: React.FC<{ locale: ByLocale }> = ({ locale }) => {
  const isAr = locale === "ar";
  return (
    <section className="by-brandstory">
      <div className="by-shell by-brandstory__head">
        <span className="by-eyebrow">{isAr ? "ثلاثة سيرومات، نظام واحد" : "THREE SERUMS, ONE SYSTEM"}</span>
      </div>
      {STORY.map((item, index) => (
        <div className={`by-story__row ${item.dark ? "is-dark" : ""} ${index % 2 ? "is-reverse" : ""}`} key={item.title.en}>
          <div className="by-story__copy">
            <span className="by-story__index">{item.index}</span>
            <h2>{byPick(item.title, locale)}</h2>
            <p>{byPick(item.body, locale)}</p>
            <a className="by-btn by-btn--lime" href="#bestsellers">{byPick(item.cta, locale)}</a>
          </div>
          <div className="by-story__media">
            <img src={item.image} alt={byPick(item.title, locale)} loading="lazy" />
          </div>
        </div>
      ))}
    </section>
  );
};

export const BeyoursBuildSet: React.FC<{ locale: ByLocale; currency: string }> = ({ locale, currency }) => {
  const isAr = locale === "ar";
  const addItem = useCartStore((state) => state.addItem);
  const [added, setAdded] = useState(false);
  const setProducts = [BY_PRODUCTS[8]!, BY_PRODUCTS[5]!, BY_PRODUCTS[9]!];
  const total = setProducts.reduce((sum, product) => sum + product.price, 0);

  const addAll = () => {
    setProducts.forEach((product) => {
      addItem(
        {
          productId: product.slug,
          name: isAr ? product.nameAr : product.name,
          price: product.price,
          imageUrl: product.images[0],
          quantity: 1,
        },
        { openCart: false },
      );
    });
    setAdded(true);
    window.setTimeout(() => {
      setAdded(false);
      useCartStore.getState().setIsOpen(true);
    }, 500);
  };

  return (
    <section className="by-buildset" id="build-set">
      <div className="by-buildset__media">
        <img src={`${MEDIA}/build-set.jpg`} alt="" loading="lazy" />
      </div>
      <div className="by-buildset__copy">
        <span className="by-eyebrow">{isAr ? "اختاري مجموعتك" : "BUILD YOUR SET"}</span>
        <h2 className="by-display">{isAr ? "مجموعتك، خطواتك" : "YOUR SET, YOUR STEPS"}</h2>
        <p>
          {isAr
            ? "ثلاث خطوات بسيطة: تنظيف، ترطيب، وحماية. اختاري القطع التي تحتاجينها أو خذي الطقم كاملاً بسعر أفضل."
            : "Three simple steps: cleanse, treat, protect. Pick the pieces you need, or take the full set at a better price."}
        </p>
        <div className="by-buildset__items">
          {setProducts.map((product, index) => (
            <div className="by-buildset__item" key={product.slug}>
              <span className="by-buildset__num">{String(index + 1).padStart(2, "0")}</span>
              <img src={product.images[0]} alt="" loading="lazy" />
              <div className="by-buildset__iteminfo">
                <strong>{isAr ? product.nameAr : product.name}</strong>
                <ByPrice amount={product.price} currency={currency} locale={locale} />
              </div>
              <button
                type="button"
                onClick={() =>
                  addItem(
                    {
                      productId: product.slug,
                      name: isAr ? product.nameAr : product.name,
                      price: product.price,
                      imageUrl: product.images[0],
                      quantity: 1,
                    },
                    { openCart: true },
                  )
                }
              >
                <ByIcon name="plus" size={16} />
              </button>
            </div>
          ))}
        </div>
        <div className="by-buildset__total">
          <span>{isAr ? "إجمالي الطقم" : "SET TOTAL"}</span>
          <ByPrice amount={Math.round(total * 0.85)} currency={currency} locale={locale} />
          <del><ByPrice amount={total} currency={currency} locale={locale} /></del>
        </div>
        <button type="button" className="by-btn by-btn--dark by-btn--wide" onClick={addAll} disabled={added}>
          {added ? (isAr ? "تمت الإضافة" : "ADDED") : (isAr ? "أضيفي الطقم للسلة" : "ADD SET TO CART")}
        </button>
      </div>
    </section>
  );
};
