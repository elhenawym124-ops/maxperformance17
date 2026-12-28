import React from "react";
import { Link, useLocation } from "react-router-dom";
import CheckoutForm from "../CheckoutForm";
import PaymentSection from "../PaymentSection";
import { useCartStore } from "../../store/useCartStore";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontLocale } from "../../i18n/useStorefrontLocale";
import { buildStorefrontPath } from "../../utils/paths";
import { formatStorefrontCurrency } from "../../utils/currency";
import { getCartItemPricing } from "../../utils/cartQuantityOffers";
import "./kadence.css";

export const KadenceCheckout: React.FC = () => {
  const location = useLocation();
  const { settings } = useStorefrontSettings();
  const { locale } = useStorefrontLocale("ar");
  const isAr = locale !== "en";
  const items = useCartStore((state) => state.items);
  const currency =
    settings?.storefront?.settings?.currency || settings?.company?.currency || "EGP";
  const href = (route: string) => buildStorefrontPath(location.pathname, route, location.search);

  const formLabels = {
    contactTitle: isAr ? "بيانات التواصل" : "Contact details",
    contactDescription: "",
    shippingTitle: isAr ? "عنوان التوصيل" : "Delivery address",
    shippingDescription: "",
    notesTitle: isAr ? "ملاحظات الطلب" : "Order notes",
    notesOptionalLabel: isAr ? "اختياري" : "Optional",
    notesDescription: "",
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
    governoratePlaceholder: isAr ? "اختر المحافظة" : "Select governorate",
    notesPlaceholder: isAr
      ? "ملاحظات عن الطلب، أو تفاصيل تساعد المندوب."
      : "Order notes or delivery details.",
    showNotesSection: true,
  };

  const paymentLabels = {
    title: "",
    subtitle: "",
    summaryTitle: isAr ? "ملخص الطلب" : "Order summary",
    summaryDescription: "",
    subtotalLabel: isAr ? "المجموع الفرعي" : "Subtotal",
    shippingLabel: isAr ? "الشحن" : "Shipping",
    totalLabel: isAr ? "الإجمالي" : "Total",
    confirmOrderText: isAr ? "تأكيد الطلب" : "Place order",
    processingText: isAr ? "جاري تأكيد الطلب…" : "Placing order…",
    shippingPromptText: isAr ? "اختر المحافظة لحساب الشحن." : "Select your governorate to calculate shipping.",
    enterGovernorateText: isAr ? "اختر المحافظة" : "Select governorate",
    showAssuranceCard: false,
    showNextStepsCard: false,
  };

  if (!items.length) {
    return (
      <div className="kd-theme kd-checkout" dir={isAr ? "rtl" : "ltr"}>
        <div className="kd-container kd-checkout__empty">
          <h1>{isAr ? "سلة الشراء فاضية" : "Your bag is empty"}</h1>
          <p>{isAr ? "اختار قطعة من المتجر وارجع هنا لإتمام الطلب." : "Choose a piece from the shop and come back to check out."}</p>
          <Link className="kd-btn kd-btn--gold" to={href("/shop")}>
            {isAr ? "تسوق الآن" : "Shop now"}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="kd-theme kd-checkout" dir={isAr ? "rtl" : "ltr"}>
      <div className="kd-container kd-checkout__grid">
        <div className="kd-checkout__form">
          <CheckoutForm settings={formLabels} />
        </div>

        <aside className="kd-checkout__aside">
          <section className="kd-checkout__order">
            <h2>{isAr ? "طلبك" : "Your order"}</h2>
            <div className="kd-checkout__lines">
              {items.map((item) => (
                <div className="kd-checkout__line" key={`${item.productId}-${item.id}`}>
                  {item.imageUrl ? <img src={item.imageUrl} alt={item.name} /> : <span className="kd-checkout__line-placeholder" />}
                  <div className="kd-checkout__line-info">
                    <p>{item.name}</p>
                    <span>
                      {item.quantity} × {formatStorefrontCurrency(getCartItemPricing(item, items).effectiveUnitPrice, currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <PaymentSection settings={paymentLabels} />
        </aside>
      </div>
    </div>
  );
};

export default KadenceCheckout;
