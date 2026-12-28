import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { localizeCartItemName } from "./beyoursData";
import { ByIcon, ByPrice, useByLocale } from "./beyoursShared";
import "./beyours.css";

export const BeyoursCart: React.FC = () => {
  const location = useLocation();
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const { settings } = useStorefrontSettings();
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const items = useCartStore((state) => state.items);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const href = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const subtotal = useCartStore((state) => state.getSubtotal());
  const shippingTarget = 1500;
  const remaining = Math.max(0, shippingTarget - subtotal);
  const progress = Math.min(100, (subtotal / shippingTarget) * 100);

  if (!items.length) {
    return (
      <div className="by-theme by-cart" dir={isAr ? "rtl" : "ltr"}>
        <div className="by-cart__empty">
          <h1 className="by-display">{isAr ? "سلة التسوق فارغة" : "Your cart is currently empty"}</h1>
          <Link className="by-btn by-btn--outline" to={href("/shop")}>
            {isAr ? "العودة للمتجر" : "RETURN TO SHOP"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="by-theme by-cart" dir={isAr ? "rtl" : "ltr"}>
      <div className="by-shell by-cart__head">
        <h1 className="by-display">{isAr ? "سلة التسوق" : "YOUR CART"}</h1>
        <span>{items.reduce((sum, item) => sum + item.quantity, 0)} {isAr ? "قطعة" : "items"}</span>
      </div>

      <div className="by-shell by-cart__grid">
        <div className="by-cart__items">
          <div className="by-shipbar">
            <p>
              {remaining > 0
                ? isAr
                  ? `أضيفي ${remaining.toLocaleString("en-US")} ج.م للحصول على شحن مجاني`
                  : `Add EGP ${remaining.toLocaleString("en-US")} more for free shipping`
                : isAr
                  ? "مبروك! طلبك مؤهل للشحن المجاني"
                  : "You've unlocked free shipping"}
            </p>
            <span><i style={{ width: `${progress}%` }} /></span>
          </div>

          {items.map((item) => (
            <article className="by-cartline" key={item.id}>
              <div className="by-cartline__media">
                {item.imageUrl ? <img src={item.imageUrl} alt={item.name} /> : <span />}
              </div>
              <div className="by-cartline__info">
                <h2>{localizeCartItemName(item, locale)}</h2>
                <span className="by-cartline__meta">{isAr ? "عناية بالبشرة · 30 مل" : "Skincare · 30 ml"}</span>
                <div className="by-qty">
                  <button type="button" onClick={() => updateQuantity(item.id, Math.max(1, item.quantity - 1))} aria-label={isAr ? "تقليل" : "Decrease"}>
                    <ByIcon name="minus" size={13} />
                  </button>
                  <span>{item.quantity}</span>
                  <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label={isAr ? "زيادة" : "Increase"}>
                    <ByIcon name="plus" size={13} />
                  </button>
                </div>
                <button type="button" className="by-cartline__remove" onClick={() => removeItem(item.id)}>
                  {isAr ? "إزالة" : "Remove"}
                </button>
              </div>
              <div className="by-cartline__price">
                <ByPrice amount={getCartItemPricing(item, items).lineSubtotal} currency={currency} locale={locale} />
              </div>
            </article>
          ))}

          <Link className="by-textlink by-cart__continue" to={href("/shop")}>
            <ByIcon name="arrowLeft" size={16} /> {isAr ? "كمّلي التسوق" : "Continue shopping"}
          </Link>
        </div>

        <aside className="by-cart__summary">
          <h2>{isAr ? "ملخص الطلب" : "ORDER SUMMARY"}</h2>
          <div className="by-cart__row">
            <span>{isAr ? "المجموع الفرعي" : "Subtotal"}</span>
            <ByPrice amount={subtotal} currency={currency} locale={locale} />
          </div>
          <div className="by-cart__row">
            <span>{isAr ? "الشحن" : "Shipping"}</span>
            <span>{remaining > 0 ? (isAr ? "يُحسب عند الدفع" : "Calculated at checkout") : (isAr ? "مجاني" : "Free")}</span>
          </div>
          <div className="by-cart__promo">
            <input placeholder={isAr ? "كود الخصم" : "Discount code"} aria-label={isAr ? "كود الخصم" : "Discount code"} />
            <button type="button">{isAr ? "تطبيق" : "Apply"}</button>
          </div>
          <div className="by-cart__total">
            <span>{isAr ? "الإجمالي" : "Total"}</span>
            <ByPrice amount={subtotal} currency={currency} locale={locale} />
          </div>
          <p className="by-cart__note">{isAr ? "الشحن والضرائب تُحسب في صفحة الدفع." : "Shipping and taxes calculated at checkout."}</p>
          <Link className="by-btn by-btn--dark by-btn--wide" to={href("/checkout")}>
            {isAr ? "إتمام الطلب" : "CHECKOUT"}
          </Link>
          <div className="by-payment-row">
            {["VISA", "MC", "AMEX", "PAYPAL", "APPLE PAY"].map((item) => <span key={item}>{item}</span>)}
          </div>
          <ul className="by-cart__assurances">
            <li><ByIcon name="truck" size={16} /> {isAr ? "شحن سريع لكل المحافظات" : "Fast delivery nationwide"}</li>
            <li><ByIcon name="recycle" size={16} /> {isAr ? "استبدال خلال 14 يوماً" : "14-day easy returns"}</li>
            <li><ByIcon name="shield" size={16} /> {isAr ? "دفع آمن ومشفّر" : "Secure encrypted payment"}</li>
          </ul>
        </aside>
      </div>
    </div>
  );
};

export default BeyoursCart;
