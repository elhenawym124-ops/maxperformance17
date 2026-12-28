import React, { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { useOrderSummaryController } from "../order-summary/useOrderSummaryController";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { Icon } from "./OceanwpStoreIcon";
import { OceanwpStoreCard } from "./OceanwpStoreCard";
import { OceanwpStorePageHeader } from "./OceanwpStorePageHeader";
import { OWS_COPY, type OwsLocale } from "./oceanwpStoreData";
import { formatOwsPrice, useOwsCatalog } from "./oceanwpStoreHelpers";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

export const OceanwpStoreCart: React.FC = () => {
  const location = useLocation();
  const { items, updateQuantity, removeItem, getSubtotal } = useCartStore();
  const { isPreview, locale, currency, products } = useOwsCatalog();
  const copy = OWS_COPY[locale as OwsLocale];
  const summary = useOrderSummaryController({
    section: { variant: "standard" },
    settings: {
      hideCheckoutButton: false,
      showCouponField: true,
      showFreeShippingProgress: false,
      showLineItems: false,
      showAssuranceCard: false,
      showNextSteps: false,
    },
  });

  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const upsell = useMemo(() => {
    if (isPreview) {
      const preferred = ["slim-credit", "flowy-blouse"];
      return preferred
        .map((slug) => products.find((product) => product.slug === slug))
        .filter((product): product is (typeof products)[number] => Boolean(product));
    }
    const inCart = new Set(items.map((item) => item.productId));
    return products.filter((product) => !inCart.has(product.id)).slice(0, 2);
  }, [isPreview, items, products]);

  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal =
    items.length > 0 ? getSubtotal() : Number(summary.subtotal) || 0;
  const shipping = Number(summary.effectiveShipping) || 0;
  const total = items.length > 0 ? subtotal + shipping : Number(summary.estimatedTotal) || 0;
  const priceLabel = (value: number) => formatOwsPrice(value, currency, isPreview);
  const imageFallback = "/assets/themes/tpl-124-oceanwp-store/media/products/dress-265x331.png";

  const updateAll = () => {
    // Controlled inputs already write through to the cart store; this button is
    // a visual affordance matching the reference.
    updateQuantity(items[0]?.id || "", items[0]?.quantity || 1);
  };

  return (
    <div className="ows-theme ows-cart-page" dir={locale === "ar" ? "rtl" : "ltr"}>
      <OceanwpStorePageHeader
        title={copy.cart.title}
        home={copy.cart.home}
        trail={[{ label: copy.cart.title }]}
        href={href}
      />

      <div className="page-body">
        <div className="container">
          {items.length === 0 ? (
            <div id="cart-empty-state">
              <div className="notice empty-cart">
                <Icon name="info" />
                <span>{copy.cart.emptyTitle}</span>
              </div>
              <p className="ows-cart-empty-text">{copy.cart.emptyText}</p>
              <Link className="btn" to={href("/shop")}>
                <Icon name="arrow-left" />
                {copy.cart.continueShopping}
              </Link>
            </div>
          ) : (
            <div className="cart-layout ows-cart-custom">
              <div className="ows-cart-main">
                <div className="notice cart-added-notice">
                  <Icon name="check" />
                  <span>
                    “{items[0]?.name}” {copy.cart.added}
                  </span>
                  <Link className="btn" to={href("/cart")}>{copy.cart.viewCart}</Link>
                </div>

                <div className="ows-cart-table-wrap">
                  <table className="cart-table">
                    <thead>
                      <tr>
                        <th className="ows-col-remove"><span className="screen-reader-text">{copy.cart.remove}</span></th>
                        <th>{copy.cart.product}</th>
                        <th>{copy.cart.price}</th>
                        <th>{copy.cart.quantity}</th>
                        <th>{copy.cart.subtotal}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id}>
                          <td className="ows-col-remove">
                            <button className="cart-remove" type="button" onClick={() => removeItem(item.id)} aria-label={copy.cart.remove}>
                              <Icon name="close" />
                            </button>
                          </td>
                          <td>
                            <div className="cart-product">
                              <Link to={href(`/product/${encodeURIComponent(item.productId)}`)}>
                                <img src={item.imageUrl || imageFallback} alt={item.name} loading="lazy" />
                              </Link>
                              <div>
                                <Link className="cart-product__name" to={href(`/product/${encodeURIComponent(item.productId)}`)}>
                                  {item.name}
                                </Link>
                                {item.attributes && Object.keys(item.attributes).length ? (
                                  <span className="cart-product__meta">
                                    {Object.entries(item.attributes).map(([key, value]) => `${key}: ${value}`).join(", ")}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="ows-cart-price">{priceLabel(getCartItemPricing(item, items).effectiveUnitPrice)}</td>
                          <td>
                            <div className="qty qty--cart">
                              <button type="button" onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))} aria-label="Decrease quantity">
                                −
                              </button>
                              <input
                                type="number"
                                value={item.quantity}
                                min={1}
                                onChange={(event) => updateQuantity(item.id, Math.max(1, Number(event.target.value) || 1))}
                                aria-label={copy.cart.quantity}
                              />
                              <button type="button" onClick={() => updateQuantity(item.id, Math.min(99, item.quantity + 1))} aria-label="Increase quantity">
                                +
                              </button>
                            </div>
                          </td>
                          <td className="ows-cart-subtotal">{priceLabel(getCartItemPricing(item, items).lineSubtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="cart-coupon ows-cart-coupon-row">
                    <div className="ows-coupon-fields">
                      <label className="screen-reader-text" htmlFor="ows-coupon-code">{copy.cart.couponPlaceholder}</label>
                      <input
                        id="ows-coupon-code"
                        type="text"
                        value={summary.couponCode}
                        onChange={(event) => summary.setCouponCode(event.target.value)}
                        placeholder={copy.cart.couponPlaceholder}
                        disabled={!summary.showCouponField}
                      />
                      <button
                        className="btn btn--ghost"
                        type="button"
                        onClick={() => {
                          if (summary.showCouponField) void summary.handleApplyCoupon();
                        }}
                        disabled={!summary.showCouponField || summary.isCouponLoading}
                      >
                        {copy.cart.applyCoupon}
                      </button>
                    </div>
                    <button className="btn ows-update-cart" type="button" onClick={updateAll}>
                      {copy.cart.updateCart}
                    </button>
                  </div>
                </div>

                <div className="ows-cart-lower">
                  <div className="ows-cart-upsell">
                    <h2>{copy.cart.interested}</h2>
                    <ul className="products products--two ows-upsell-grid">
                      {upsell.map((product) => (
                        <OceanwpStoreCard
                          key={product.id}
                          product={product}
                          locale={locale as OwsLocale}
                          isPreview={isPreview}
                          currency={currency}
                        />
                      ))}
                    </ul>
                  </div>

                  <aside className="cart-totals ows-cart-totals">
                    <h2>{copy.cart.totals}</h2>
                    <div className="totals-row">
                      <span>{copy.cart.subtotal}</span>
                      <strong className="ows-green">{priceLabel(subtotal)}</strong>
                    </div>
                    <div className="totals-row">
                      <span>{copy.cart.shipping}</span>
                      <span className="ows-green">{shipping > 0 ? priceLabel(shipping) : copy.checkout.free}</span>
                    </div>
                    <p className="ows-shipping-note">{copy.cart.shippingText}</p>
                    <a className="ows-calculate-shipping" href={href("/checkout")}>{copy.cart.calculateShipping}</a>
                    <div className="totals-row totals-row--total">
                      <span>{copy.cart.total}</span>
                      <strong>{priceLabel(total)}</strong>
                    </div>
                    <Link className="btn" to={href("/checkout")}>
                      {copy.cart.checkout}
                    </Link>
                  </aside>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OceanwpStoreCart;
