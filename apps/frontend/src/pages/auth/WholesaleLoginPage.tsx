import React from "react";
import CustomerRegister from "./CustomerRegister";

/** Distributors are customers of the company: same phone sign-in, landing on their wholesale orders. */
const WholesaleLoginPage: React.FC = () => (
  <CustomerRegister
    redirectTo="/wholesale-portal/orders"
    portal={{
      title: "بوابة الموزع",
      description: "أدخل رقم هاتفك المسجّل لدى الشركة.",
      eyebrow: "دخول الموزعين",
      visualBadge: "بوابة الموزع",
      visualTitle: "طلباتك وأسعارك",
      visualDescription: "اطلب بأسعار الجملة، وتابع طلباتك وكشف حسابك من مكان واحد.",
    }}
  />
);

export default WholesaleLoginPage;
