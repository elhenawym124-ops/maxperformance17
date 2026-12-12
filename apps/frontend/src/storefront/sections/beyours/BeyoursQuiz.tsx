import React, { useEffect, useMemo, useState } from "react";
import { useCartStore } from "../../store/useCartStore";
import { BEYOURS_PREVIEW_PRODUCTS } from "./beyoursPreviewData";
import { BY_PRODUCTS, byPick } from "./beyoursData";
import { ByIcon, ByPrice, useByLocale } from "./beyoursShared";
import "./beyours.css";

type Props = {
  open: boolean;
  onClose: () => void;
  currency: string;
};

const QUESTIONS = [
  {
    q: { ar: "كيف تبدو بشرتك بعد الغسول؟", en: "How does your skin feel after cleansing?" },
    options: [
      { label: { ar: "مشدودة وجافة", en: "Tight and dry" }, category: "cleanse" },
      { label: { ar: "لامعة في منطقة T", en: "Shiny across the T-zone" }, category: "treat" },
      { label: { ar: "حمراء أو متهيجة", en: "Red or stinging" }, category: "protect" },
    ],
  },
  {
    q: { ar: "ما أكثر شيء تلاحظينه في بشرتك؟", en: "What bothers you most?" },
    options: [
      { label: { ar: "قشور وملمس خشن", en: "Flaking and rough patches" }, category: "cleanse" },
      { label: { ar: "مسام واسعة وانغلاق", en: "Visible pores and congestion" }, category: "treat" },
      { label: { ar: "احمرار متكرر", en: "Redness that comes and goes" }, category: "protect" },
    ],
  },
  {
    q: { ar: "كم خطوة تحبينها في روتينك؟", en: "How many steps do you enjoy?" },
    options: [
      { label: { ar: "خطوتان أو ثلاث", en: "Two or three" }, category: "cleanse" },
      { label: { ar: "واحدة فقط", en: "One, if that" }, category: "treat" },
      { label: { ar: "أربع أو أكثر", en: "Four or more" }, category: "protect" },
    ],
  },
];

export const BeyoursQuiz: React.FC<Props> = ({ open, onClose, currency }) => {
  const { locale } = useByLocale("ar");
  const isAr = locale === "ar";
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const addItem = useCartStore((state) => state.addItem);

  useEffect(() => {
    if (!open) {
      setStep(0);
      setAnswers([]);
      setAdded(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const resultCategory = useMemo(() => {
    if (answers.length < QUESTIONS.length) return "treat";
    const counts = answers.reduce<Record<string, number>>((acc, value) => {
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "treat";
  }, [answers]);

  const routine = useMemo(() => {
    const products = BEYOURS_PREVIEW_PRODUCTS.filter((product) => {
      const data = BY_PRODUCTS.find((item) => item.slug === product.slug);
      return data?.category === resultCategory;
    }).slice(0, 2);
    return products.length ? products : BEYOURS_PREVIEW_PRODUCTS.slice(0, 2);
  }, [resultCategory]);

  if (!open) return null;
  const finished = step >= QUESTIONS.length;
  const question = QUESTIONS[step];

  const pick = (category: string) => {
    const next = [...answers, category];
    setAnswers(next);
    setStep((value) => value + 1);
  };

  const addRoutine = () => {
    routine.forEach((product) => {
      addItem(
        {
          productId: product.id,
          name: isAr ? (product as any).nameAr || product.name : product.name,
          price: Number(product.price) || 0,
          imageUrl: product.images?.[0] || "",
          quantity: 1,
        },
        { openCart: false },
      );
    });
    setAdded(true);
    window.setTimeout(() => {
      onClose();
      useCartStore.getState().setIsOpen(true);
    }, 700);
  };

  return (
    <div className="by-quiz" dir={isAr ? "rtl" : "ltr"} role="dialog" aria-modal="true">
      <button type="button" className="by-quiz__scrim" aria-label={isAr ? "إغلاق" : "Close"} onClick={onClose} />
      <div className="by-quiz__panel">
        <button type="button" className="by-quiz__close" onClick={onClose} aria-label={isAr ? "إغلاق" : "Close"}>
          <ByIcon name="close" size={22} />
        </button>

        <div className="by-quiz__head">
          <span className="by-eyebrow">{isAr ? "اختبار البشرة" : "THE FOUR-QUESTION EDIT"}</span>
          <h2>{isAr ? "أي روتين يناسبك؟" : "WHICH ROUTINE IS YOURS?"}</h2>
          <div className="by-quiz__progress">
            <span style={{ width: `${Math.min(100, (step / QUESTIONS.length) * 100)}%` }} />
          </div>
        </div>

        {!finished && question ? (
          <div className="by-quiz__body">
            <p className="by-quiz__count">
              {isAr ? `السؤال ${step + 1} من ${QUESTIONS.length}` : `Question ${step + 1} of ${QUESTIONS.length}`}
            </p>
            <h3>{byPick(question.q, locale)}</h3>
            <div className="by-quiz__options">
              {question.options.map((option) => (
                <button type="button" key={option.label.en} onClick={() => pick(option.category)}>
                  <span>{byPick(option.label, locale)}</span>
                  <ByIcon name="arrow" size={18} />
                </button>
              ))}
            </div>
            {step > 0 ? (
              <button type="button" className="by-quiz__back" onClick={() => { setStep((v) => v - 1); setAnswers((v) => v.slice(0, -1)); }}>
                <ByIcon name="arrowLeft" size={16} /> {isAr ? "رجوع" : "Back"}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="by-quiz__body by-quiz__result">
            <p className="by-quiz__count">{isAr ? "روتينك المقترح" : "YOUR ROUTINE"}</p>
            <h3>{isAr ? "روتين هادئ، خطوات قليلة، نتائج واضحة." : "A calm routine, fewer steps, visible results."}</h3>
            <div className="by-quiz__routine">
              {routine.map((product) => (
                <div key={product.id} className="by-quiz__item">
                  <img src={product.images?.[0]} alt="" />
                  <div>
                    <strong>{isAr ? (product as any).nameAr || product.name : product.name}</strong>
                    <ByPrice amount={Number(product.price) || 0} currency={currency} locale={locale} />
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="by-btn by-btn--dark" onClick={addRoutine} disabled={added}>
              {added
                ? isAr ? "تمت الإضافة" : "Added"
                : isAr ? "أضيفي الروتين للسلة" : "ADD ROUTINE TO CART"}
            </button>
            <button type="button" className="by-quiz__back" onClick={() => { setStep(0); setAnswers([]); setAdded(false); }}>
              {isAr ? "إعادة الاختبار" : "Retake quiz"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default BeyoursQuiz;
