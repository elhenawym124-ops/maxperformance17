import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  FileCheck2,
  Link2,
  MessageSquare,
  MessageSquareText,
  PackageCheck,
  ShieldCheck,
  Store,
  Truck,
  Zap,
} from "lucide-react";
import { pushGtmEvent } from "../../utils/gtm";
import { usePlatformSiteMetaPixel } from "../../hooks/usePlatformSiteMetaPixel";
import { buildSignupHref } from "./landingSignup";

const FALLBACK_MONTHLY_PRICE = 350;
const FALLBACK_YEARLY_PRICE = 3500;
const APP_ENDPOINT = "/api/v1/marketplace/apps/whatsapp-business";
const APP_STORE_HREF = "/marketplace/apps/whatsapp-business";
const GTM_SOURCE = "whatsapp-business-api-lp";

const PAGE_TITLE =
  "WhatsApp Business API على MaxP — رسائل وردود عملاء في مكان واحد";
const PAGE_DESCRIPTION =
  "تكامل رسمي مع WhatsApp Business API: استقبال وإرسال الرسائل، ردود سريعة، قوالب معتمدة، وردود تلقائية — من منصة MaxP التي تدير طلباتك ومتجرك.";

interface PricingState {
  monthlyPrice: number;
  yearlyPrice: number;
}

const PROBLEM_POINTS = [
  {
    title: "رسائل متفرقة على أرقام وموظفين",
    description:
      "كل موظف يرد من رقم مختلف، والمحادثات تبقى موزعة على أجهزة متفرقة بدون سجل موحد للفريق.",
  },
  {
    title: "استفسارات بتضيع وقت الضغط",
    description:
      "عندما تزيد رسائل العملاء عن المنتجات والطلبات، تضيع أسئلة قبل الرد عليها وتتكرر نفس الإجابات يدويًا.",
  },
  {
    title: "غياب تنظيم الرد خارج أوقات العمل",
    description:
      "العميل يرسل بعد انتهاء ساعات العمل ولا يجد ردًا تلقائيًا يوضح مواعيد الرد أو يستقبل استفساره.",
  },
] as const;

const APP_FEATURES = [
  {
    icon: MessageSquare,
    title: "تكامل رسمي مع WhatsApp Business API",
    description:
      "ربط مباشر لحساب واتساب للأعمال لإدارة إرسال واستقبال الرسائل من شاشة واحدة داخل MaxP.",
  },
  {
    icon: Zap,
    title: "ردود سريعة",
    description:
      "إجابات جاهزة ومصنفة تتيح لفريقك الرد السريع والمنظم على الأسئلة المتكررة بدون إعادة كتابة.",
  },
  {
    icon: FileCheck2,
    title: "قوالب رسائل معتمدة",
    description:
      "استخدام قوالب رسائل معتمدة للتواصل الرسمي مع العملاء وفق سياسات WhatsApp Business API.",
  },
  {
    icon: Clock,
    title: "رد تلقائي خارج أوقات العمل",
    description:
      "تشغيل رد تلقائي خارج أوقات العمل للترحيب بالعميل وتوضيح مواعيد تواجد الفريق عند استلام رسالته.",
  },
] as const;

const ECOSYSTEM_APPS = [
  {
    slug: "whatsapp-business",
    href: "/marketplace/apps/whatsapp-business",
    name: "واتساب للأعمال (API)",
    summary:
      "إرسال واستقبال رسائل العملاء، الردود السريعة، القوالب المعتمدة، والرد التلقائي خارج أوقات العمل.",
    icon: MessageSquareText,
  },
  {
    slug: "order-confirmation-distribution",
    href: "/marketplace/apps/order-confirmation-distribution",
    name: "تأكيد وتوزيع الطلبات",
    summary:
      "تنظيم مراجعة وتأكيد طلبات المتجر وتوزيعها على فريق التشغيل من نفس منصة MaxP.",
    icon: PackageCheck,
  },
  {
    slug: "order-shipping-turbo",
    href: "/marketplace/apps/order-shipping-turbo",
    name: "بوابة وشركات الشحن الذكي",
    summary:
      "ربط شركات الشحن وإصدار البوالص ومتابعة حالات التوصيل لطلبات متجرك.",
    icon: Truck,
  },
] as const;

const FAQ_ITEMS = [
  {
    question: "إيه الفرق بين WhatsApp Business API وواتساب العادي؟",
    answer:
      "واتساب العادي مصمم للاستخدام الفردي على هاتف واحد، بينما WhatsApp Business API هو التكامل الرسمي الذي يربط رقمك بالمنصة لإدارة إرسال واستقبال الرسائل، الردود السريعة، القوالب المعتمدة، والرد التلقائي بشكل منظم مع فريقك.",
  },
  {
    question: "هل الإرسال محتاج قوالب معتمدة؟",
    answer:
      "نعم، بدء المحادثة أو التواصل مع العميل خارج نافذة الرد المفتوحة في WhatsApp Business API يتطلب قوالب رسائل معتمدة، والتطبيق يدعم إدارة واستخدام القوالب المعتمدة.",
  },
  {
    question: "بيشتغل مع الطلبات والشحن إزاي؟",
    answer:
      "تطبيق واتساب للأعمال يعمل داخل نفس منصة MaxP بجانب تطبيقات تأكيد وتوزيع الطلبات وبوابة وشركات الشحن الذكي، بحيث يتابع فريقك المحادثات والطلبات من حساب واحد، وكل تطبيق بيتثبّت لوحده من متجر التطبيقات.",
  },
  {
    question: "السعر بيتحسب إزاي؟",
    answer:
      "التطبيق متاح بنظام اشتراك شهري أو سنوي واضح من متجر تطبيقات MaxP. تختار دورة الفوترة المناسبة لمتجرك وقت التفعيل من داخل لوحة التحكم.",
  },
  {
    question: "هل فيه فترة تجربة مجانية للتطبيق؟",
    answer:
      "التطبيق مفيش عليه فترة تجربة مجانية حاليًا. الاشتراك يتم مباشرة بالخطة الشهرية أو السنوية عند تثبيت التطبيق من متجر تطبيقات MaxP.",
  },
  {
    question: "هل الردود التلقائية شغالة خارج أوقات العمل؟",
    answer:
      "نعم، يشمل التطبيق ميزة الرد التلقائي خارج أوقات العمل لتحديد ساعات عمل متجرك وإرسال رد واضح للعملاء عند وصول رسائل بعد انتهاء الدوام.",
  },
  {
    question: "إزاي أبدأ؟",
    answer:
      "أنشئ حسابك على MaxP، ثم افتح متجر التطبيقات واختر تطبيق واتساب للأعمال (API) لتفعيله وربط حسابك الرسمي.",
  },
] as const;

const formatCurrency = (amount: number): string =>
  amount.toLocaleString("en-US");

const trackCtaClick = (cta: string, target: string) => {
  pushGtmEvent("signup_click", {
    source: GTM_SOURCE,
    cta,
    target,
  });
};

export const WhatsAppBusinessApiLanding: React.FC = () => {
  const { search } = useLocation();
  usePlatformSiteMetaPixel();
  const signupHref = buildSignupHref(
    {
      source: "whatsapp-business-api",
      theme: "whatsapp-business-api",
      redirect: "/lp/whatsapp-business-api",
      action: "free",
    },
    search,
  );

  const [pricing, setPricing] = useState<PricingState>({
    monthlyPrice: FALLBACK_MONTHLY_PRICE,
    yearlyPrice: FALLBACK_YEARLY_PRICE,
  });

  useEffect(() => {
    const prevTitle = document.title;
    document.title = PAGE_TITLE;

    const metaChanges: Array<{ el: HTMLMetaElement; prev: string | null }> = [];
    const setMeta = (
      attr: "name" | "property",
      key: string,
      content: string,
    ) => {
      let el = document.head.querySelector<HTMLMetaElement>(
        `meta[${attr}="${key}"]`,
      );
      const prev = el ? el.content : null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
      metaChanges.push({ el, prev });
    };

    setMeta("name", "description", PAGE_DESCRIPTION);
    setMeta("property", "og:title", PAGE_TITLE);
    setMeta("property", "og:description", PAGE_DESCRIPTION);
    setMeta("name", "twitter:title", PAGE_TITLE);
    setMeta("name", "twitter:description", PAGE_DESCRIPTION);

    return () => {
      document.title = prevTitle;
      metaChanges.forEach(({ el, prev }) => {
        if (prev === null) {
          el.parentNode?.removeChild(el);
        } else {
          el.content = prev;
        }
      });
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;

    fetch(APP_ENDPOINT, controller ? { signal: controller.signal } : undefined)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((payload: unknown) => {
        if (!active || !payload || typeof payload !== "object") return;
        const record = payload as {
          data?: { monthlyPrice?: unknown; yearlyPrice?: unknown };
          monthlyPrice?: unknown;
          yearlyPrice?: unknown;
        };
        const source = record.data ?? record;
        const monthly = Number(source.monthlyPrice);
        const yearly = Number(source.yearlyPrice);

        setPricing({
          monthlyPrice:
            Number.isFinite(monthly) && monthly > 0
              ? monthly
              : FALLBACK_MONTHLY_PRICE,
          yearlyPrice:
            Number.isFinite(yearly) && yearly > 0
              ? yearly
              : FALLBACK_YEARLY_PRICE,
        });
      })
      .catch(() => {
        if (!active) return;
        setPricing({
          monthlyPrice: FALLBACK_MONTHLY_PRICE,
          yearlyPrice: FALLBACK_YEARLY_PRICE,
        });
      });

    return () => {
      active = false;
      controller?.abort();
    };
  }, []);

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full overflow-x-hidden bg-background font-sans text-foreground"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-petrol text-sm font-black text-white">
              M
            </span>
            <span>MaxP</span>
          </Link>

          <nav
            aria-label="التنقل السريع"
            className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex"
          >
            <a href="#problem" className="transition-colors hover:text-foreground">
              المشكلة
            </a>
            <a href="#features" className="transition-colors hover:text-foreground">
              الميزات
            </a>
            <a href="#ecosystem" className="transition-colors hover:text-foreground">
              التكامل
            </a>
            <a href="#pricing" className="transition-colors hover:text-foreground">
              السعر
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              الأسئلة الشائعة
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to={APP_STORE_HREF}
              onClick={() => trackCtaClick("شوف التطبيق في المتجر", APP_STORE_HREF)}
              className="hidden rounded-lg border border-border/70 bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:inline-flex"
            >
              شوف التطبيق في المتجر
            </Link>
            <Link
              to={signupHref}
              data-testid="cta-signup"
              onClick={() => trackCtaClick("أنشئ حسابك على MaxP", signupHref)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-petrol px-3.5 py-2 text-xs font-bold text-white transition-all hover:bg-petrol-hover active:scale-[0.97] sm:text-sm"
            >
              <span>أنشئ حسابك على MaxP</span>
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero */}
        <section
          data-testid="wa-lp-hero"
          className="border-b border-border/70 bg-card px-4 py-12 sm:px-6 sm:py-20"
        >
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-petrol-tint px-3.5 py-1.5 text-xs font-bold text-petrol">
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                <span>واتساب للأعمال (API) داخل MaxP</span>
              </div>

              <h1 className="text-3xl font-extrabold leading-tight text-foreground sm:text-4xl lg:text-5xl">
                WhatsApp Business API لمتجرك — رسائل العملاء وردودها في مكان واحد
              </h1>

              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                تكامل كامل مع WhatsApp Business API لإرسال واستقبال الرسائل،
                تشغيل الردود السريعة والقوالب المعتمدة، والرد التلقائي خارج
                أوقات العمل من نفس المنصة التي تدير متجرك وطلباتك.
              </p>

              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center">
                <Link
                  to={signupHref}
                  data-testid="cta-signup"
                  onClick={() =>
                    trackCtaClick("أنشئ حسابك على MaxP", signupHref)
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-petrol px-6 py-3.5 text-sm font-bold text-white transition-all hover:bg-petrol-hover active:scale-[0.97] sm:text-base"
                >
                  <span>أنشئ حسابك على MaxP</span>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  to={APP_STORE_HREF}
                  onClick={() =>
                    trackCtaClick("شوف التطبيق في المتجر", APP_STORE_HREF)
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border/70 bg-background px-6 py-3.5 text-sm font-bold text-foreground transition-all hover:bg-muted active:scale-[0.97] sm:text-base"
                >
                  <Store className="h-4 w-4 text-petrol" aria-hidden="true" />
                  <span>شوف التطبيق في المتجر</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-xl border border-border/70 bg-background">
                <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                  <span className="text-xs font-bold text-foreground">
                    ملخص تطبيق واتساب للأعمال (API)
                  </span>
                  <span className="rounded-md bg-petrol-tint px-2 py-0.5 text-xs font-semibold text-petrol">
                    API رسمي
                  </span>
                </div>
                <ul className="divide-y divide-border/70">
                  <li className="flex items-start gap-3 px-4 py-3.5">
                    <MessageSquare
                      className="mt-0.5 h-4 w-4 shrink-0 text-petrol"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-foreground">
                      إرسال واستقبال الرسائل عبر تكامل رسمي
                    </span>
                  </li>
                  <li className="flex items-start gap-3 px-4 py-3.5">
                    <Zap
                      className="mt-0.5 h-4 w-4 shrink-0 text-petrol"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-foreground">
                      ردود سريعة جاهزة لفريق خدمة العملاء
                    </span>
                  </li>
                  <li className="flex items-start gap-3 px-4 py-3.5">
                    <FileCheck2
                      className="mt-0.5 h-4 w-4 shrink-0 text-petrol"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-foreground">
                      قوالب رسائل معتمدة للتواصل المنظم
                    </span>
                  </li>
                  <li className="flex items-start gap-3 px-4 py-3.5">
                    <Clock
                      className="mt-0.5 h-4 w-4 shrink-0 text-petrol"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-foreground">
                      رد تلقائي خارج أوقات العمل
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 2. المشكلة */}
        <section
          id="problem"
          className="border-b border-border/70 bg-background px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="mx-auto w-full max-w-6xl">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold text-foreground sm:text-3xl">
                المشكلة
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                إدارة واتساب المتجر من هواتف شخصية وأرقام متفرقة تصعّب متابعة
                العملاء وتفصل المحادثات عن باقي تشغيل المتجر.
              </p>
            </div>

            <div className="mt-8 divide-y divide-border/70 border-t border-border/70 sm:grid sm:grid-cols-3 sm:divide-y-0 sm:overflow-hidden sm:rounded-xl sm:border sm:border-border/70 sm:bg-card">
              {PROBLEM_POINTS.map((item, idx) => (
                <div
                  key={item.title}
                  className={`py-5 sm:p-6 ${
                    idx < PROBLEM_POINTS.length - 1
                      ? "sm:border-e sm:border-border/70"
                      : ""
                  }`}
                >
                  <h3 className="text-base font-bold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. اللي التطبيق بيعمله */}
        <section
          id="features"
          className="border-b border-border/70 bg-card px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="mx-auto w-full max-w-6xl">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold text-foreground sm:text-3xl">
                اللي التطبيق بيعمله
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                أربع قدرات أساسية من كتالوج تطبيق واتساب للأعمال (API) على MaxP.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 divide-y divide-border/70 border-t border-border/70 sm:grid-cols-2 sm:gap-0 sm:divide-y-0 sm:overflow-hidden sm:rounded-xl sm:border sm:border-border/70 sm:bg-background">
              {APP_FEATURES.map((feature, index) => {
                const Icon = feature.icon;
                const isTopRow = index < 2;
                const isFirstCol = index % 2 === 0;
                return (
                  <div
                    key={feature.title}
                    className={`py-5 sm:p-6 ${
                      isTopRow ? "sm:border-b sm:border-border/70" : ""
                    } ${isFirstCol ? "sm:border-e sm:border-border/70" : ""}`}
                  >
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-petrol-tint text-petrol">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-foreground">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. مع مين بيشتغل */}
        <section
          id="ecosystem"
          className="border-b border-border/70 bg-background px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="mx-auto w-full max-w-6xl">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-2xl font-extrabold text-foreground sm:text-3xl">
                  مع مين بيشتغل
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                  التطبيق جزء من منظومة متجر تطبيقات MaxP لإدارة المحادثات
                  والطلبات والشحن من منصة واحدة.
                </p>
              </div>
              <p className="text-xs font-bold text-petrol sm:text-sm">
                كل تطبيق بيتثبّت لوحده من متجر التطبيقات
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 divide-y divide-border/70 border-t border-border/70 md:grid-cols-3 md:divide-y-0 md:overflow-hidden md:rounded-xl md:border md:border-border/70 md:bg-card">
              {ECOSYSTEM_APPS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.slug}
                    to={item.href}
                    data-testid="app-link"
                    onClick={() => trackCtaClick(item.name, item.href)}
                    className={`group flex flex-col justify-between py-5 transition-colors hover:bg-muted/40 md:p-6 ${
                      idx < ECOSYSTEM_APPS.length - 1
                        ? "md:border-e md:border-border/70"
                        : ""
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-petrol-tint text-petrol">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <Link2
                          className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-petrol"
                          aria-hidden="true"
                        />
                      </div>
                      <h3 className="mt-4 text-base font-bold text-foreground group-hover:text-petrol">
                        {item.name}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {item.summary}
                      </p>
                    </div>

                    <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-petrol">
                      <span>عرض صفحة التطبيق</span>
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. السعر */}
        <section
          id="pricing"
          className="border-b border-border/70 bg-card px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="mx-auto w-full max-w-4xl">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-extrabold text-foreground sm:text-3xl">
                السعر
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                اشتراك مباشر لتطبيق واتساب للأعمال (API) من متجر تطبيقات MaxP —
                اختر الدفع الشهري أو السنوي.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 divide-y divide-border/70 border-t border-border/70 sm:grid-cols-2 sm:divide-y-0 sm:overflow-hidden sm:rounded-xl sm:border sm:border-border/70 sm:bg-background">
              <div className="py-6 sm:border-e sm:border-border/70 sm:p-8">
                <p className="text-xs font-bold text-muted-foreground">
                  الاشتراك الشهري
                </p>
                <div
                  data-testid="price-monthly"
                  className="mt-3 flex items-baseline gap-2"
                >
                  <span className="font-mono text-4xl font-extrabold tabular-nums text-foreground">
                    {formatCurrency(pricing.monthlyPrice)}
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">
                    ج.م / شهريًا
                  </span>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  تفعيل شهري لتطبيق واتساب للأعمال (API) داخل لوحة تحكم MaxP.
                </p>
              </div>

              <div className="py-6 sm:p-8">
                <p className="text-xs font-bold text-petrol">الاشتراك السنوي</p>
                <div
                  data-testid="price-yearly"
                  className="mt-3 flex items-baseline gap-2"
                >
                  <span className="font-mono text-4xl font-extrabold tabular-nums text-foreground">
                    {formatCurrency(pricing.yearlyPrice)}
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">
                    ج.م / سنويًا
                  </span>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  تفعيل سنوي لتطبيق واتساب للأعمال (API) بدفعة واحدة للسنة.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-6">
              <div className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-petrol"
                  aria-hidden="true"
                />
                <span>التطبيق مفيش عليه فترة تجربة مجانية حاليًا.</span>
              </div>

              <Link
                to={APP_STORE_HREF}
                onClick={() =>
                  trackCtaClick("شوف التطبيق في المتجر", APP_STORE_HREF)
                }
                className="inline-flex items-center gap-1.5 text-sm font-bold text-petrol hover:underline"
              >
                <span>شوف التطبيق في المتجر</span>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* 6. أسئلة شائعة + CTA ختامي */}
        <section
          id="faq"
          className="border-b border-border/70 bg-background px-4 py-12 sm:px-6 sm:py-16"
        >
          <div className="mx-auto w-full max-w-4xl">
            <h2 className="text-2xl font-extrabold text-foreground sm:text-3xl">
              أسئلة شائعة
            </h2>

            <div className="mt-8 divide-y divide-border/70 border-y border-border/70 bg-card sm:rounded-xl sm:border">
              {FAQ_ITEMS.map((item) => (
                <article
                  key={item.question}
                  data-testid="faq-item"
                  className="px-2 py-5 sm:px-6"
                >
                  <h3 className="text-sm font-bold text-foreground sm:text-base">
                    {item.question}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.answer}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="bg-petrol px-4 py-14 text-white sm:px-6 sm:py-20">
          <div className="mx-auto flex w-full max-w-4xl flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-xl">
              <h2 className="text-2xl font-extrabold sm:text-3xl">
                جاهز تنظم رسائل عملائك عبر WhatsApp Business API؟
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-white/85 sm:text-base">
                افتح حسابك على MaxP وثبّت تطبيق واتساب للأعمال (API) من متجر
                التطبيقات.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Link
                to={signupHref}
                data-testid="cta-signup"
                onClick={() =>
                  trackCtaClick("أنشئ حسابك على MaxP", signupHref)
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-persimmon px-6 py-3.5 text-sm font-bold text-white transition-all hover:bg-persimmon-hover active:scale-[0.97] sm:text-base"
              >
                <span>أنشئ حسابك على MaxP</span>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                to={APP_STORE_HREF}
                onClick={() =>
                  trackCtaClick("شوف التطبيق في المتجر", APP_STORE_HREF)
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-bold text-white transition-all hover:bg-white/15 active:scale-[0.97] sm:text-base"
              >
                <span>شوف التطبيق في المتجر</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 bg-card px-4 py-6 text-center text-xs text-muted-foreground">
        <p>MaxP — منصة إدارة التجارة والمحادثات</p>
      </footer>
    </div>
  );
};

export default WhatsAppBusinessApiLanding;
