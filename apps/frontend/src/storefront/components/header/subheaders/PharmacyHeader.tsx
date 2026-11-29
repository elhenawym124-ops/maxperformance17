import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, ShoppingBag, Phone, FileText, ShieldCheck, Heart, Sparkles } from "lucide-react";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";
import { useCartStore } from "../../../store/useCartStore";
import { formatStorefrontCurrency } from "../../../utils/currency";
import { buildStorefrontPath } from "../../../utils/paths";

export const PharmacyHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    brandName,
    logoUrl,
    logoWidth,
    pathname,
    search,
    navigation,
    announcementText,
    announcementLinkTo,
    announcementLinkText,
    currency,
  } = controller;

  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const items = useCartStore((s) => s.items);
  const cartCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  const toPath = (target: string) => buildStorefrontPath(pathname, target, search);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      navigate(toPath(`/shop?search=${encodeURIComponent(searchTerm.trim())}`));
    }
  };

  const categories = [
    { label: "كل الأدوية", to: "/shop" },
    { label: "فيتامينات ومكملات", to: "/shop?category=vitamins" },
    { label: "عناية بالبشرة", to: "/shop?category=skincare" },
    { label: "أم وطفل", to: "/shop?category=baby" },
    { label: "أجهزة طبية", to: "/shop?category=devices" },
    { label: "عروض الأسبوع", to: "/sale", isHot: true },
    { label: "تواصل مع الصيدلي", to: "/contact" },
  ];

  const effectiveNav = navigation && navigation.length > 0 ? navigation : categories;

  return (
    <header className="sticky top-0 z-50 w-full bg-white shadow-xs" dir="rtl">
      {/* 1. Top Medical Utility Bar */}
      <div className="bg-emerald-900 text-white text-[12px] py-1.5 px-4 font-medium transition-colors">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 bg-emerald-800/80 px-2 py-0.5 rounded-full text-[11px] font-bold text-emerald-200">
              <ShieldCheck size={12} className="text-emerald-400" />
              مرخص طبياً
            </span>
            <span className="hidden sm:inline">
              {announcementText || "توصيل ٢٤ ساعة لجميع المحافظات · فحص الدواء قبل الاستلام · صيدلي متاح للاستشارة"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={toPath("/contact")}
              className="inline-flex items-center gap-1 text-emerald-200 hover:text-white transition-colors"
            >
              <FileText size={12} />
              <span>ارفع الروشتة على واتساب</span>
            </Link>
            <span className="text-emerald-700">|</span>
            <span className="inline-flex items-center gap-1 text-emerald-100">
              <Phone size={11} />
              <span dir="ltr">01270388115</span>
            </span>
          </div>
        </div>
      </div>

      {/* 2. Main Brand & Search Band */}
      <div className="border-b border-emerald-100/80 bg-white py-3.5 px-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 md:gap-8">
          {/* Brand / Logo */}
          <StorefrontHomeLink pathname={pathname} search={search} className="flex items-center gap-2.5 shrink-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={brandName || "Pharmacy"}
                style={{ width: logoWidth ? `${logoWidth}px` : "140px" }}
                className="max-h-12 object-contain"
              />
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white font-black text-xl shadow-sm">
                  +
                </div>
                <div>
                  <span className="block text-xl font-black text-emerald-950 tracking-tight leading-none">
                    {brandName || "صيدلية السلامة"}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-600 tracking-wider">
                    PHARMACY & WELLNESS
                  </span>
                </div>
              </div>
            )}
          </StorefrontHomeLink>

          {/* Expansive Search Bar */}
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-2xl relative hidden md:block">
            <div className="relative flex items-center">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ابحث بالاسم التجاري، المادة الفعالة، الفيتامينات، أو مستلزمات الأطفال..."
                className="w-full bg-slate-50 border border-emerald-200/90 rounded-full py-2.5 pe-4 ps-11 text-xs md:text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 transition-all shadow-inner"
              />
              <Search
                size={16}
                className="absolute start-4 text-emerald-600 pointer-events-none"
              />
              <button
                type="submit"
                className="absolute end-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm active:scale-95"
              >
                بحث
              </button>
            </div>
          </form>

          {/* Actions: Rx Consultation + Cart */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={toPath("/contact")}
              className="hidden lg:inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors"
            >
              <Sparkles size={14} className="text-emerald-600" />
              <span>طلب روشتة</span>
            </Link>

            <Link
              to={toPath("/cart")}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl shadow-xs transition-all active:scale-95"
            >
              <div className="relative">
                <ShoppingBag size={18} />
                {cartCount > 0 && (
                  <span className="absolute -top-1.5 -end-1.5 bg-rose-600 text-white rounded-full w-4 h-4 text-[10px] font-black flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </div>
              <div className="hidden sm:block text-start leading-tight">
                <span className="block text-[10px] text-emerald-100 font-medium">السلة</span>
                <span className="block text-xs font-extrabold">{formatStorefrontCurrency(cartTotal, currency || "EGP")}</span>
              </div>
            </Link>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div className="mt-2.5 md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث عن دواء أو فيتامين..."
              className="w-full bg-slate-50 border border-emerald-200 rounded-full py-2 pe-3 ps-9 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-emerald-500"
            />
            <Search size={14} className="absolute start-3 top-2.5 text-emerald-600" />
          </form>
        </div>
      </div>

      {/* 3. Category Navigation Strip */}
      <nav className="bg-emerald-50/70 border-b border-emerald-100 px-4 overflow-x-auto [scrollbar-width:none]">
        <div className="max-w-7xl mx-auto flex items-center gap-1 md:gap-3 py-1.5">
          {effectiveNav.map((link, idx) => {
            const isSale = link.to?.includes("sale") || link.label?.includes("عروض");
            return (
              <Link
                key={idx}
                to={toPath(link.to || "/shop")}
                className={`shrink-0 px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  isSale
                    ? "bg-rose-100 text-rose-700 hover:bg-rose-200"
                    : "text-emerald-950 hover:bg-emerald-100/80 hover:text-emerald-800"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
};

export default PharmacyHeader;
