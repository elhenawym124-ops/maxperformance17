/**
 * 🛒 Advantage+ Shopping Campaign
 *
 * صفحة إنشاء حملات التسوق الذكية من Facebook
 */

import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ShoppingBag,
  Sparkles,
  Globe,
  Coins,
  Target,
  Zap,
  CheckCircle,
  Loader2,
  ArrowRight,
  TrendingUp,
} from "lucide-react";
import { facebookAdsService } from "../../services/facebookAdsService";
import FacebookAdsModuleNav from "../../components/advertising/FacebookAdsModuleNav";

const AdvantagePlusShopping: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [catalogs, setCatalogs] = useState<any[]>([]);
  const [loadingCatalogs, setLoadingCatalogs] = useState(true);

  const [formData, setFormData] = useState({
    name: "",
    status: "PAUSED" as "ACTIVE" | "PAUSED",
    budgetType: "DAILY" as "DAILY" | "LIFETIME",
    budgetAmount: 500,
    catalogId: "",
    pixelId: "",
    countryTargeting: ["EG"],
    existingCustomerBudgetPercentage: 15,
  });

  const countries = [
    { code: "EG", name: "مصر", iso: "EG" },
    { code: "SA", name: "السعودية", iso: "SA" },
    { code: "AE", name: "الإمارات", iso: "AE" },
    { code: "KW", name: "الكويت", iso: "KW" },
    { code: "QA", name: "قطر", iso: "QA" },
    { code: "BH", name: "البحرين", iso: "BH" },
    { code: "OM", name: "عمان", iso: "OM" },
    { code: "JO", name: "الأردن", iso: "JO" },
    { code: "LB", name: "لبنان", iso: "LB" },
    { code: "MA", name: "المغرب", iso: "MA" },
  ];

  useEffect(() => {
    loadCatalogs();
  }, []);

  const loadCatalogs = async () => {
    try {
      setLoadingCatalogs(true);
      const data = await facebookAdsService.getCatalogs();
      setCatalogs(data);
    } catch (error) {
      console.error("Error loading catalogs:", error);
    } finally {
      setLoadingCatalogs(false);
    }
  };

  const toggleCountry = (code: string) => {
    setFormData((prev) => ({
      ...prev,
      countryTargeting: prev.countryTargeting.includes(code)
        ? prev.countryTargeting.filter((c) => c !== code)
        : [...prev.countryTargeting, code],
    }));
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error("يرجى إدخال اسم حملة Advantage+ Shopping");
      return;
    }

    if (!formData.pixelId.trim()) {
      toast.error("يرجى إدخال معرّف البيكسل (Pixel ID)");
      return;
    }

    if (formData.budgetAmount < 1) {
      toast.error("يرجى تحديد ميزانية صالحة أكبر من صفر");
      return;
    }

    if (formData.countryTargeting.length === 0) {
      toast.error("يرجى اختيار دولة واحدة على الأقل");
      return;
    }

    try {
      setLoading(true);
      const campaignPayload: any = {
        name: formData.name,
        status: formData.status,
        budgetType: formData.budgetType,
        budgetAmount: formData.budgetAmount,
        pixelId: formData.pixelId,
        countryTargeting: formData.countryTargeting,
        existingCustomerBudgetPercentage: formData.existingCustomerBudgetPercentage,
      };
      if (formData.catalogId) campaignPayload.catalogId = formData.catalogId;
      await facebookAdsService.createAdvantagePlusShoppingCampaign(
        campaignPayload,
      );

      toast.success("تم إنشاء حملة Advantage+ Shopping بنجاح");
      navigate("/advertising/facebook-ads");
    } catch (error: any) {
      console.error("Error creating campaign:", error);
      toast.error(error?.response?.data?.error || "فشل في إنشاء الحملة");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="p-4 sm:p-6 pb-24 space-y-6 min-h-screen bg-muted"
      dir="rtl"
    >
      <FacebookAdsModuleNav />
      {/* Header */}
      <div className="flex items-center justify-start gap-3">
        <button
          type="button"
          onClick={() => navigate("/advertising/facebook-ads")}
          aria-label="العودة إلى إدارة إعلانات Facebook"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-success" />
            حملة Advantage+ Shopping
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            حملات تسوق تعتمد تحسين Meta التلقائي لتحقيق أفضل النتائج
          </p>
        </div>
      </div>

      {/* Benefits */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-success/30 bg-success/10 p-4">
          <Sparkles className="w-7 h-7 text-success mb-2" />
          <h3 className="font-semibold text-foreground">
            تحسين تلقائي
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Meta Advantage+ يحسّن الإعلانات تلقائياً
          </p>
        </div>
        <div className="rounded-xl border border-primary/30 bg-primary/10 p-4">
          <Target className="w-7 h-7 text-primary mb-2" />
          <h3 className="font-semibold text-foreground">
            استهداف ذكي
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            يصل للعملاء الأكثر احتمالاً للشراء
          </p>
        </div>
        <div className="rounded-xl border border-primary/30 bg-primary/10 p-4">
          <TrendingUp className="w-7 h-7 text-primary mb-2" />
          <h3 className="font-semibold text-foreground">
            أداء أفضل
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            تكلفة أقل لكل عملية شراء
          </p>
        </div>
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4">
          <Zap className="w-7 h-7 text-warning mb-2" />
          <h3 className="font-semibold text-foreground">
            إعداد سريع
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            إعداد بسيط وسريع للحملة
          </p>
        </div>
      </div>

      {/* Main Form */}
      <div className="bg-card rounded-xl shadow-sm dark:shadow-gray-900/20 border border-border dark:border-border">
        {/* Campaign Name */}
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground mb-4">
            معلومات الحملة
          </h2>
          <div className="space-y-4">
            <div>
              <label
                htmlFor="advantage-plus-campaign-name"
                className="block text-sm font-medium text-foreground mb-1"
              >
                اسم الحملة *
              </label>
              <input
                id="advantage-plus-campaign-name"
                name="campaignName"
                type="text"
                autoComplete="off"
                value={formData.name}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="مثال: حملة التسوق الذكية - عروض الموسم"
                className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-success bg-card text-foreground placeholder-muted dark:placeholder-muted"
              />
            </div>

            <div>
              <label
                htmlFor="advantage-plus-pixel-id"
                className="block text-sm font-medium text-foreground mb-1"
              >
                معرف Facebook Pixel *
              </label>
              <input
                id="advantage-plus-pixel-id"
                name="pixelId"
                type="text"
                autoComplete="off"
                value={formData.pixelId}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, pixelId: e.target.value }))
                }
                placeholder="أدخل معرف الـ Pixel"
                className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-success bg-card text-foreground placeholder-muted dark:placeholder-muted"
              />
              <p className="text-xs text-muted-foreground mt-1">
                مطلوب لتتبع التحويلات والمبيعات
              </p>
            </div>

            <div>
              <label
                htmlFor="advantage-plus-catalog-id"
                className="block text-sm font-medium text-foreground mb-1"
              >
                كتالوج المنتجات
              </label>
              {loadingCatalogs ? (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  جاري التحميل...
                </div>
              ) : (
                <select
                  id="advantage-plus-catalog-id"
                  name="catalogId"
                  autoComplete="off"
                  value={formData.catalogId}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      catalogId: e.target.value,
                    }))
                  }
                  className="w-full px-4 py-2 border border-border rounded-lg focus:ring-2 focus:ring-success bg-card text-foreground"
                >
                  <option value="">بدون كتالوج (اختياري)</option>
                  {catalogs.map((catalog) => (
                    <option key={catalog.id} value={catalog.id}>
                      {catalog.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Budget */}
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Coins className="w-5 h-5 text-success" />
            الميزانية (ج.م)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                نوع الميزانية
              </label>
              <div className="flex gap-3">
                <button
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, budgetType: "DAILY" }))
                  }
                  className={`flex-1 p-3 rounded-lg border-2 transition-all ${
                    formData.budgetType === "DAILY"
                      ? "border-success dark:border-success bg-success/10 dark:bg-success/20 text-success dark:text-success"
                      : "border-border hover:border-border dark:hover:border-border bg-card text-foreground"
                  }`}
                >
                  <div className="font-medium">يومية</div>
                  <div className="text-xs text-muted-foreground">
                    إنفاق يومي ثابت
                  </div>
                </button>
                <button
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, budgetType: "LIFETIME" }))
                  }
                  className={`flex-1 p-3 rounded-lg border-2 transition-all ${
                    formData.budgetType === "LIFETIME"
                      ? "border-success dark:border-success bg-success/10 dark:bg-success/20 text-success dark:text-success"
                      : "border-border hover:border-border dark:hover:border-border bg-card text-foreground"
                  }`}
                >
                  <div className="font-medium">إجمالية</div>
                  <div className="text-xs text-muted-foreground">
                    لكامل مدة الحملة
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="advantage-plus-budget-amount"
                className="block text-sm font-medium text-foreground mb-2"
              >
                المبلغ ({formData.budgetType === "DAILY" ? "يومياً" : "إجمالي"})
                *
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  ج.م
                </span>
                <input
                  id="advantage-plus-budget-amount"
                  name="budgetAmount"
                  type="number"
                  autoComplete="off"
                  value={formData.budgetAmount}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      budgetAmount: Number(e.target.value),
                    }))
                  }
                  min={1}
                  className="w-full ps-4 pe-12 py-2 border border-border rounded-lg focus:ring-2 focus:ring-success bg-card text-foreground font-mono tabular-nums"
                />
              </div>
            </div>
          </div>
          {/* Existing Customer Budget Cap (Meta 2026 Rule) */}
          <div className="mt-5 rounded-xl border border-primary/25 bg-primary/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  سقف ميزانية العملاء الحاليين (Existing Customer Cap — 2026)
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  يمنع Meta من صرف أغلب الميزانية على عملائك القدامى — الموصى به 10% إلى 20% لضمان جلب عملاء جدد.
                </p>
              </div>
              <span className="rounded-lg bg-primary/15 px-2.5 py-1 font-mono text-xs font-bold text-primary" dir="ltr">
                {formData.existingCustomerBudgetPercentage}%
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[180px]">
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={5}
                  value={formData.existingCustomerBudgetPercentage}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      existingCustomerBudgetPercentage: Number(e.target.value),
                    }))
                  }
                  aria-label="سقف ميزانية العملاء الحاليين"
                  className="w-full accent-primary cursor-pointer"
                />
                <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-muted-foreground" dir="ltr">
                  <span>0%</span>
                  <span>25%</span>
                  <span>50%</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {[0, 10, 15, 20].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        existingCustomerBudgetPercentage: pct,
                      }))
                    }
                    className={`rounded-md border px-2 py-1 font-mono text-xs font-bold transition-colors cursor-pointer ${
                      formData.existingCustomerBudgetPercentage === pct
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted"
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Country Targeting */}
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Globe className="w-5 h-5 text-success dark:text-success" />
            الدول المستهدفة
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {countries.map((country) => {
              const isSelected = formData.countryTargeting.includes(
                country.code,
              );
              return (
                <button
                  key={country.code}
                  onClick={() => toggleCountry(country.code)}
                  className={`p-3 rounded-lg border-2 transition-all ${
                    isSelected
                      ? "border-success dark:border-success bg-success/10 dark:bg-success/20"
                      : "border-border hover:border-border dark:hover:border-border bg-card"
                  }`}
                >
                  <div className="mx-auto mb-1.5 inline-flex h-8 w-10 items-center justify-center rounded-md border border-border/70 bg-muted/60 font-mono text-xs font-bold text-foreground">
                    {country.iso}
                  </div>
                  <div
                    className={`text-sm font-medium ${isSelected ? "text-success dark:text-success" : "text-foreground"}`}
                  >
                    {country.name}
                  </div>
                  {isSelected && (
                    <CheckCircle className="w-4 h-4 text-success dark:text-success mx-auto mt-1" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status */}
        <div className="p-6 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground mb-4">
            حالة الحملة
          </h2>
          <div className="flex gap-3">
            <button
              onClick={() =>
                setFormData((prev) => ({ ...prev, status: "PAUSED" }))
              }
              className={`flex-1 p-4 rounded-lg border-2 transition-all ${
                formData.status === "PAUSED"
                  ? "border-warning dark:border-warning bg-warning/10 dark:bg-warning/20"
                  : "border-border hover:border-border dark:hover:border-border bg-card"
              }`}
            >
              <div className="font-medium text-foreground">
                متوقفة
              </div>
              <div className="text-sm text-muted-foreground">
                ستبدأ عند التفعيل يدوياً
              </div>
            </button>
            <button
              onClick={() =>
                setFormData((prev) => ({ ...prev, status: "ACTIVE" }))
              }
              className={`flex-1 p-4 rounded-lg border-2 transition-all ${
                formData.status === "ACTIVE"
                  ? "border-success dark:border-success bg-success/10 dark:bg-success/20"
                  : "border-border hover:border-border dark:hover:border-border bg-card"
              }`}
            >
              <div className="font-medium text-foreground">
                نشطة
              </div>
              <div className="text-sm text-muted-foreground">
                ستبدأ فوراً بعد الإنشاء
              </div>
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="p-5 sm:p-6 bg-muted/60 flex flex-wrap gap-3 justify-between items-center sm:ps-20">
          <button
            type="button"
            onClick={() => navigate("/advertising/facebook-ads")}
            className="px-6 py-2 text-foreground bg-card border border-border rounded-lg hover:bg-muted/80 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-6 py-2 text-white bg-success rounded-lg hover:opacity-90 disabled:opacity-50 flex items-center gap-2 font-semibold cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                جاري الإنشاء...
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                إنشاء الحملة
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdvantagePlusShopping;
