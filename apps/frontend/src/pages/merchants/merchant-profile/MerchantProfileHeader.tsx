import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeftIcon, PencilIcon } from "@heroicons/react/24/outline";

interface MerchantProfileHeaderProps {
  isDark: boolean;
  isEditMode: boolean;
  merchantName: string;
  merchantId: string;
  onBack: () => void;
}

export const MerchantProfileHeader: React.FC<MerchantProfileHeaderProps> = ({
  isDark,
  isEditMode,
  merchantName,
  merchantId,
  onBack,
}) => {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div>
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-2 mb-3 text-sm ${
            isDark ? "text-muted-foreground hover:text-white" : "text-foreground hover:text-foreground"
          }`}
        >
          <ArrowLeftIcon className="h-4 w-4" />
          العودة إلى قائمة التجار
        </button>
        <h1 className={`text-3xl font-bold ${isDark ? "text-white" : "text-foreground"}`}>
          {isEditMode ? "تعديل بيانات التاجر" : merchantName}
        </h1>
        <p className={`mt-2 ${isDark ? "text-muted-foreground" : "text-foreground"}`}>
          {isEditMode
            ? "حدّث بيانات التاجر وإعدادات الدروب شيبنج المرتبطة به."
            : "عرض بيانات التاجر والمنتجات المرتبطة به."}
        </p>
      </div>

      {!isEditMode && (
        <div className="flex flex-wrap gap-2">
          {[
            ["/orders", "الطلبات الموحدة"],
            ["/inventory", "المخزون الموحد"],
            ["/products", "المنتجات"],
          ].map(([to, label]) => (
            <Link
              key={to}
              to={to}
              className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-bold transition ${
                isDark
                  ? "bg-muted text-muted-foreground hover:bg-muted"
                  : "bg-white text-foreground shadow-sm hover:bg-muted"
              }`}
            >
              {label}
            </Link>
          ))}
          <Link
            to={`/merchants/${merchantId}/edit`}
            className="inline-flex items-center justify-center gap-2 bg-primary text-white px-4 py-2 rounded-lg hover:bg-primary transition"
          >
            <PencilIcon className="h-5 w-5" />
            تعديل
          </Link>
        </div>
      )}
    </div>
  );
};
