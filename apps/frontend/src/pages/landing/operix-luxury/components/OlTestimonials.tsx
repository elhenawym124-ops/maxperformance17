import React from "react";
import { ChevronLeft, MessageCircle, Package, Truck, Wallet } from "lucide-react";

interface WorkflowStep {
  label: string;
  title: string;
  body: string;
  icon: React.ReactNode;
}

const WORKFLOW: WorkflowStep[] = [
  {
    label: "تأكيد",
    title: "الطلب يتأكد قبل ما يتجهّز",
    body:
      "رسالة واتساب تفاعلية تراجع المقاس واللون والعنوان مع العميل، والطلب مايتجهّزش قبل ردّه.",
    icon: <MessageCircle className="w-5 h-5 text-[#3fffba]" />,
  },
  {
    label: "تجهيز",
    title: "الشحنة تخرج من مخزنها الصح",
    body:
      "الطلب المؤكد بيتحجز له الصنف فوراً، والبوالص بتتطبع مع بقية طلبات اليوم وتتوزّع على المناديب.",
    icon: <Package className="w-5 h-5 text-[#3fffba]" />,
  },
  {
    label: "مزامنة",
    title: "الفرع والمتجر على نفس الرصيد",
    body:
      "أي قطعة بتتباع في كاشير الفرع بتتخصم من المتجر الإلكتروني في نفس اللحظة، فمفيش بيع على رصيد نافد.",
    icon: <Truck className="w-5 h-5 text-[#3fffba]" />,
  },
  {
    label: "تحصيل",
    title: "كشف شركة الشحن يتقابل مع الخزينة",
    body:
      "كشف التحصيل بيتقابل مع الشحنات المسلّمة، والفروقات بتظهر قبل إقفال الحساب بدل ما تتلخبط في شيتات.",
    icon: <Wallet className="w-5 h-5 text-[#3fffba]" />,
  },
];

export const OlTestimonials: React.FC = () => {
  return (
    <section className="py-24 bg-[#ffffff]/80 border-t border-[#013735]/8 relative">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Header (Exact Operix Cadence) */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#013735] tracking-tight leading-tight">
            مسار واحد من أول رسالة لحد الخزينة
          </h2>
          <p className="mt-4 text-base sm:text-lg text-[#4e6362] font-normal">
            خطوات مترابطة جوّه نفس النظام — كل خطوة بتغذّي اللي بعدها بدون شيتات
            ولا أدوات منفصلة.
          </p>
        </div>

        {/* Workflow 2-Column Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {WORKFLOW.map((step) => (
            <div
              key={step.label}
              className="p-8 sm:p-10 rounded-3xl bg-white border border-[#013735]/10 shadow-[0_4px_24px_rgba(1,55,53,0.05)] hover:shadow-[0_16px_40px_rgba(1,55,53,0.09)] hover:border-[#013735]/25 transition-all duration-300 flex flex-col justify-between relative overflow-hidden group bg-cover bg-center"
              style={{ backgroundImage: "url('/operix-assets/testimonial-card-bg.webp')" }}
            >
              <div className="relative z-10">
                {/* Step Icon & Label */}
                <div className="flex items-center justify-between mb-6">
                  <span className="text-xs px-3 py-1 rounded-full bg-[#013735] text-[#3fffba] font-bold shadow-sm">
                    {step.label}
                  </span>
                  <div className="w-10 h-10 rounded-xl bg-[#013735] flex items-center justify-center shadow-sm">
                    {step.icon}
                  </div>
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-[#013735] mb-4 leading-snug">
                  {step.title}
                </h3>

                <p className="text-sm sm:text-base text-[#4e6362] leading-relaxed mb-2 font-normal">
                  {step.body}
                </p>
              </div>

              {/* Footer */}
              <div className="pt-5 border-t border-[#013735]/8 flex items-center justify-between relative z-10">
                <span className="text-xs text-[#4e6362]">
                  ضمن دورة الطلب داخل MaxP
                </span>
                <div className="w-10 h-10 rounded-xl bg-[#013735]/5 text-[#013735] font-bold text-sm flex items-center justify-center flex-shrink-0">
                  <ChevronLeft className="w-4 h-4" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-[#4e6362]">
          مش بننشر أسماء عملاء ولا أرقام أداء غير موثقة.
        </p>
      </div>
    </section>
  );
};
