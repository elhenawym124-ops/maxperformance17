import React from "react";
import { Store } from "lucide-react";

interface MerchantSegment {
  name: string;
  category: string;
  meta: string;
}

const MAXP_SEGMENTS: MerchantSegment[] = [
  { name: "أزياء وملابس جاهزة", category: "متاجر أونلاين", meta: "بيع أونلاين" },
  { name: "أحذية وجلود", category: "فروع ومتاجر", meta: "فروع + أونلاين" },
  { name: "إكسسوارات وحقائب", category: "متاجر أونلاين", meta: "شحن محافظات" },
  { name: "عبايات وملابس راقية", category: "واتساب ومتجر", meta: "تأكيد واتساب" },
  { name: "ملابس كاجوال", category: "متاجر أونلاين", meta: "بيع أونلاين" },
  { name: "فساتين وتفصيل", category: "حجز مسبق", meta: "حجز مسبق" },
  { name: "عطور ومستحضرات تجميل", category: "متاجر أونلاين", meta: "بيع أونلاين" },
  { name: "ديكور ومنزل", category: "فروع ومتاجر", meta: "فروع + أونلاين" },
];

export const OlMarquee: React.FC = () => {
  const tripleSegments = [...MAXP_SEGMENTS, ...MAXP_SEGMENTS, ...MAXP_SEGMENTS];

  return (
    <section className="py-12 border-y border-[#013735]/8 bg-[#ffffff]/60 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 text-center mb-6">
        <h3 className="text-sm sm:text-base font-semibold text-[#4e6362] tracking-wide">
          مصمم لقطاعات التجارة الإلكترونية في مصر والخليج
        </h3>
      </div>

      <div className="ol-marquee-mask overflow-hidden w-full py-2">
        <div className="ol-marquee-track">
          {tripleSegments.map((segment, idx) => (
            <div
              key={`${segment.name}-${idx}`}
              className="flex-shrink-0 flex items-center gap-3.5 px-5 py-3 rounded-2xl bg-white border border-[#013735]/10 shadow-[0_2px_8px_rgba(1,55,53,0.04)] hover:border-[#013735]/25 hover:shadow-md transition-all cursor-default"
            >
              <div className="w-10 h-10 rounded-xl bg-[#013735] text-[#3fffba] flex items-center justify-center font-bold text-sm shadow-sm flex-shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div className="text-right">
                <span className="font-bold text-xs text-[#013735] block leading-tight">
                  {segment.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#4e6362]">
                  <span>{segment.category}</span>
                  <span>•</span>
                  <span className="text-emerald-700 font-bold">{segment.meta}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
