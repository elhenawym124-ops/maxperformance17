import React from "react";
import { Sparkles, ShieldAlert, Layers } from "lucide-react";
import type { FormData } from "../../types";

interface CreativeAdvantageEnhancementsSectionProps {
  formData: FormData;
  handleChange: (field: keyof FormData, value: any) => void;
  isEn: boolean;
}

interface AiFeatureToggle {
  field: keyof FormData;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
  videoOnly?: boolean;
  imageOnly?: boolean;
}

const META_AI_FEATURES: AiFeatureToggle[] = [
  {
    field: "textGeneration",
    labelAr: "توليد نسخ إعلانية بـ AI",
    labelEn: "AI Text Generation",
    descAr: "اقتراح وتوليد بدائل نصوص وعناوين مخصصة لكل عميل",
    descEn: "Generate personalized primary text & headline variations",
  },
  {
    field: "textOptimizations",
    labelAr: "تحسين النصوص تلقائياً",
    labelEn: "Text Optimizations",
    descAr: "تبديل أماكن العنوان والنص الأساسي لرفع نسبة النقر",
    descEn: "Dynamically swap text fields to maximize CTR",
  },
  {
    field: "expandImage",
    labelAr: "توسيع الصورة لـ Reels 9:16",
    labelEn: "Generative Expand (9:16)",
    descAr: "توسيع خلفية الصورة بالـ AI لتملأ Stories وReels بلا قص",
    descEn: "AI-expand image background for full-screen 9:16 Reels/Stories",
    imageOnly: true,
  },
  {
    field: "visualTouchups",
    labelAr: "تحسين الإضاءة والألوان",
    labelEn: "Visual Touchups",
    descAr: "ضبط السطوع والتباين تلقائياً حسب شاشة المستخدم",
    descEn: "Auto-adjust brightness, contrast & aspect ratio per user",
  },
  {
    field: "relevantComments",
    labelAr: "إبراز التعليقات الإيجابية",
    labelEn: "Relevant Comments",
    descAr: "عرض أفضل تعليق إيجابي أسفل الإعلان لزيادة الثقة",
    descEn: "Surface most relevant positive comment as social proof",
  },
  {
    field: "imageTemplates",
    labelAr: "قوالب وعناوين ذكية",
    labelEn: "Image Templates",
    descAr: "إضافة إطارات أو شرائط عنوان متناسقة فوق الصورة",
    descEn: "Apply adaptive overlay templates to image assets",
    imageOnly: true,
  },
  {
    field: "videoHighlight",
    labelAr: "قص أفضل لقطات الفيديو",
    labelEn: "Video Highlights",
    descAr: "تركيز بداية الفيديو على أقوى 3 ثوانٍ لرفع Thumb-Stop",
    descEn: "Auto-surface best moments to improve 3s thumb-stop rate",
    videoOnly: true,
  },
  {
    field: "musicEnhancement",
    labelAr: "موسيقى تلقائية للفيديو",
    labelEn: "Adaptive Music",
    descAr: "إضافة خلفية موسيقية مرخّصة متناغمة مع Reels",
    descEn: "Add licensed adaptive background music for Reels",
    videoOnly: true,
  },
  {
    field: "priceOverlay",
    labelAr: "إظهار السعر والخصم",
    labelEn: "Price & Promo Overlay",
    descAr: "عرض السعر أو نسبة الخصم فوق صور منتجات الكتالوج",
    descEn: "Display product price or discount badge on catalog ads",
  },
];

export const CreativeAdvantageEnhancementsSection: React.FC<
  CreativeAdvantageEnhancementsSectionProps
> = ({ formData, handleChange, isEn }) => {
  const isExistingPost = formData.creativeType === "EXISTING_POST";
  const isVideo = formData.creativeType === "SINGLE_VIDEO";
  const isImage =
    formData.creativeType === "SINGLE_IMAGE" ||
    formData.creativeType === "CAROUSEL" ||
    formData.creativeType === "FLEXIBLE";

  const visibleFeatures = META_AI_FEATURES.filter((feat) => {
    if (feat.videoOnly && !isVideo && formData.creativeType !== "FLEXIBLE") return false;
    if (feat.imageOnly && !isImage) return false;
    return true;
  });

  const enabledCount = visibleFeatures.filter((f) => Boolean(formData[f.field])).length;

  const handleMasterToggle = (checked: boolean) => {
    handleChange("advantageCreative", checked);
    handleChange("imageEnhancement", checked);
    handleChange("textGeneration", checked);
    handleChange("textOptimizations", checked);
    handleChange("expandImage", checked);
    handleChange("visualTouchups", checked);
    handleChange("relevantComments", checked);
    if (isVideo || formData.creativeType === "FLEXIBLE") {
      handleChange("videoHighlight", checked);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
      {/* Master Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
              <span>
                {isEn
                  ? "Advantage+ Creative AI (Meta v26)"
                  : "ذكاء Meta الإبداعي — Advantage+ Creative (v26)"}
              </span>
            </h4>
            <span className="rounded-full bg-primary/15 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
              {enabledCount}/{visibleFeatures.length} {isEn ? "active" : "مفعّل"}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {isExistingPost
              ? isEn
                ? "Disabled for Existing Page Posts (Meta API restricts creative alterations on published posts)."
                : "معطّل لمنشورات الصفحة الحالية (سياسة Meta تمنع تعديل الكرييتيف لمنشور منشور بالفعل)."
              : isEn
                ? "Control every Meta AI creative enhancement sent via degrees_of_freedom_spec."
                : "تحكم كامل بكل تحسينات الذكاء الاصطناعي من Meta (توسيع 9:16، توليد النصوص، تحسين الألوان، والتعليقات)."}
          </p>
        </div>

        <label className="relative inline-flex shrink-0 cursor-pointer items-center">
          <input
            type="checkbox"
            disabled={isExistingPost}
            checked={!isExistingPost && Boolean(formData.advantageCreative)}
            onChange={(e) => handleMasterToggle(e.target.checked)}
            aria-label={isEn ? "Toggle Advantage+ Creative AI" : "تفعيل تحسينات Advantage+ Creative"}
            className="sr-only peer"
          />
          <div className="h-6 w-11 rounded-full bg-muted-foreground/30 transition-colors after:absolute after:top-[2px] after:start-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-xs after:transition-all peer-checked:bg-primary peer-checked:after:ltr:translate-x-5 peer-checked:after:rtl:-translate-x-5 peer-disabled:opacity-40" />
        </label>
      </div>

      {/* Granular AI Feature Checkboxes */}
      {!isExistingPost && (
        <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-3 sm:grid-cols-2">
          {visibleFeatures.map((feat, idx) => {
            const isChecked = Boolean(formData[feat.field]);
            const isLastOdd =
              visibleFeatures.length % 2 === 1 && idx === visibleFeatures.length - 1;
            return (
              <label
                key={String(feat.field)}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                  isLastOdd ? "sm:col-span-2" : ""
                } ${
                  isChecked
                    ? "border-primary/40 bg-card"
                    : "border-border/60 bg-card/60 hover:bg-card"
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    handleChange(feat.field, checked);
                    if (checked && !formData.advantageCreative) {
                      handleChange("advantageCreative", true);
                    }
                  }}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-border accent-primary"
                />
                <div className="min-w-0">
                  <span className="block font-bold text-foreground">
                    {isEn ? feat.labelEn : feat.labelAr}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                    {isEn ? feat.descEn : feat.descAr}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      )}

      {/* 2026 Compliance: AI Content Disclosure Label + Andromeda Diversity Hint */}
      <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-xs">
          <input
            type="checkbox"
            checked={Boolean(formData.aiDisclosure)}
            onChange={(e) => handleChange("aiDisclosure", e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-warning accent-primary"
          />
          <div className="min-w-0">
            <span className="flex items-center gap-1 font-bold text-foreground">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" />
              {isEn
                ? "AI-Generated Content Disclosure (Meta 2026 Policy)"
                : "تصريح محتوى مولّد بالذكاء الاصطناعي (سياسة Meta 2026)"}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              {isEn
                ? "Enable if your image/video contains AI-generated visuals or synthetic voice to prevent ad rejection."
                : "فعّله إذا كانت الصورة أو الفيديو مولّدة بالذكاء الاصطناعي لتفادي رفض الإعلان أو تقييد الحساب."}
            </span>
          </div>
        </label>

        {formData.creativeType === "SINGLE_IMAGE" && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 shrink-0 text-primary" />
              {isEn
                ? "Andromeda 2026 tip: Carousel multi-card ads let Meta test multiple angles cleanly."
                : "نصيحة Andromeda 2026: الإعلان الدوار (Carousel) بعدة بطاقات وزوايا يتيح للخوارزمية اختبار أفضل عرض."}
            </span>
            <button
              type="button"
              onClick={() => handleChange("creativeType", "CAROUSEL")}
              className="shrink-0 font-bold text-primary hover:underline cursor-pointer"
            >
              {isEn ? "Switch to Carousel" : "التحويل إلى دوار"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
