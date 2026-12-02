import React, { useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStorefrontTheme } from "../engine/ThemeProvider";
import { buildStorefrontPath } from "../utils/paths";
import { resolveSectionVariant } from "../variants";
import { WoodMartOrganicSectionHeader } from "./product-grid/WoodMartOrganicGrid";

type JournalItem = {
  title: string;
  meta?: string;
  tag?: string;
  day?: string;
  month?: string;
  author?: string;
  comments?: number;
  excerpt?: string;
  image: string;
  link: string;
};

interface JournalStripProps {
  section?: {
    variant?: string;
    [key: string]: unknown;
  };
  settings?: {
    badge?: string;
    title?: string;
    subtitle?: string;
    items?: unknown;
    [key: string]: unknown;
  };
}

const DEFAULT_ITEMS_RTL: JournalItem[] = [
  {
    title: "كيف تبنين خزانة شتوية أخف وأكثر أناقة",
    meta: "ستايل يومي",
    excerpt:
      "تنسيقات سهلة بين القطع الأساسية والطبقات الهادئة حتى تبدو الإطلالة مرتبة بدون مبالغة.",
    image:
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1200&q=80",
    link: "/lookbook",
  },
  {
    title: "3 طرق لتنسيق الفساتين اليومية في الخروجات الخفيفة",
    meta: "دليل سريع",
    excerpt:
      "فستان واحد يمكن أن يأخذك من النهار إلى المساء إذا تغيّرت الطبقة والإكسسوار المناسب فقط.",
    image:
      "https://images.unsplash.com/photo-1496747611176-843222e1e57c?auto=format&fit=crop&w=1200&q=80",
    link: "/shop?category=dresses",
  },
  {
    title: "البلوش الهادئ ولماذا يظل الأكثر أناقة في البوتيكات الكلاسيكية",
    meta: "إلهام الموسم",
    excerpt:
      "لون دافئ وخفيف يرفع نعومة الصفحة والمنتج من غير أن يحوّل التجربة إلى شيء صاخب أو مبالغ فيه.",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1200&q=80",
    link: "/shop",
  },
];

const DEFAULT_ITEMS_LTR: JournalItem[] = [
  {
    title: "How to Build a Lighter Winter Wardrobe",
    meta: "Daily styling",
    excerpt:
      "Pairing calm layers and cleaner staples helps the wardrobe feel more refined without looking overly precious.",
    image:
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1200&q=80",
    link: "/lookbook",
  },
  {
    title: "Three Ways to Style an Easy Day Dress",
    meta: "Quick guide",
    excerpt:
      "One dress can move from daylight to dinner with just a lighter layer and a better accessory rhythm.",
    image:
      "https://images.unsplash.com/photo-1496747611176-843222e1e57c?auto=format&fit=crop&w=1200&q=80",
    link: "/shop?category=dresses",
  },
  {
    title: "Why Soft Blush Still Wins in Classic Boutiques",
    meta: "Seasonal note",
    excerpt:
      "A warmer pink keeps the storefront romantic, airy, and feminine without drifting into a louder trend cycle.",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1200&q=80",
    link: "/shop",
  },
];

const isJournalItem = (value: unknown): value is JournalItem =>
  Boolean(value) &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  typeof (value as JournalItem).title === "string" &&
  typeof (value as JournalItem).image === "string" &&
  typeof (value as JournalItem).link === "string";

const parseItems = (value: unknown, isRtl: boolean): JournalItem[] => {
  if (Array.isArray(value)) {
    const parsed = value
      .filter(isJournalItem)
      .map((item) => ({
        title: item.title.trim(),
        meta: item.meta?.trim() || item.tag?.trim(),
        tag: item.tag?.trim(),
        day: typeof item.day === "string" ? item.day.trim() : undefined,
        month: typeof item.month === "string" ? item.month.trim() : undefined,
        author: typeof item.author === "string" ? item.author.trim() : undefined,
        comments: typeof item.comments === "number" ? item.comments : undefined,
        excerpt: item.excerpt?.trim(),
        image: item.image.trim(),
        link: item.link.trim(),
      }))
      .filter((item) => item.title && item.image && item.link);

    if (parsed.length > 0) {
      return parsed;
    }
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = value
      .split(/\r?\n/)
      .map((line) => line.split("|").map((part) => part.trim()))
      .filter((parts) => parts.some(Boolean))
      .map(([title, meta, image, link, excerpt]) => ({
        title: title || "",
        meta: meta || undefined,
        image: image || "",
        link: link || "/lookbook",
        excerpt: excerpt || undefined,
      }))
      .filter((item) => item.title && item.image && item.link);

    if (parsed.length > 0) {
      return parsed;
    }
  }

  return isRtl ? DEFAULT_ITEMS_RTL : DEFAULT_ITEMS_LTR;
};

const JournalStrip: React.FC<JournalStripProps> = ({ section, settings }) => {
  const location = useLocation();
  const { theme } = useStorefrontTheme();
  const isRtl = theme.direction === "rtl";
  const variant = resolveSectionVariant(
    "JournalStrip",
    settings?.variant || section?.variant,
    "editorial-cards",
  );
  const rawItems = parseItems(settings?.items, isRtl);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const items =
    variant === "farmison-recipes" || variant === "woodmart-organic-blog"
      ? rawItems.slice(0, 6)
      : rawItems.slice(0, 3);
  const title =
    settings?.title || (isRtl ? "من يوميات البوتيك" : "From the Journal");
  const subtitle =
    settings?.subtitle ||
    (isRtl
      ? "محتوى خفيف يضيف نفسًا تحريريًا ناعمًا بين رفوف المنتجات والنشرة البريدية."
      : "A lighter editorial lane that keeps the storefront airy between product shelves and newsletter signup.");
  const hideSubtitle = settings?.hideSubtitle === true;

  if (variant === "woodmart-organic-blog") {
    const scrollBlog = (direction: number) => {
      const el = trackRef.current;
      if (!el) return;
      const step = Math.max(el.clientWidth * 0.6, 320);
      el.scrollBy({ left: direction * step, behavior: "smooth" });
    };

    const defaultDates = isRtl
      ? [
          { day: "23", month: "يوليو" },
          { day: "18", month: "يوليو" },
          { day: "12", month: "يوليو" },
          { day: "05", month: "يوليو" },
        ]
      : [
          { day: "23", month: "JUL" },
          { day: "18", month: "JUL" },
          { day: "12", month: "JUL" },
          { day: "05", month: "JUL" },
        ];

    return (
      <section
        dir={theme.direction}
        data-testid="woodmart-organic-blog"
        className="w-full bg-white py-12 md:py-16"
      >
        <div className="mx-auto max-w-[1222px] px-4 md:px-6">
          <WoodMartOrganicSectionHeader title={title} subtitle={subtitle} />

          <div className="relative">
            <button
              type="button"
              onClick={() => scrollBlog(isRtl ? 1 : -1)}
              aria-label={isRtl ? "المقالات السابقة" : "Previous posts"}
              className="absolute -start-4 top-[30%] z-20 hidden h-10 w-10 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-[#333333] shadow-sm transition-colors hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white md:inline-flex"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d={isRtl ? "m9 18 6-6-6-6" : "m15 18-6-6 6-6"} />
              </svg>
            </button>

            <div
              ref={trackRef}
              className="grid auto-cols-[88%] grid-flow-col gap-6 overflow-x-auto pb-2 scroll-smooth sm:auto-cols-[calc(50%-12px)] lg:auto-cols-[calc(33.333%-16px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {items.map((item, index) => {
                const href = buildStorefrontPath(
                  location.pathname,
                  item.link.startsWith("/") ? item.link : `/${item.link}`,
                  location.search,
                );
                const dateBadge = defaultDates[index % defaultDates.length]!;
                const day = item.day || dateBadge.day;
                const month = item.month || dateBadge.month;
                const categoryLabel =
                  item.meta || (isRtl ? "تغذية عضوية" : "ORGANIC");
                const author =
                  item.author || (isRtl ? "فريق مزرعة" : "Mazra3a Team");
                const commentsCount = item.comments ?? (3 + index);

                return (
                  <article
                    key={`${item.title}-${index}`}
                    className="group flex flex-col bg-white text-center"
                  >
                    <Link
                      to={href}
                      className="relative block aspect-[16/11] w-full overflow-hidden rounded-none bg-[#F8F8F8]"
                    >
                      <img
                        src={item.image}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                      />
                      {/* Floating White Date Square */}
                      <div className="absolute start-3.5 top-3.5 flex min-w-[48px] flex-col items-center justify-center bg-white px-2 py-1.5 text-[#333333] shadow-sm">
                        <span className="font-heading text-lg font-bold leading-none">
                          {day}
                        </span>
                        <span className="mt-0.5 text-[10px] font-semibold text-[#767676]">
                          {month}
                        </span>
                      </div>
                    </Link>

                    {/* Overlapping Green Category Pill */}
                    <div className="relative z-10 -mt-3.5 flex justify-center">
                      <span className="inline-block bg-[#83AC2B] px-3 py-1 text-[11px] font-bold text-white">
                        {categoryLabel}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col items-center px-3 pt-4">
                      <Link to={href}>
                        <h3 className="font-heading text-lg font-bold leading-snug text-[#333333] transition-colors group-hover:text-[#83AC2B]">
                          {item.title}
                        </h3>
                      </Link>

                      {/* Author + Comment Bubble Badge */}
                      <div className="mt-2.5 flex items-center justify-center gap-3 text-[12px] text-[#999999]">
                        <span>
                          {isRtl ? `بواسطة ${author}` : `Posted by ${author}`}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#767676]">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                          </svg>
                          <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#83AC2B] px-1 text-[10px] font-bold text-white">
                            {commentsCount}
                          </span>
                        </span>
                      </div>

                      {item.excerpt ? (
                        <p className="mt-3 line-clamp-3 text-[13px] leading-6 text-[#767676]">
                          {item.excerpt}
                        </p>
                      ) : null}

                      <Link
                        to={href}
                        className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-bold text-[#83AC2B] transition-opacity hover:opacity-80"
                      >
                        <span>{isRtl ? "اقرأ المزيد" : "CONTINUE READING"}</span>
                        <span aria-hidden="true">{isRtl ? "←" : "→"}</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollBlog(isRtl ? -1 : 1)}
              aria-label={isRtl ? "المقالات التالية" : "Next posts"}
              className="absolute -end-4 top-[30%] z-20 hidden h-10 w-10 items-center justify-center rounded-full border border-[#E6E6E6] bg-white text-[#333333] shadow-sm transition-colors hover:border-[#83AC2B] hover:bg-[#83AC2B] hover:text-white md:inline-flex"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d={isRtl ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
              </svg>
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (variant === "farmison-recipes") {
    return (
      <section dir={theme.direction} className="w-full bg-[#F9F9F8] py-12 text-[#1C2B45] md:py-16">
        <div className="mx-auto max-w-[1360px] px-5 md:px-10">
          <div className="mb-6 flex items-baseline justify-between gap-4">
            <h2 className="font-heading text-xl font-bold text-[#1C2B45] md:text-2xl">
              {title}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((item, index) => {
              const href = buildStorefrontPath(
                location.pathname,
                item.link.startsWith("/") ? item.link : `/${item.link}`,
                location.search,
              );
              return (
                <Link key={`${item.title}-${index}`} to={href} className="group block">
                  <article>
                    <div className="aspect-[16/10] overflow-hidden rounded-none bg-[#F1EFE9]">
                      <img
                        src={item.image}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                    <h3 className="mt-3 font-heading text-[15px] font-bold leading-snug text-[#1C2B45] transition-colors group-hover:text-[#945D5E]">
                      {item.title}
                    </h3>
                  </article>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (variant === "vela-customer-testimonials") {
    return (
      <section className="bg-[#fffdfb] py-12 md:py-16">
        <div className="container px-4 md:px-6">
          <div className="mx-auto mb-10 max-w-3xl text-start">
            {settings?.badge ? (
              <span className="inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#0abb45]">
                {String(settings.badge)}
              </span>
            ) : null}
            <h2 className="mt-3 font-heading text-[1.95rem] font-semibold tracking-tight text-[#171717] md:text-[2.4rem]">
              {title}
            </h2>
            {subtitle && !hideSubtitle ? (
              <p className="mt-3 max-w-2xl text-sm leading-7 text-[#6b6b6b] md:text-base">
                {subtitle}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {items.map((item, index) => {
              const href = buildStorefrontPath(
                location.pathname,
                item.link.startsWith("/") ? item.link : `/${item.link}`,
                location.search,
              );

              return (
                <Link
                  key={`${item.title}-${index}`}
                  to={href}
                  className="group flex h-full flex-col rounded-[1.25rem] border border-[#ebe5df] bg-white p-5 shadow-[0_24px_56px_-46px_rgba(18,18,18,0.18)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_30px_70px_-46px_rgba(18,18,18,0.22)]"
                >
                  <p className="text-sm leading-7 text-[#404040]">
                    {item.excerpt}
                  </p>

                  <div className="mt-auto pt-6">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 overflow-hidden rounded-full border border-[#ede3dd] bg-[#f4efea]">
                        <img
                          src={item.image}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-[#171717]">
                          {item.title}
                        </h3>
                        {item.meta ? (
                          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#8a8a8a]">
                            {item.meta}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-[#fdfaf7] py-12 md:py-16">
      <div className="container px-4 md:px-6">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          {settings?.badge ? (
            <span className="inline-flex rounded-full border border-[#e5d8d3] bg-white px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-[#9c7b74]">
              {String(settings.badge)}
            </span>
          ) : null}
          <h2 className="mt-4 font-heading text-[2rem] font-semibold tracking-tight text-[#201916] md:text-[2.45rem]">
            {title}
          </h2>
          <p className="mt-3 text-sm leading-7 text-[#7b6d68] md:text-[15px]">
            {subtitle}
          </p>
        </div>

        <div
          className={`grid gap-6 ${
            variant === "editorial-cards"
              ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
              : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          }`}
        >
          {items.map((item, index) => {
            const href = buildStorefrontPath(
              location.pathname,
              item.link.startsWith("/") ? item.link : `/${item.link}`,
              location.search,
            );

            return (
              <Link
                key={`${item.title}-${index}`}
                to={href}
                className="group block"
              >
                <article className="space-y-4">
                  <div className="overflow-hidden rounded-[1.15rem] bg-[#f0ebe7] shadow-[0_22px_54px_-44px_rgba(45,27,23,0.28)]">
                    <div className="aspect-[15/10] overflow-hidden">
                      <img
                        src={item.image}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 text-start">
                    {item.meta ? (
                      <p className="text-[11px] font-semibold tracking-[0.18em] text-[#b06767]">
                        {item.meta}
                      </p>
                    ) : null}
                    <h3 className="font-heading text-[1.15rem] font-semibold leading-8 text-[#221a18]">
                      {item.title}
                    </h3>
                    {item.excerpt ? (
                      <p className="text-sm leading-7 text-[#716662]">
                        {item.excerpt}
                      </p>
                    ) : null}
                  </div>
                </article>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default JournalStrip;
