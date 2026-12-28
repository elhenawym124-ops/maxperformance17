import React, { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { CH_CART_COPY, chPick } from "./chantillyData";
import { ChantillyCard } from "./ChantillyCard";
import { useChantillyCatalog, formatChantillyAttributes } from "./chantillyHelpers";
import "./chantilly.css";

export const ChantillyCart: React.FC = () => {
  const location = useLocation();
  const { items, updateQuantity, removeItem, getSubtotal } = useCartStore();
  const { locale, products, price, href } = useChantillyCatalog();
  const subtotal = getSubtotal();
  const recommendations = useMemo(() => {
    const inCart = new Set(items.map((item) => item.productId));
    return products.filter((product) => !inCart.has(String(product.id))).slice(0, 6);
  }, [items, products]);

  const checkoutHref = useMemo(() => {
    return buildStorefrontPath(location.pathname, "/checkout", location.search);
  }, [location.pathname, location.search]);

  return (
    <div className="ch-theme ch-cart-page" dir={locale === "ar" ? "rtl" : "ltr"}>
      <div className="ch-cart-page__inner ch-container">
        <h1>{chPick(CH_CART_COPY.title, locale)}</h1>

        {items.length === 0 ? (
          <div className="ch-cart-page__empty">
            <p>{chPick(CH_CART_COPY.empty, locale)}</p>
            <Link to={href("/shop")} className="ch-btn ch-btn--dark">{chPick(CH_CART_COPY.emptyCta, locale)}</Link>
          </div>
        ) : (
          <>
            <div className="ch-cart-table">
              <div className="ch-cart-table__head">
                <span>{chPick(CH_CART_COPY.product, locale)}</span>
                <span>{chPick(CH_CART_COPY.price, locale)}</span>
                <span>{chPick(CH_CART_COPY.quantity, locale)}</span>
                <span>{chPick(CH_CART_COPY.subtotal, locale)}</span>
              </div>
              {items.map((item) => (
                <div className="ch-cart-row" key={item.id}>
                  <div className="ch-cart-row__product">
                    <Link to={href(`/product/${encodeURIComponent(item.productId)}`)}>
                      <img src={item.imageUrl} alt={item.name} />
                    </Link>
                    <div>
                      <Link to={href(`/product/${encodeURIComponent(item.productId)}`)} className="ch-cart-row__name">{item.name}</Link>
                      {item.attributes ? (
                        <p>
                          {formatChantillyAttributes(item.attributes, locale)}
                        </p>
                      ) : null}
                      <p className="ch-cart-row__stock">{locale === "ar" ? "5 متوفر" : "5 in stock"}</p>
                    </div>
                  </div>
                  <span className="ch-cart-row__price">{price(getCartItemPricing(item, items).effectiveUnitPrice)}</span>
                  <div className="ch-cart-row__qty">
                    <div className="ch-qty">
                      <button type="button" onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))} aria-label="-">−</button>
                      <span>{item.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="+">+</button>
                    </div>
                    <button type="button" className="ch-link" onClick={() => removeItem(item.id)}>{chPick(CH_CART_COPY.remove, locale)}</button>
                  </div>
                  <span className="ch-cart-row__total">{price(getCartItemPricing(item, items).lineSubtotal)}</span>
                </div>
              ))}
            </div>

            <div className="ch-cart-bottom">
              <button type="button" className="ch-link ch-cart-estimate">{chPick(CH_CART_COPY.estimate, locale)}</button>
              <div className="ch-cart-totals">
                <p><span>{chPick(CH_CART_COPY.subtotal, locale)}:</span> <b>{price(subtotal)}</b></p>
                <small>{chPick(CH_CART_COPY.taxNote, locale)}</small>
                <Link to={checkoutHref} className="ch-btn ch-btn--dark ch-btn--wide">{chPick(CH_CART_COPY.checkout, locale)}</Link>
                <Link to={href("/shop")} className="ch-link ch-cart-continue">{chPick(CH_CART_COPY.continue, locale)}</Link>
              </div>
            </div>
          </>
        )}

        <section className="ch-cart-upsell">
          <div className="ch-section-head">
            <button type="button" className="ch-round-btn" aria-label="Previous" onClick={() => {
              const el = document.querySelector<HTMLDivElement>(".ch-cart-upsell .ch-rail");
              el?.scrollBy({ left: -260, behavior: "smooth" });
            }}>‹</button>
            <h2>{chPick(CH_CART_COPY.beforeYouGo, locale)}</h2>
            <button type="button" className="ch-round-btn" aria-label="Next" onClick={() => {
              const el = document.querySelector<HTMLDivElement>(".ch-cart-upsell .ch-rail");
              el?.scrollBy({ left: 260, behavior: "smooth" });
            }}>›</button>
          </div>
          <div className="ch-rail ch-rail--products">
            {recommendations.map((product) => (
              <ChantillyCard key={product.id} product={product} locale={locale} price={price} href={href} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

export default ChantillyCart;
