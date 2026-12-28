import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useCartStore } from "../../store/useCartStore";
import { CheckoutForm } from "../CheckoutForm";
import { PaymentSection } from "../PaymentSection";
import { useOrderSummaryController } from "../order-summary/useOrderSummaryController";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { OceanwpStorePageHeader } from "./OceanwpStorePageHeader";
import { OWS_COPY, type OwsLocale } from "./oceanwpStoreData";
import { formatOwsPrice, useOwsCatalog } from "./oceanwpStoreHelpers";
import "./oceanwp-store.css";
import "./oceanwp-store.extra.css";

export const OceanwpStoreCheckout: React.FC = () => {
  const location = useLocation();
  const { items } = useCartStore();
  const { isPreview, locale, currency } = useOwsCatalog();
  const copy = OWS_COPY[locale as OwsLocale];
  const summary = useOrderSummaryController({
    section: { variant: "standard" },
    settings: {
      title: copy.checkout.yourOrder,
      hideCheckoutButton: true,
      showCouponField: true,
      showFreeShippingProgress: false,
      showLineItems: true,
      lineItemsEditable: false,
      showAssuranceCard: false,
      showNextSteps: false,
      showTrustRow: false,
      subtotalLabel: copy.checkout.subtotal,
      shippingLabel: copy.checkout.shipping,
      totalLabel: copy.checkout.total,
      checkoutButtonText: copy.checkout.placeOrder,
      headerBadge: "",
    },
  });
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);
  const priceLabel = (value: number) => formatOwsPrice(value, currency, isPreview);
  const subtotal = Number(summary.subtotal) || 0;
  const shipping = Number(summary.effectiveShipping) || 0;
  const total = Number(summary.estimatedTotal) || subtotal + shipping;

  const checkoutFormSettings = {
    title: copy.checkout.billing,
    subtitle: "",
    contactTitle: copy.checkout.billing,
    contactDescription: "",
    shippingTitle: copy.checkout.shippingTitle,
    shippingDescription: "",
    notesTitle: copy.checkout.notesTitle,
    notesDescription: "",
    notesOptionalLabel: copy.checkout.notesOptional,
    fullNameLabel: copy.checkout.fullName,
    fullNamePlaceholder: locale === "ar" ? "الاسم بالكامل" : "Full name",
    emailLabel: copy.checkout.email,
    emailPlaceholder: "name@example.com",
    phoneLabel: copy.checkout.phone,
    phonePlaceholder: "01xxxxxxxxx",
    addressLabel: copy.checkout.address,
    addressPlaceholder: locale === "ar" ? "رقم المنزل واسم الشارع" : "House number and street name",
    cityLabel: copy.checkout.city,
    cityPlaceholder: locale === "ar" ? "المدينة" : "Town / City",
    governorateLabel: copy.checkout.governorate,
    governoratePlaceholder: locale === "ar" ? "اختر المحافظة" : "Select a governorate",
    notesPlaceholder: copy.checkout.notesPlaceholder,
    showNotesSection: true,
    assuranceBadge: "",
    assuranceTitle: "",
    assuranceItems: [],
  };

  return (
    <div className="ows-theme ows-checkout-page" dir={locale === "ar" ? "rtl" : "ltr"}>
      <OceanwpStorePageHeader
        title={copy.checkout.title}
        home={copy.checkout.home}
        trail={[
          { label: copy.checkout.cart, to: "/cart" },
          { label: copy.checkout.checkout },
        ]}
        href={href}
      />

      <div className="page-body">
        <div className="container">
          {items.length === 0 ? (
            <div className="ows-checkout-empty">
              <div className="notice empty-cart">
                <span>{copy.checkout.cartEmpty}</span>
              </div>
              <Link className="btn" to={href("/shop")}>{copy.cart.continueShopping}</Link>
            </div>
          ) : (
            <div className="checkout-layout ows-checkout-layout">
              <div className="ows-checkout-main">
                <div className="ows-checkout-form">
                  <CheckoutForm
                    section={{ variant: "standard" }}
                    settings={checkoutFormSettings}
                  />
                </div>
                <div className="ows-checkout-payment">
                  <PaymentSection
                    section={{ variant: "standard" }}
                    settings={{
                      title: copy.checkout.payment,
                      subtitle: "",
                      showSummaryCard: false,
                      showHeaderBadge: false,
                      showAssuranceCard: false,
                      showNextSteps: false,
                      confirmOrderText: copy.checkout.placeOrder,
                      payButtonPrefix: copy.checkout.placeOrder,
                      codLabel: locale === "ar" ? "الدفع عند الاستلام" : "Cash on delivery",
                      codDesc: locale === "ar" ? "ادفع عند استلام طلبك." : "Pay when your order arrives.",
                      cardLabel: locale === "ar" ? "بطاقة ائتمان" : "Credit card",
                      cardDesc: locale === "ar" ? "دفع آمن عبر البطاقة." : "Secure card payment.",
                    }}
                  />
                </div>
              </div>

              <aside className="ows-checkout-summary">
                <div className="order-review">
                  <h2>{copy.checkout.yourOrder}</h2>
                  {summary.items.length ? (
                    <div className="ows-checkout-items">
                      {summary.items.map((item) => (
                        <div className="ows-checkout-item" key={item.id}>
                          <span className="ows-checkout-item__name">
                            {item.name} <strong>× {item.quantity}</strong>
                          </span>
                          <span>{priceLabel(getCartItemPricing(item, summary.items).lineSubtotal)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="ows-checkout-empty-text">{copy.checkout.cartEmpty}</p>
                  )}
                  <div className="totals-row">
                    <span>{copy.checkout.subtotal}</span>
                    <strong>{priceLabel(subtotal)}</strong>
                  </div>
                  <div className="totals-row">
                    <span>{copy.checkout.shipping}</span>
                    <span>{shipping > 0 ? priceLabel(shipping) : copy.checkout.free}</span>
                  </div>
                  <div className="totals-row totals-row--total">
                    <span>{copy.checkout.total}</span>
                    <strong>{priceLabel(total)}</strong>
                  </div>
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OceanwpStoreCheckout;
