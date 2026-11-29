import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, ShoppingCart, MapPin, Clock, Phone, Sparkles, ChevronDown, Percent } from "lucide-react";
import { StorefrontHomeLink } from "../storefrontHeaderHelpers";
import type { StorefrontHeaderController } from "../storefrontHeaderTypes";
import { useCartStore } from "../../../store/useCartStore";
import { formatStorefrontCurrency } from "../../../utils/currency";
import { buildStorefrontPath } from "../../../utils/paths";

export const GroceryHeader: React.FC<{ controller: StorefrontHeaderController }> = ({ controller }) => {
  const {
    theme,
    brandName,
    logoUrl,
    logoWidth,
    pathname,
    search,
    navigation,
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

  const departments = [
    { label: "ألبان وأجبان", to: "/shop?category=dairy" },
    { label: "خضار وفاكهة طازجة", to: "/shop?category=produce" },
    { label: "مؤن وزيوت المطبخ", to: "/shop?category=pantry" },
    { label: "مخبوزات وفطور", to: "/shop?category=bakery" },
    { label: "مشروبات وشاي وقهوة", to: "/shop?category=beverages" },
    { label: "عروض التوفير الأسبوعية", to: "/sale", isHot: true },
  ];

  const effectiveNav = navigation && navigation.length > 0 ? navigation : departments;

  return (
    <header className="sticky top-0 z-50 w-full bg-white shadow-xs" dir="rtl">
      {/* Top Utility Bar */}
      <div className="bg-emerald-900 text-emerald-100 text-xs py-1.5 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1 font-medium">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              توصيل طازج وسريع خلال 45 دقيقة لباب بيتك
            </span>
            <span className="hidden md:inline-block text-emerald-300/60">|</span>
            <span className="hidden md:flex items-center gap-1 text-emerald-200">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              خدمة التوصيل تغطي القاهرة والجيزة والإسكندرية
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={toPath("/contact")}
              className="flex items-center gap-1 hover:text-white transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span>خدمة العملاء: 19800</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Main Bar */}
      <div className="border-b border-emerald-100/80 px-4 sm:px-6 py-3 bg-white">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          {/* Logo & Brand */}
          <div className="flex items-center gap-4 shrink-0">
            <StorefrontHomeLink
              pathname={pathname}
              search={search}
              className="flex items-center gap-2.5"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={brandName || "سوبرماركت"}
                  style={{ width: `${logoWidth || 130}px` }}
                  className="h-auto max-h-12 object-contain"
                />
              ) : (
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white font-black text-xl shadow-xs">
                    🛒
                  </div>
                  <div className="flex flex-col text-right">
                    <span className="font-extrabold text-emerald-950 text-lg leading-tight tracking-tight">
                      {brandName || "بقالة BAQALA"}
                    </span>
                    <span className="text-[11px] text-emerald-700 font-medium">سوبرماركت طازج</span>
                  </div>
                </div>
              )}
            </StorefrontHomeLink>
          </div>

          {/* Supermarket Search */}
          <div className="flex-1 max-w-2xl mx-auto hidden sm:block">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ابحث عن ألبان، خضار طازج، أرز، زيت، عروض السوبرماركت..."
                className="w-full bg-emerald-50/60 border border-emerald-200 focus:border-emerald-600 focus:bg-white text-neutral-800 text-sm rounded-full py-2.5 ps-4 pe-12 transition-all outline-hidden focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="submit"
                aria-label="بحث"
                className="absolute end-1.5 p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full transition-colors cursor-pointer shadow-xs"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Cart & Quick Actions */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={toPath("/cart")}
              className="flex items-center gap-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 px-3.5 py-2 rounded-xl transition-all cursor-pointer shadow-2xs group"
            >
              <div className="relative">
                <ShoppingCart className="w-5 h-5 text-emerald-700 group-hover:scale-105 transition-transform" />
                {cartCount > 0 && (
                  <span className="absolute -top-2 -end-2 bg-emerald-600 text-white font-bold text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </div>
              <div className="hidden lg:flex flex-col text-start leading-tight">
                <span className="text-[10px] text-emerald-700/80 font-medium">سلة المشتريات</span>
                <span className="text-xs font-bold text-emerald-950">
                  {cartTotal > 0 ? formatStorefrontCurrency(cartTotal, currency) : "0 ج.م"}
                </span>
              </div>
            </Link>
          </div>
        </div>
      </div>

      {/* Supermarket Nav Bar */}
      <nav className="bg-emerald-700 text-white px-4 sm:px-6 shadow-xs">
        <div className="max-w-7xl mx-auto flex items-center gap-1 overflow-x-auto no-scrollbar py-1">
          <Link
            to={toPath("/collections")}
            className="flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0 transition-colors"
          >
            <span>جميع الأقسام</span>
            <ChevronDown className="w-3.5 h-3.5 text-emerald-300" />
          </Link>

          {effectiveNav.map((item, idx) => {
            const isHot = (item as any).isHot;
            return (
              <Link
                key={idx}
                to={toPath(item.to)}
                className={`text-xs font-medium px-3 py-2 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1 shrink-0 ${
                  isHot
                    ? "bg-amber-400 text-amber-950 font-bold hover:bg-amber-300 shadow-2xs"
                    : "text-emerald-50 hover:bg-emerald-600/80 hover:text-white"
                }`}
              >
                {isHot && <Percent className="w-3 h-3 text-amber-900" />}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
};

export default GroceryHeader;
