import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useProduct } from "../../hooks/useProduct";
import { useProducts } from "../../hooks/useProducts";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useCartStore } from "../../store/useCartStore";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { getVariantAttributes } from "../../utils/variants";
import { sanitizeStorefrontHtml } from "../../utils/html";
import { canOrderWithoutStock } from "../product-info/stockAvailability";
import { DawnProductCard, readDawnArray, readDawnSetting, useDawnText } from "./DawnProductCard";
import "./dawn.css";

type DawnProductProps = {
  section?: { variant?: string };
  settings?: Record<string, unknown>;
};

type DawnPdpAccordion = {
  title?: string;
  body?: string;
};

type DawnPdpValue = {
  title?: string;
  text?: string;
};

const DEFAULT_PDP_ACCORDIONS: DawnPdpAccordion[] = [
  {
    title: "الخامات",
    body: "جلد طبيعي مدبوغ، بطانة قطنية، وإكسسوارات معدنية بتشطيب مطفي.",
  },
  {
    title: "الشحن والاستبدال",
    body: "شحن مجاني على كل الطلبات. الاستبدال مجاني خلال ١٤ يوم من الاستلام.",
  },
  {
    title: "المقاسات",
    body: "الطول ٢٤ سم · العرض ١٨ سم · العمق ٩ سم · طول الحزام قابل للتعديل.",
  },
  {
    title: "العناية",
    body: "امسح الجلد بقطعة قطن جافة. تجنّب الماء المباشر والحرارة العالية.",
  },
];

const DEFAULT_PDP_VALUES: DawnPdpValue[] = [
  {
    title: "شحن مجاني",
    text: "شحن سريع مجاني على كل الطلبات — طلبك بيوصل خلال ١-٤ أيام من الشحن.",
  },
  {
    title: "استبدال بدون تعب",
    text: "الاستبدال مجاني — بنستلم من البيت أو الشغل أو أي عنوان تختاره.",
  },
];

const PlusIcon: React.FC = () => (
  <svg viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

const Chevron: React.FC = () => (
  <svg viewBox="0 0 10 6" fill="none" aria-hidden="true">
    <path d="m1 1 4 4 4-4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Accordion: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <details className="dawn-pdp__accordion">
    <summary>
      <span>{title}</span>
      <PlusIcon />
    </summary>
    <div>{children}</div>
  </details>
);

export const DawnProduct: React.FC<DawnProductProps> = ({ settings }) => {
  const { dir, t } = useDawnText();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const addItem = useCartStore((state) => state.addItem);

  const brandName = readDawnSetting(
    settings,
    "brandName",
    storefrontSettings?.storefront?.settings?.storeName || storefrontSettings?.company?.name || "MONO",
  );
  const storyTitle = readDawnSetting(settings, "storyTitle", "نوع جديد من الشنط.");
  const storyText = readDawnSetting(
    settings,
    "storyText",
    "أشكال غير متوقعة بتفاصيل ذكية — وظيفية، بإحساس فاخر جديد، وبسعر معاصر.\nالشكل بيتحوّل حسب إيدك: شنطة كتف، كروس، أو حتى على الرسغ.",
  );
  const storyImage = readDawnSetting(
    settings,
    "storyImage",
    "/assets/themes/tpl-121-classic/collage-bags.jpg",
  );
  const relatedTitle = readDawnSetting(settings, "relatedTitle", t("منتجات قد تعجبك", "You may also like"));
  const accordions = readDawnArray<DawnPdpAccordion>(settings, "accordions")
    .map((item) => ({
      title: String(item?.title || "").trim(),
      body: String(item?.body || "").trim(),
    }))
    .filter((item) => item.title && item.body);
  const values = readDawnArray<DawnPdpValue>(settings, "values")
    .map((item) => ({
      title: String(item?.title || "").trim(),
      text: String(item?.text || "").trim(),
    }))
    .filter((item) => item.title && item.text);
  const pdpAccordions = accordions.length ? accordions : DEFAULT_PDP_ACCORDIONS;
  const pdpValues = values.length ? values : DEFAULT_PDP_VALUES;

  const { product, isLoading } = useProduct(id, { enabled: Boolean(id) });
  const { products } = useProducts({ limit: 8 });

  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);

  const variants = useMemo(
    () => (product?.productVariants || product?.variants || []) as Array<Record<string, unknown>>,
    [product],
  );

  useEffect(() => {
    setQuantity(1);
    setSelectedAttributes({});
  }, [id]);

  useEffect(() => {
    if (!variants.length) return;
    setSelectedAttributes((current) => {
      if (Object.keys(current).length > 0) return current;
      return getVariantAttributes(variants[0] as never);
    });
  }, [variants]);

  const optionGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    variants.forEach((variant) => {
      const attributes = getVariantAttributes(variant as never);
      Object.entries(attributes).forEach(([key, value]) => {
        if (!value) return;
        const list = groups.get(key) || [];
        if (!list.includes(value)) list.push(value);
        groups.set(key, list);
      });
    });
    return [...groups.entries()].map(([key, values]) => ({ key, values }));
  }, [variants]);

  const selectedVariant = useMemo(() => {
    if (!variants.length) return null;
    return (
      variants.find((variant) => {
        const attributes = getVariantAttributes(variant as never);
        const entries = Object.entries(attributes);
        return (
          entries.length === Object.keys(selectedAttributes).length &&
          entries.every(([key, value]) => selectedAttributes[key] === value)
        );
      }) || null
    );
  }, [variants, selectedAttributes]);

  useEffect(() => {
    if (product?.name) document.title = `${product.name} | ${brandName}`;
  }, [product?.name, brandName]);

  const path = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const currency =
    storefrontSettings?.storefront?.settings?.currency ||
    storefrontSettings?.company?.currency ||
    "EGP";

  const images = useMemo(() => {
    const list = Array.isArray(product?.images)
      ? product!.images.filter((src): src is string => typeof src === "string" && Boolean(src))
      : [];
    return list.slice(0, 5);
  }, [product]);

  const price = Number(selectedVariant?.price ?? product?.price ?? 0);
  const comparePrice = Number(selectedVariant?.comparePrice ?? product?.comparePrice ?? 0);
  const onSale = comparePrice > price;
  const stock = Number(
    (selectedVariant as Record<string, unknown> | null)?.["stock"] ??
      (product as Record<string, unknown> | null)?.["stock"] ??
      99,
  );
  // A combination no variant covers cannot be ordered.
  const outOfStock =
    (variants.length > 0 && !selectedVariant) ||
    (Number.isFinite(stock) &&
      stock <= 0 &&
      !canOrderWithoutStock(product as Record<string, unknown> | null, selectedVariant));
  const descriptionHtml = sanitizeStorefrontHtml(String(product?.description || ""));

  const handleAdd = (goToCheckout = false) => {
    if (!product || outOfStock) return;
    addItem(
      {
        productId: product.id,
        variantId: selectedVariant ? String(selectedVariant["id"] || "") : undefined,
        name: product.name,
        price,
        comparePrice: onSale ? comparePrice : undefined,
        quantity,
        imageUrl: images[0],
        attributes: selectedAttributes,
      },
      { openCart: !goToCheckout },
    );
    if (goToCheckout) navigate(path("/checkout"));
  };

  if (isLoading) {
    return (
      <div className="dawn-pdp" dir={dir}>
        <div className="dawn-wrap dawn-pdp__loading">{t("جاري تحميل المنتج...", "Loading product...")}</div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="dawn-pdp" dir={dir}>
        <div className="dawn-wrap dawn-pdp__loading">{t("المنتج غير موجود.", "Product not found.")}</div>
      </div>
    );
  }

  return (
    <div className="dawn-pdp" dir={dir}>
      <div className="dawn-wrap">
        <div className="dawn-pdp__top">
          <div className="dawn-pdp__media">
            {images.length > 0 ? (
              images.map((src, index) => (
                <figure
                  key={`${src}-${index}`}
                  className={`dawn-pdp__media-item${index === 0 ? " dawn-pdp__media-item--lead" : ""}`}
                >
                  <img src={src} alt={index === 0 ? product.name : ""} loading={index < 2 ? "eager" : "lazy"} />
                </figure>
              ))
            ) : (
              <figure className="dawn-pdp__media-item dawn-pdp__media-item--lead" />
            )}
          </div>

          <div className="dawn-pdp__info">
            <h1 className="dawn-pdp__title">{product.name}</h1>

            <div className="dawn-pdp__price">
              {onSale ? <s>{formatStorefrontCurrency(comparePrice, currency)}</s> : null}
              <span>{formatStorefrontCurrency(price, currency)}</span>
              {onSale ? <em className="dawn-pdp__sale-pill">{t("خصم", "Sale")}</em> : null}
            </div>

            {optionGroups.map((group) => (
              <div key={group.key} className="dawn-pdp__option">
                <span className="dawn-pdp__option-label">{group.key === "Color" ? t("اللون", "Color") : group.key === "Size" ? t("المقاس", "Size") : group.key}</span>
                <div className="dawn-pdp__option-values">
                  {group.values.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`dawn-pdp__option-btn${selectedAttributes[group.key] === value ? " is-active" : ""}`}
                      onClick={() =>
                        setSelectedAttributes((current) => ({ ...current, [group.key]: value }))
                      }
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div className="dawn-pdp__quantity">
              <span className="dawn-pdp__option-label">{t("الكمية", "Quantity")}</span>
              <div className="dawn-pdp__stepper">
                <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label={t("تقليل", "Decrease")}>
                  −
                </button>
                <span>{quantity}</span>
                <button type="button" onClick={() => setQuantity((value) => Math.min(99, value + 1))} aria-label={t("زيادة", "Increase")}>
                  +
                </button>
              </div>
            </div>

            <div className="dawn-pdp__actions">
              <button
                type="button"
                className="dawn-btn dawn-btn--dark dawn-pdp__add"
                onClick={() => handleAdd(false)}
                disabled={outOfStock}
              >
                {outOfStock ? t("نفدت الكمية", "Sold out") : t("أضف للسلة", "Add to cart")}
              </button>
              <button
                type="button"
                className="dawn-btn dawn-btn--outline dawn-pdp__buy"
                onClick={() => handleAdd(true)}
                disabled={outOfStock}
              >
                {t("اشتري الآن", "Buy now")}
              </button>
            </div>

            {descriptionHtml ? (
              <div
                className="dawn-pdp__rte"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            ) : null}

            <div className="dawn-pdp__accordions">
              {pdpAccordions.map((item) => (
                <Accordion key={item.title} title={item.title}>
                  <p>{item.body}</p>
                </Accordion>
              ))}
            </div>
          </div>
        </div>

        <section className="dawn-pdp__story">
          <div className="dawn-pdp__story-text">
            <h2 className="dawn-pdp__story-title">{storyTitle}</h2>
            <p>{storyText}</p>
          </div>
          <div className="dawn-pdp__story-media">
            <img src={storyImage} alt="" loading="lazy" />
          </div>
        </section>

        <section className="dawn-pdp__values">
          {pdpValues.map((item) => (
            <div key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </div>
          ))}
        </section>

        {products.length > 0 ? (
          <section className="dawn-pdp__related">
            <h2 className="dawn-h2">{relatedTitle}</h2>
            <div className="dawn-grid dawn-grid--four">
              {products
                .filter((item) => item.id !== product.id)
                .slice(0, 4)
                .map((item) => (
                  <DawnProductCard key={item.id} product={item} />
                ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
};

export default DawnProduct;
