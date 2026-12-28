import React from "react";
import { Link, useLocation } from "react-router-dom";
import CheckoutForm from "../CheckoutForm";
import PaymentSection from "../PaymentSection";
import { useCartStore } from "../../store/useCartStore";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { buildStorefrontPath } from "../../utils/paths";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import { localizeCartItemName } from "./beyoursData";
import { ByIcon, ByPrice, useByLocale } from "./beyoursShared";
import "./beyours.css";

export const BeyoursCheckout: React.FC = () => {
  const location = useLocation();
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const { settings } = useStorefrontSettings();
  const currency = settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const items = useCartStore((state) => state.items);
  const href = (to: string) => buildStorefrontPath(location.pathname, to, location.search);
  const subtotal = useCartStore((state) => state.getSubtotal());

  const formLabels = {
    contactTitle: isAr ? "بيانات التواصل" : "Contact details",
    contactDescription: "",
    shippingTitle: isAr ? "عنوان التوصيل" : "Delivery address",
    shippingDescription: "",
    notesTitle: isAr ? "ملاحظات الطلب" : "Order notes",
    notesOptionalLabel: isAr ? "اختياري" : "Optional",
    notesDescription: isAr
      ? "أي تفاصيل إضافية تساعد المندوب في التوصيل."
      : "Anything else that helps the courier deliver your order.",
    fullNameLabel: isAr ? "الاسم بالكامل" : "Full name",
    fullNamePlaceholder: isAr ? "الاسم بالكامل" : "Full name",
    emailLabel: isAr ? "البريد الإلكتروني" : "Email address",
    emailPlaceholder: "example@email.com",
    phoneLabel: isAr ? "رقم الموبايل" : "Phone number",
    phonePlaceholder: "01xxxxxxxxx",
    addressLabel: isAr ? "العنوان" : "Address",
    addressPlaceholder: isAr ? "رقم المبنى والشارع" : "Building number and street",
    cityLabel: isAr ? "المدينة" : "City",
    cityPlaceholder: isAr ? "المدينة" : "City",
    governorateLabel: isAr ? "المحافظة" : "Governorate",
    governoratePlaceholder: isAr ? "اختاري المحافظة" : "Select governorate",
    notesPlaceholder: isAr
      ? "ملاحظات عن الطلب، أو تفاصيل تساعد المندوب."
      : "Order notes or delivery details.",
    showNotesSection: true,
  };

  const paymentLabels = {
    title: isAr ? "طريقة الدفع" : "Payment method",
    subtitle: isAr
      ? "اختاري طريقة الدفع المناسبة وأكملي الطلب بعد مراجعة الشحن والإجمالي."
      : "Choose how you'd like to pay, then review shipping and total before placing the order.",
    summaryTitle: isAr ? "ملخص الطلب" : "Order summary",
    summaryDescription: "",
    subtotalLabel: isAr ? "المجموع الفرعي" : "Subtotal",
    shippingLabel: isAr ? "الشحن" : "Shipping",
    totalLabel: isAr ? "الإجمالي" : "Total",
    confirmOrderText: isAr ? "تأكيد الطلب" : "Place order",
    processingText: isAr ? "جارٍ تأكيد الطلب…" : "Placing order…",
    shippingPromptText: isAr ? "اختاري المحافظة لحساب الشحن." : "Select your governorate to calculate shipping.",
    enterGovernorateText: isAr ? "اختاري المحافظة" : "Select governorate",
    securityText: isAr ? "دفع آمن ومشفّر" : "Secure encrypted checkout",
    codLabel: isAr ? "الدفع عند الاستلام" : "Cash on delivery",
    codDesc: isAr ? "ادفعي كاش عند وصول الطلب لباب البيت" : "Pay cash when your order arrives.",
    cardLabel: isAr ? "بطاقة بنكية / فيزا" : "Credit / debit card",
    cardDesc: isAr ? "دفع آمن عبر البطاقة البنكية" : "Secure card payment.",
    walletLabel: isAr ? "محفظة إلكترونية" : "Mobile wallet",
    walletDesc: isAr ? "تحويل آمن من محفظتك الإلكترونية" : "Secure wallet transfer.",
    payButtonPrefix: isAr ? "تأكيد الطلب" : "Place order",
    governorateRequiredText: isAr ? "اختاري المحافظة أولاً." : "Select your governorate first.",
    invalidEmailText: isAr ? "اكتبي بريداً إلكترونياً صحيحاً." : "Enter a valid email address.",
    invalidPhoneText: isAr ? "اكتبي رقم موبايل صحيح." : "Enter a valid phone number.",
    calculatingText: isAr ? "جاري حساب الشحن…" : "Calculating shipping…",
    noShippingChargeText: isAr ? "بدون رسوم شحن" : "No shipping charge",
    showSummaryCard: false,
    showHeaderBadge: false,
    showAssuranceCard: false,
    showNextStepsCard: false,
  };

  if (!items.length) {
    return (
      <div className="by-theme by-checkout" dir={isAr ? "rtl" : "ltr"}>
        <div className="by-checkout__empty">
          <h1 className="by-display">{isAr ? "سلة الطلب فارغة" : "Your bag is empty"}</h1>
          <p>{isAr ? "اختاري منتجاً من المتجر وارجعي لإتمام الطلب." : "Choose a piece from the shop and come back to check out."}</p>
          <Link className="by-btn by-btn--dark" to={href("/shop")}>{isAr ? "تسوّقي الآن" : "Shop now"}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="by-theme by-checkout" dir={isAr ? "rtl" : "ltr"}>
      <div className="by-checkout__hero">
        <div className="by-shell by-checkout__heroinner">
          <div>
            <span className="by-eyebrow">{isAr ? "خطوة أخيرة" : "FINAL STEP"}</span>
            <h1 className="by-display">{isAr ? "إتمام الطلب" : "CHECKOUT"}</h1>
          </div>
          <div className="by-checkout__secure">
            <ByIcon name="shield" size={18} />
            {isAr ? "دفع آمن ومشفّر" : "Secure encrypted checkout"}
          </div>
        </div>
      </div>

      <div className="by-shell by-checkout__grid">
        <div className="by-checkout__form">
          <section className="by-checkout__panel">
            <CheckoutForm settings={formLabels} />
          </section>
        </div>

        <aside className="by-checkout__aside">
          <section className="by-checkout__panel by-checkout__order">
            <h2>{isAr ? "طلبك" : "YOUR ORDER"}</h2>
            <div className="by-checkout__lines">
              {items.map((item) => (
                <div className="by-checkout__line" key={`${item.productId}-${item.id}`}>
                  <div className="by-checkout__lineimg">
                    {item.imageUrl ? <img src={item.imageUrl} alt={item.name} /> : <span />}
                  </div>
                  <div className="by-checkout__lineinfo">
                    <p>{localizeCartItemName(item, locale)}</p>
                    <span>{item.quantity} × <ByPrice amount={getCartItemPricing(item, items).effectiveUnitPrice} currency={currency} locale={locale} /></span>
                  </div>
                  <ByPrice amount={getCartItemPricing(item, items).lineSubtotal} currency={currency} locale={locale} />
                </div>
              ))}
            </div>

            <div className="by-checkout__totals">
              <div><span>{isAr ? "المجموع الفرعي" : "Subtotal"}</span><ByPrice amount={subtotal} currency={currency} locale={locale} /></div>
              <div><span>{isAr ? "الشحن" : "Shipping"}</span><span>{subtotal >= 1500 ? (isAr ? "مجاني" : "Free") : (isAr ? "يُحسب لاحقاً" : "Calculated next")}</span></div>
              <div className="is-total"><span>{isAr ? "الإجمالي" : "Total"}</span><ByPrice amount={subtotal} currency={currency} locale={locale} /></div>
            </div>

            <div className="by-checkout__assurances">
              <span><ByIcon name="truck" size={16} /> {isAr ? "شحن سريع" : "Fast delivery"}</span>
              <span><ByIcon name="check" size={16} /> {isAr ? "دفع عند الاستلام" : "Cash on delivery"}</span>
              <span><ByIcon name="recycle" size={16} /> {isAr ? "استبدال 14 يوماً" : "14-day returns"}</span>
            </div>

            <PaymentSection settings={paymentLabels} />
          </section>
          <Link className="by-checkout__back" to={href("/cart")}>
            <ByIcon name="arrowLeft" size={15} /> {isAr ? "العودة للسلة" : "Back to cart"}
          </Link>
        </aside>
      </div>
    </div>
  );
};

export default BeyoursCheckout;
