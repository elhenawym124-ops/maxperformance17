import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useStorefrontTheme } from "../engine/ThemeProvider";

interface FaqItem {
  q: string;
  a: string;
}

interface Props {
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    faqs?: unknown;
    image?: string;
  };
}

const parseFaqs = (value: unknown): FaqItem[] => {
  if (Array.isArray(value)) return value as FaqItem[];
  if (typeof value === "string" && value.trim()) {
    return value
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [q, a] = line.split("|").map((s) => s.trim());
        return { q: q || line, a: a || "" };
      });
  }
  return [
    { q: "Do I need a cordless trimmer for precision?", a: "Yes. Cordless trimmers with lithium-ion batteries provide consistent power throughout the charge. Corded trimmers can have cord drag, which interferes with smooth, precise movements." },
    { q: "How often should I clean my trimmer blades?", a: "After every use. Hair buildup affects cutting performance and can harbor bacteria. Use the small brush and apply a drop of mineral oil monthly." },
    { q: "Can I use a beard trimmer on my head hair?", a: "Most beard trimmers are designed for facial hair density and may not handle head hair well. Use a dedicated hair clipper." },
    { q: "What is the best length for a first-time beard trim?", a: "Start with a longer guard (3mm or 4mm) and work your way down. It's easier to trim more than to fix a mistake." },
  ];
};

const AffiliateFaq: React.FC<Props> = ({ settings }) => {
  const faqs = parseFaqs(settings?.faqs);
  const badge = settings?.badge;
  const title = settings?.title || "Frequently Asked Questions";
  const subtitle = settings?.subtitle;
  const [open, setOpen] = useState<number | null>(0);
  const { theme } = useStorefrontTheme();
  const isBella = theme.id === 'tpl-003-local-market-women-fashion';

  // JSON-LD for SEO
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  if (isBella) {
    return (
      <section className="w-full bg-[#F7F2EA] py-14 md:py-20">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-[0.9fr_0.9fr_1.2fr]">
            <div className="text-start">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#B23B2E]">FAQ</p>
              <h2 className="mt-2 font-heading text-[34px] font-semibold leading-[1.05] tracking-tight text-[#1A1A1A] md:text-[46px]">
                {title || "We're answerable!"}
              </h2>
              {subtitle ? (
                <p className="mt-4 max-w-xs text-[13px] leading-7 text-[#6B5B4F]">{subtitle}</p>
              ) : null}
              <Link
                to="/contact"
                className="mt-6 inline-flex h-10 items-center justify-center rounded-full bg-[#1A1A1A] px-6 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-black"
              >
                Ask a question
              </Link>
            </div>
            {settings?.image ? (
              <div className="overflow-hidden bg-[#EFE6D9]">
                <img
                  src={settings.image}
                  alt={title || 'FAQ'}
                  loading="lazy"
                  className="aspect-[4/5] w-full object-cover"
                />
              </div>
            ) : null}
            <div className="divide-y divide-[#E3D8C9] border-y border-[#E3D8C9]">
              {faqs.map((f, i) => {
                const isOpen = open === i;
                return (
                  <div key={i}>
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : i)}
                      className="flex w-full items-center justify-between gap-4 py-4 text-start"
                      aria-expanded={isOpen}
                    >
                      <span className="text-[13px] font-semibold leading-6 text-[#1A1A1A] md:text-[14px]">
                        {f.q}
                      </span>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C9B9A6] text-[#1A1A1A]">
                        {isOpen ? (
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12" /></svg>
                        ) : (
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                        )}
                      </span>
                    </button>
                    {isOpen ? (
                      <p className="pb-4 text-[12px] leading-6 text-[#6B5B4F] md:text-[13px]">{f.a}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full bg-background py-12 md:py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div className="container px-4 md:px-6">
        <div className="mx-auto max-w-[1000px]">
          <div className="text-start mb-8">
            {badge && (
              <span className="inline-block px-3.5 py-1 text-xs font-black uppercase tracking-wider rounded-full bg-primary/10 text-primary border border-primary/20 mb-3">
                {badge}
              </span>
            )}
            <h2 className="text-2xl md:text-4xl font-black text-foreground font-heading tracking-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-2 text-sm md:text-base text-muted-foreground max-w-2xl leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>

          <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card shadow-sm overflow-hidden">
            {faqs.map((f, i) => {
              const isOpen = open === i;
              return (
                <div key={i} className="transition-colors">
                  <button
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between px-6 py-5 text-start transition-colors hover:bg-muted/40 group focus:outline-none"
                    aria-expanded={isOpen}
                  >
                    <span className="text-base md:text-lg font-bold text-foreground group-hover:text-primary transition-colors">
                      {f.q}
                    </span>
                    <span className={`ms-4 shrink-0 flex items-center justify-center w-8 h-8 rounded-full border border-border/60 text-foreground transition-all duration-200 ${isOpen ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/40 group-hover:border-primary/50'}`}>
                      {isOpen ? (
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12" /></svg>
                      ) : (
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                      )}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 pt-1 text-sm md:text-base leading-relaxed text-muted-foreground border-t border-border/20 animate-in fade-in-50 duration-200">
                      {f.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};

export default AffiliateFaq;
