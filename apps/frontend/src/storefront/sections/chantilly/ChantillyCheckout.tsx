import React, { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { CheckoutForm } from "../CheckoutForm";
import { PaymentSection } from "../PaymentSection";
import { useOrderSummaryController } from "../order-summary/useOrderSummaryController";
import { CH_CHECKOUT_COPY, CH_MEDIA, chPick } from "./chantillyData";
import { useChantillyCatalog, formatChantillyAttributes } from "./chantillyHelpers";
import "./chantilly.css";

const BagIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <path d="M5.2 8.1h13.6l1 12H4.2l1-12Z" />
    <path d="M9 8V5.8a3 3 0 0 1 6 0V8" strokeLinecap="round" />
  </svg>
);

export const ChantillyCheckout: React.FC = () => {
  const { items } = useCartStore();
  const { locale, price, href } = useChantillyCatalog();  const summary = useOrderSummaryController({
    section: { variant: "standard" },
    settings: {
      title: chPick(CH_CHECKOUT_COPY.yourOrder, locale),
      hideCheckoutButton: true,
      showCouponField: false,
      showFreeShippingProgress: false,
      showLineItems: true,
      lineItemsEditable: false,
      showAssuranceCard: false,
      showNextSteps: false,
      showTrustRow: false,
      subtotalLabel: chPick(CH_CHECKOUT_COPY.subtotal, locale),
      shippingLabel: chPick(CH_CHECKOUT_COPY.shipping, locale),
      totalLabel: chPick(CH_CHECKOUT_COPY.total, locale),
      checkoutButtonText: chPick(CH_CHECKOUT_COPY.placeOrder, locale),
      headerBadge: "",
    },
  });
  const subtotal = Number(summary.subtotal) || 0;
  const shipping = Number(summary.effectiveShipping) || 0;
  const total = Number(summary.estimatedTotal) || subtotal + shipping;

  useEffect(() => {
    const card = document.querySelector(".ch-checkout__card");
    if (!card) return;
    card.querySelectorAll("div").forEach((element) => {
      const text = (element.textContent || "").trim();
      if (text.startsWith("Returning customer?") && element.children.length <= 2) {
        (element as HTMLElement).style.display = "none";
      }
    });
  }, []);

  const checkoutFormSettings = useMemo(() => ({
    title: chPick(CH_CHECKOUT_COPY.contact, locale),
    subtitle: "",
    contactTitle: chPick(CH_CHECKOUT_COPY.contact, locale),
    contactDescription: "",
    shippingTitle: chPick(CH_CHECKOUT_COPY.delivery, locale),
    shippingDescription: "",
    notesTitle: chPick(CH_CHECKOUT_COPY.notes, locale),
    notesDescription: "",
    notesOptionalLabel: "",
    fullNameLabel: chPick(CH_CHECKOUT_COPY.fullName, locale),
    fullNamePlaceholder: locale === "ar" ? "الاسم بالكامل" : "Full name",
    emailLabel: chPick(CH_CHECKOUT_COPY.email, locale),
    emailPlaceholder: "name@example.com",
    phoneLabel: chPick(CH_CHECKOUT_COPY.phone, locale),
    phonePlaceholder: locale === "ar" ? "01xxxxxxxxx" : "01xxxxxxxxx",
    addressLabel: chPick(CH_CHECKOUT_COPY.address, locale),
    addressPlaceholder: locale === "ar" ? "رقم المنزل واسم الشارع" : "House number and street name",
    cityLabel: chPick(CH_CHECKOUT_COPY.city, locale),
    cityPlaceholder: locale === "ar" ? "المدينة" : "City",
    governorateLabel: chPick(CH_CHECKOUT_COPY.governorate, locale),
    governoratePlaceholder: locale === "ar" ? "اختاري المحافظة" : "Select a governorate",
    notesPlaceholder: chPick(CH_CHECKOUT_COPY.notesPlaceholder, locale),
    showNotesSection: false,
    assuranceBadge: "",
    assuranceTitle: "",
    assuranceItems: [],
  }), [locale]);

  const linkFor = (to: string) => href(to);

  return (
    <div className="ch-theme ch-checkout" dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="ch-checkout__brand">
        <img className="ch-checkout__banner" src={`${CH_MEDIA}/hero-2.png`} alt="" />
        <div className="ch-checkout__brand-inner">
          <Link to={linkFor("/")} className="ch-checkout__wordmark">CHANTILLY</Link>
          <Link to={linkFor("/cart")} className="ch-checkout__cart" aria-label={locale === "ar" ? "السلة" : "Cart"}>
            <BagIcon />
          </Link>
        </div>
      </header>

      <div className="ch-checkout__page">
        <div className="ch-checkout__container">
          {items.length === 0 ? (
            <div className="ch-checkout__empty">
              <p>{chPick(CH_CHECKOUT_COPY.emptyCart, locale)}</p>
              <Link to={linkFor("/shop")} className="ch-btn ch-btn--dark">{locale === "ar" ? "ابدئي التسوق" : "Start shopping"}</Link>
            </div>
          ) : (
            <div className="ch-checkout__layout">
              <div className="ch-checkout__main">
                <section className="ch-checkout__card">
                  <CheckoutForm
                    section={{ variant: "standard" }}
                    settings={checkoutFormSettings}
                  />
                </section>
                <section className="ch-checkout__card ch-checkout__payment">
                  <PaymentSection
                    section={{ variant: "standard" }}
                    settings={{
                      title: chPick(CH_CHECKOUT_COPY.payment, locale),
                      subtitle: chPick(CH_CHECKOUT_COPY.secure, locale),
                      showSummaryCard: false,
                      showHeaderBadge: false,
                      showAssuranceCard: false,
                      showNextSteps: false,
                      confirmOrderText: chPick(CH_CHECKOUT_COPY.placeOrder, locale),
                      payButtonPrefix: chPick(CH_CHECKOUT_COPY.placeOrder, locale),
                      codLabel: chPick(CH_CHECKOUT_COPY.cash, locale),
                      codDesc: chPick(CH_CHECKOUT_COPY.cashDesc, locale),
                      cardLabel: chPick(CH_CHECKOUT_COPY.card, locale),
                      cardDesc: chPick(CH_CHECKOUT_COPY.cardDesc, locale),
                    }}
                  />
                </section>
                <p className="ch-checkout__secure">
                  <span>🔒</span> {chPick(CH_CHECKOUT_COPY.secure, locale)}
                </p>
              </div>

              <aside className="ch-checkout__summary">
                <h2>{chPick(CH_CHECKOUT_COPY.yourOrder, locale)}</h2>
                <div className="ch-checkout__items">
                  {summary.items.map((item) => (
                    <div className="ch-checkout__item" key={item.id}>
                      <img src={item.imageUrl} alt={item.name} />
                      <div>
                        <p>{item.name}</p>
                        {(() => {
                          const attributes = (item as any).attributes as Record<string, string> | undefined;
                          return attributes ? (
                            <span>
                              {formatChantillyAttributes(attributes, locale)}
                            </span>
                          ) : null;
                        })()}
                        <small>{locale === "ar" ? "الكمية" : "Qty"} {item.quantity}</small>
                      </div>
                      <b>{price(getCartItemPricing(item, summary.items).lineSubtotal)}</b>
                    </div>
                  ))}
                </div>
                <div className="ch-checkout__totals">
                  <p><span>{chPick(CH_CHECKOUT_COPY.subtotal, locale)}</span><b>{price(subtotal)}</b></p>
                  <p><span>{chPick(CH_CHECKOUT_COPY.shipping, locale)}</span><span>{shipping > 0 ? price(shipping) : chPick(CH_CHECKOUT_COPY.free, locale)}</span></p>
                  <p className="is-total"><span>{chPick(CH_CHECKOUT_COPY.total, locale)}</span><b>{price(total)}</b></p>
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChantillyCheckout;
