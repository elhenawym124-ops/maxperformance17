import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, MessageCircle, Sparkles } from "lucide-react";

export const OlPricing: React.FC = () => {
  return (
    <section id="pricing" className="py-20 relative">
      <div className="max-w-4xl mx-auto px-4 sm:px-6">
        <div className="ol-card p-8 sm:p-12 text-center relative overflow-hidden">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#013735]/5 text-[#013735] text-xs font-bold mb-5">
            <Sparkles className="w-3.5 h-3.5 text-[#02817d]" />
            <span>الخطوة التالية</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-bold text-[#013735] tracking-tight">
            ابدأ من ديمو قصير على شغل متجرك
          </h2>

          <p className="mt-4 text-sm sm:text-base text-[#4e6362] leading-relaxed max-w-2xl mx-auto">
            كل متجر ليه حجم عمليات مختلف. احجز ديمو مع فريق العمليات، ونراجع معاك
            دورة الطلب والتجهيز والتحصيل عندك، وبعدها نحدد اللي يناسب شغلك.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/auth/register"
              className="ol-btn-primary px-8 py-3.5 rounded-xl font-bold text-sm inline-flex items-center gap-2 shadow-md"
            >
              <span>ابدأ التجربة المجانية</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <a
              href="https://wa.me/201123087745?text=مرحباً،%20أريد%20حجز%20ديمو%20لمنصة%20MaxP"
              target="_blank"
              rel="noopener noreferrer"
              className="ol-btn-ghost px-7 py-3.5 rounded-xl font-bold text-sm inline-flex items-center gap-2"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              <span>احجز ديمو</span>
            </a>
          </div>

          <p className="mt-6 text-xs text-[#4e6362]">
            تفاصيل الاشتراك بتتبعت لك في عرض بعد الديمو، على حجم عملياتك.
          </p>
        </div>
      </div>
    </section>
  );
};
