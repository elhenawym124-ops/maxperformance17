import React from "react";
import { useTranslation } from "react-i18next";
import { EducationPageHeader } from "../education-management/EducationPageHeader";
import { CouponsTab } from "../education-payments/CouponsTab";

const EducationCouponsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";

  return (
    <div
      className="w-full h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden font-sans"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="w-full max-w-[1600px] mx-auto p-3.5 sm:p-5 lg:p-6 pb-24 sm:pb-12 space-y-4 sm:space-y-5">
        <EducationPageHeader title={isEn ? "Discount codes" : "أكواد الخصم"} />
        <CouponsTab isEn={isEn} />
      </div>
    </div>
  );
};

export default EducationCouponsPage;
