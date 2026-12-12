import React from "react";
import { Store } from "lucide-react";

const SECTORS: string[] = [
  "أزياء وملابس",
  "أحذية وجلود",
  "إكسسوارات وحقائب",
  "عبايات وملابس محتشمة",
  "منزل وديكور",
  "عطور ومستحضرات تجميل",
  "إلكترونيات",
  "مكملات غذائية",
];

export const OlMarquee: React.FC = () => {
  const tripleSectors = [...SECTORS, ...SECTORS, ...SECTORS];

  return (
    <section className="py-12 border-y border-[#013735]/8 bg-[#ffffff]/60 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 text-center mb-6">
        <h3 className="text-sm sm:text-base font-semibold text-[#4e6362] tracking-wide">
          مصمم لقطاعات التجارة الإلكترونية في مصر والخليج
        </h3>
      </div>

      <div className="ol-marquee-mask overflow-hidden w-full py-2">
        <div className="ol-marquee-track">
          {tripleSectors.map((sector, idx) => (
            <div
              key={`${sector}-${idx}`}
              className="flex-shrink-0 flex items-center gap-3.5 px-5 py-3 rounded-2xl bg-white border border-[#013735]/10 shadow-[0_2px_8px_rgba(1,55,53,0.04)] hover:border-[#013735]/25 hover:shadow-md transition-all cursor-default"
            >
              <div className="w-10 h-10 rounded-xl bg-[#013735] text-[#3fffba] flex items-center justify-center shadow-sm flex-shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <span className="font-bold text-xs text-[#013735] leading-tight">
                {sector}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
