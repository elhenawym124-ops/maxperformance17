import React from "react";
import { useCompanyBranding } from "../../hooks/useCompanyBranding";
import ModernLogin from "./ModernLogin";

/** Shipping clients have ordinary accounts, so this is the regular sign-in under the client portal's name. */
const ClientLoginPage: React.FC = () => {
  const branding = useCompanyBranding();

  return (
    <ModernLogin
      portal={{
        title: "بوابة العميل",
        description: "أدخل البريد الإلكتروني وكلمة المرور المسلّمين لك من شركة الشحن.",
        eyebrow: "دخول عملاء الشحن",
        visualBadge: "بوابة العميل",
        visualTitle: "شحناتك وتسوياتك",
        visualDescription: "تابع شحناتك، اطلب استلامًا جديدًا، وراجع تسوياتك من مكان واحد.",
        companyLogo: branding.logo,
        companyName: branding.name || null,
        companyAccent: branding.accent || undefined,
      }}
    />
  );
};

export default ClientLoginPage;
