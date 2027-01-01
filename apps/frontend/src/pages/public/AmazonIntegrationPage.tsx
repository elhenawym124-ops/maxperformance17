import React from "react";
import { Link, useSearchParams } from "react-router-dom";

type Lang = "ar" | "en";

type Copy = {
  dir: "rtl" | "ltr";
  switchLabel: string;
  eyebrow: string;
  title: string;
  intro: string;
  canTitle: string;
  can: string[];
  howTitle: string;
  how: string[];
  dataTitle: string;
  data: string[];
  linksTitle: string;
  privacy: string;
  terms: string;
  deletion: string;
  signup: string;
  login: string;
  supportLabel: string;
  contact: string;
  trademark: string;
};

const COPY: Record<Lang, Copy> = {
  ar: {
    dir: "rtl",
    switchLabel: "English",
    eyebrow: "MaxP · OmniSeller",
    title: "تكامل أمازون",
    intro:
      "MaxP منصة تجارة إلكترونية. يتيح تطبيق OmniSeller للبائعين على أمازون في مصر والسعودية والإمارات ربط حساباتهم الخاصة على أمازون.",
    canTitle: "ما يمكن للبائع فعله",
    can: [
      "إنشاء قوائم منتجات على أمازون من كتالوج MaxP",
      "متابعة حالة القوائم",
      "عرض تحليلات الطلبات والمبيعات",
    ],
    howTitle: "طريقة الربط",
    how: [
      "افتح OmniSeller، واختر الدولة، واضغط «ربط Amazon الآن».",
      "وافق من صفحة أمازون نفسها.",
      "ارجع إلى MaxP.",
    ],
    dataTitle: "البيانات",
    data: [
      "MaxP لا يطلب كلمة مرور أمازون أبدًا.",
      "تُستخدم البيانات فقط لحساب البائع نفسه.",
      "رموز الاتصال مخزنة مشفرة.",
      "الاتصال عبر HTTPS.",
      "يمكن للبائع فصل الاتصال من MaxP وإزالة الوصول من Seller Central.",
      "لا تُطلب أي بيانات شخصية مقيدة للمشترين.",
    ],
    linksTitle: "الروابط",
    privacy: "سياسة الخصوصية",
    terms: "الشروط والأحكام",
    deletion: "حذف البيانات",
    signup: "إنشاء حساب",
    login: "تسجيل الدخول",
    supportLabel: "التواصل",
    contact: "support@maxp.online",
    trademark:
      "Amazon علامة تجارية مملوكة لشركة Amazon.com, Inc. أو إحدى الشركات التابعة لها؛ وMaxP مزود مستقل.",
  },
  en: {
    dir: "ltr",
    switchLabel: "العربية",
    eyebrow: "MaxP · OmniSeller",
    title: "Amazon Integration",
    intro:
      "MaxP is a commerce platform. The OmniSeller app lets Amazon sellers in Egypt, Saudi Arabia and the UAE connect their own Amazon account.",
    canTitle: "What sellers can do",
    can: [
      "Create Amazon product listings from their MaxP catalog",
      "Check listing status",
      "View order and sales analytics",
    ],
    howTitle: "How connecting works",
    how: [
      "Open OmniSeller, choose the country, and press Connect Amazon.",
      "Approve on Amazon's own page.",
      "Return to MaxP.",
    ],
    dataTitle: "Data",
    data: [
      "MaxP never asks for the Amazon password.",
      "Data is used only for the seller's own account.",
      "Connection tokens are stored encrypted.",
      "Traffic uses HTTPS.",
      "The seller can disconnect in MaxP and remove access in Seller Central.",
      "No restricted buyer personal data is requested.",
    ],
    linksTitle: "Links",
    privacy: "Privacy Policy",
    terms: "Terms of Service",
    deletion: "Data Deletion",
    signup: "Sign up",
    login: "Log in",
    supportLabel: "Contact",
    contact: "support@maxp.online",
    trademark:
      "Amazon is a trademark of Amazon.com, Inc. or its affiliates; MaxP is an independent provider.",
  },
};

const linkClass =
  "underline underline-offset-4 hover:text-primary focus-visible:text-primary";

const AmazonIntegrationPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const lang: Lang = searchParams.get("lang") === "en" ? "en" : "ar";
  const t = COPY[lang];

  return (
    <div
      dir={t.dir}
      lang={lang}
      className="min-h-screen bg-background font-sans text-foreground"
    >
      <div className="mx-auto w-full max-w-3xl px-[7.5%] py-8 sm:px-6 sm:py-12">
        <article className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 p-5 sm:p-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-primary">{t.eyebrow}</p>
              <h1 className="text-2xl font-bold leading-tight sm:text-3xl">
                {t.title}
              </h1>
            </div>
            <button
              type="button"
              onClick={() =>
                setSearchParams(lang === "en" ? {} : { lang: "en" })
              }
              className="rounded-md border border-border/70 px-3 py-1.5 text-sm font-medium text-foreground transition-transform active:scale-[0.97]"
            >
              {t.switchLabel}
            </button>
          </header>

          <div className="divide-y divide-border/70">
            <section className="p-5 sm:p-8">
              <p className="text-sm leading-7 sm:text-base">{t.intro}</p>
            </section>

            <section className="p-5 sm:p-8">
              <h2 className="mb-3 text-base font-semibold sm:text-lg">
                {t.canTitle}
              </h2>
              <ul className="list-disc space-y-2 ps-5 text-sm leading-7 sm:text-base">
                {t.can.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="p-5 sm:p-8">
              <h2 className="mb-3 text-base font-semibold sm:text-lg">
                {t.howTitle}
              </h2>
              <ol className="list-decimal space-y-2 ps-5 text-sm leading-7 sm:text-base">
                {t.how.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </section>

            <section className="p-5 sm:p-8">
              <h2 className="mb-3 text-base font-semibold sm:text-lg">
                {t.dataTitle}
              </h2>
              <ul className="list-disc space-y-2 ps-5 text-sm leading-7 sm:text-base">
                {t.data.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="p-5 sm:p-8">
              <h2 className="mb-3 text-base font-semibold sm:text-lg">
                {t.linksTitle}
              </h2>
              <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
                <Link className={linkClass} to="/privacy">
                  {t.privacy}
                </Link>
                <Link className={linkClass} to="/terms">
                  {t.terms}
                </Link>
                <Link className={linkClass} to="/data-deletion">
                  {t.deletion}
                </Link>
              </nav>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link
                  to="/auth/register"
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.97]"
                >
                  {t.signup}
                </Link>
                <Link
                  to="/auth/login"
                  className="rounded-md border border-border/70 px-4 py-2 text-sm font-semibold text-foreground transition-transform active:scale-[0.97]"
                >
                  {t.login}
                </Link>
              </div>
              <p className="mt-5 text-sm text-foreground/70">
                {t.supportLabel}:{" "}
                <a
                  className="text-foreground underline underline-offset-4 hover:text-primary"
                  href={`mailto:${t.contact}`}
                >
                  {t.contact}
                </a>
              </p>
            </section>
          </div>

          <footer className="border-t border-border/70 p-5 sm:p-8">
            <p className="text-xs leading-6 text-foreground/70">
              {t.trademark}
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
};

export default AmazonIntegrationPage;
