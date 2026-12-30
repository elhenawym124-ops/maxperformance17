import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, PhoneCall } from "lucide-react";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontTheme } from "../../engine/ThemeProvider";
import { buildStorefrontPath } from "../../utils/paths";
import { formatStorefrontCurrency } from "../../utils/currency";
import { campAgeLimit, campPriceForAge, campPrices, campPriceTiers } from "../../../utils/campPrice";
import { buildApiUrl } from "../../../utils/urlHelper";
import { GlazierTrialDateFields } from "./GlazierTrialDateFields";
import {
  describeDemoLocation,
  formatDemoDate,
  placeChoices,
  splitOffers,
  type DemoDayOption,
} from "./trialBookingOffers";
import "../../styles/academy-stage.css";

interface TrackChoice {
  id: string;
  label: string;
  ageRange: string;
  summary: string;
}

const TRACK_CHOICES: TrackChoice[] = [
  {
    id: "juniors",
    label: "التأسيس المنطقي و Scratch",
    ageRange: "6–9",
    summary: "بداية تفاعلية لبناء الألعاب والقصص وفهم المنطق من الحصة الأولى.",
  },
  {
    id: "makers",
    label: "تطبيقات الموبايل و Micro:bit",
    ageRange: "10–13",
    summary: "تطوير تطبيقات أندرويد وربط الكود بالحساسات المادية ومشاريع AI.",
  },
  {
    id: "builders",
    label: "التطبيقات والذكاء الاصطناعي",
    ageRange: "10–13",
    summary: "رؤية حاسوبية، أتمتة ذكية، ومشاريع ويب عملية متدرجة.",
  },
  {
    id: "ai-web",
    label: "الذكاء الاصطناعي وتطوير الويب",
    ageRange: "11–14",
    summary: "بناء مواقع حقيقية ونماذج رؤية حاسوبية بالعمل الجماعي.",
  },
  {
    id: "founders",
    label: "Python Pro و Demo Day",
    ageRange: "14–17",
    summary: "تطوير تطبيقات بايثون احترافية وتجهيز عرض مشروع تخرج حقيقي.",
  },
];

const GENERIC_TRACK_CHOICES: TrackChoice[] = [
  {
    id: "juniors",
    label: "المرحلة التأسيسية",
    ageRange: "6–9",
    summary: "تأسيس المهارات الأولى وبناء قاعدة معرفية قوية بأسلوب تفاعلي.",
  },
  {
    id: "makers",
    label: "المرحلة المتوسطة",
    ageRange: "10–13",
    summary: "تعميق الفهم عبر تطبيقات عملية ومشاريع موجهة بمجموعات صغيرة.",
  },
  {
    id: "ai-web",
    label: "المرحلة المتقدمة",
    ageRange: "11–14",
    summary: "تخصص معمّق وتنفيذ مهام عملية متدرجة بإشراف مباشر.",
  },
  {
    id: "founders",
    label: "مسار الإتقان والاعتماد",
    ageRange: "14–17",
    summary: "مراجعة شاملة واختبارات محاكاة وتقييم ختامي مع شهادة إتمام.",
  },
];

const normalizeWaDigits = (raw?: string): string => {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("01") && digits.length === 11) return `20${digits.slice(1)}`;
  if (digits.startsWith("20")) return digits;
  return digits;
};

// «١٢» و «12 سنة» → 12
const parseAge = (value: string): number | null => {
  const match = value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .match(/\d+/);
  const age = match ? parseInt(match[0], 10) : 0;
  return age >= 3 && age <= 99 ? age : null;
};

export interface GlazierTrialBookingProps {
  section?: {
    variant?: string;
    [key: string]: unknown;
  };
  settings?: {
    title?: string;
    subtitle?: string;
    description?: string;
    whatsappPhone?: string;
    branches?: string[];
    [key: string]: unknown;
  };
}

/**
 * Free evaluation / demo-day booking screen (replaces the legacy membership form on /registration).
 * Books into a real scheduled demo day via the public demo-day API — no hardcoded slots.
 * Paid camps are a separate choice that always shows its price; with no assessment date open,
 * the free assessment becomes a request on the team's waiting list.
 */
export const GlazierTrialBookingSection: React.FC<GlazierTrialBookingProps> = ({
  settings,
}) => {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { theme } = useStorefrontTheme();
  const isGenericEdu = theme?.id === "edu-academy-pro";
  const trackChoices = isGenericEdu ? GENERIC_TRACK_CHOICES : TRACK_CHOICES;
  const { settings: storefrontSettings } = useStorefrontSettings();
  const companyId = storefrontSettings?.company?.id || "";

  const urlTrack = (searchParams.get("track") || "").trim().toLowerCase();
  const matchedTrack = trackChoices.find((item) => item.id === urlTrack) || trackChoices[1];

  const [parentName, setParentName] = useState("");
  const [phone, setPhone] = useState("");
  const [studentName, setStudentName] = useState("");
  const [ageInput, setAgeInput] = useState("");
  const [selectedTrack, setSelectedTrack] = useState(matchedTrack.id);
  const [demoDays, setDemoDays] = useState<DemoDayOption[]>([]);
  const [selectedDemoId, setSelectedDemoId] = useState<string>("");
  const [demosLoading, setDemosLoading] = useState(true);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [offer, setOffer] = useState(searchParams.get("type") === "camp" ? "camp" : "free");
  const [place, setPlace] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    kind: "assessment" | "camp" | "request";
    price?: string;
    studentCode?: string;
    demoTitle?: string;
    scheduledAt?: string | null;
    whatsappSent?: boolean;
  } | null>(null);

  // جلب مواعيد الديمو داي الحقيقية المتاحة للشركة
  useEffect(() => {
    if (!companyId) {
      setDemosLoading(false);
      setCompanyError("تعذر تحديد المتجر الحالي، برجاء إعادة تحميل الصفحة.");
      return;
    }
    let cancelled = false;
    setDemosLoading(true);
    setCompanyError(null);
    fetch(buildApiUrl(`education/demo-day/public/upcoming?companyId=${encodeURIComponent(companyId)}`))
      .then((res) => res.json())
      .then((payload) => {
        if (cancelled) return;
        if (!payload?.success) throw new Error(payload?.error || "تعذر جلب المواعيد المتاحة");
        setDemoDays(Array.isArray(payload.data) ? payload.data : []);
      })
      .catch(() => {
        // من غير مواعيد ولي الأمر يقدر برضه يبعت طلب تقييم
        if (!cancelled) setDemoDays([]);
      })
      .finally(() => {
        if (!cancelled) setDemosLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    const nextMatch = trackChoices.find((item) => item.id === urlTrack);
    if (nextMatch) {
      setSelectedTrack(nextMatch.id);
    }
  }, [trackChoices, urlTrack]);

  const resolvedTrackObj = trackChoices.find((item) => item.id === selectedTrack) || trackChoices[1];
  const { assessments, camps } = useMemo(() => splitOffers(demoDays), [demoDays]);
  const isCamp = offer === "camp" && camps.length > 0;
  const dates = isCamp ? camps : assessments;
  const selectedDemo = dates.find((demo) => demo.id === selectedDemoId) || dates[0] || null;
  const places = placeChoices(settings?.branches);
  const resolvedPlace = places.find((choice) => choice.label === place) || places[0]!;
  const priceLabel = (amount?: number | null) =>
    amount ? formatStorefrontCurrency(Number(amount), storefrontSettings?.company?.currency) : "";
  const age = parseAge(ageInput);
  const allCampPrices = [...new Set(camps.flatMap(campPrices))].sort((a, b) => a - b);
  const campPriceLabel = `${allCampPrices.length > 1 ? "من " : ""}${priceLabel(allCampPrices[0])}`;
  const priceTiers = isCamp ? campPriceTiers(selectedDemo) : [];
  const selectedPrice = isCamp ? priceLabel(campPriceForAge(selectedDemo, age)) : "";

  const resolvedWaPhone = normalizeWaDigits(
    settings?.whatsappPhone ||
      (storefrontSettings?.storefront?.settings?.["whatsappPhone"] as string) ||
      storefrontSettings?.company?.phone,
  );

  const whatsappConfirmUrl = useMemo(() => {
    if (!resolvedWaPhone) return "";
    const text = [
      `${isCamp ? `تسجيل في المعسكر${selectedPrice ? ` (${selectedPrice})` : ""}` : "حجز حصة تقييم مجانية"} — ${storefrontSettings?.company?.name || "الأكاديمية"}`,
      `ولي الأمر: ${parentName || "-"}`,
      `رقم التواصل: ${phone || "-"}`,
      `اسم الطالب: ${studentName || "-"}`,
      `سن الطالب: ${age ?? "-"}`,
      `المسار: ${resolvedTrackObj.label}`,
      selectedDemo
        ? `الموعد المختار: ${selectedDemo.title} — ${formatDemoDate(selectedDemo.scheduledAt)}`
        : `المكان: ${resolvedPlace.label}`,
    ]
      .filter(Boolean)
      .join("\n");
    return `https://wa.me/${resolvedWaPhone}?text=${encodeURIComponent(text)}`;
  }, [
    isCamp,
    parentName,
    phone,
    resolvedPlace.label,
    resolvedTrackObj.label,
    resolvedWaPhone,
    selectedDemo,
    selectedPrice,
    storefrontSettings?.company?.name,
    age,
    studentName,
  ]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!parentName.trim() || !phone.trim() || !studentName.trim()) {
      setFormError("يرجى إدخال اسم ولي الأمر، رقم الواتساب، واسم الطالب للمتابعة.");
      return;
    }

    const cleanPhone = phone.replace(/[^\d+]/g, "");
    if (cleanPhone.length < 10) {
      setFormError("يرجى إدخال رقم واتساب صحيح (مثال: 010xxxxxxxx).");
      return;
    }

    if (age === null) {
      setFormError("يرجى إدخال سن الطالب.");
      return;
    }

    const ageLimit = isCamp ? campAgeLimit(selectedDemo, age) : null;
    if (ageLimit) {
      setFormError(`المعسكر متاح من سن ${ageLimit} سنة.`);
      return;
    }

    setSubmitting(true);
    try {
      const utmSource = searchParams.get("utm_source") || searchParams.get("source") || undefined;
      const utmCampaign = searchParams.get("utm_campaign") || searchParams.get("campaign") || undefined;

      const response = await fetch(
        buildApiUrl(
          `education/demo-day/public/${selectedDemo ? `${encodeURIComponent(selectedDemo.id)}/register` : "request"}?companyId=${encodeURIComponent(companyId)}`,
        ),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentName: studentName.trim(),
            guardianName: parentName.trim(),
            phone: cleanPhone,
            age,
            notes: [
              `المسار: ${resolvedTrackObj.label}`,
              ...(selectedPrice ? [`الاشتراك: ${selectedPrice}`] : []),
              `نظام الحضور: ${selectedDemo ? describeDemoLocation(selectedDemo) : resolvedPlace.label}`,
            ].join(" | "),
            ...(selectedDemo
              ? {}
              : {
                  locationPreference: resolvedPlace.online ? "ONLINE" : "OFFLINE",
                  preferredBranch:
                    resolvedPlace.online || !settings?.branches ? undefined : resolvedPlace.label,
                }),
            utm_source: utmSource,
            utm_campaign: utmCampaign,
            landingUrl: window.location.href,
          }),
        },
      );

      const payload = await response.json().catch(() => null);
      if (response.ok && payload?.success) {
        setSubmittedReceipt({
          kind: !selectedDemo ? "request" : isCamp ? "camp" : "assessment",
          price: selectedPrice,
          studentCode: payload?.data?.studentCode,
          demoTitle: payload?.data?.title || selectedDemo?.title,
          scheduledAt: payload?.data?.scheduledAt || selectedDemo?.scheduledAt,
          whatsappSent: Boolean(payload?.data?.whatsappSent),
        });
        return;
      }

      setFormError(payload?.error || "تعذر إتمام الحجز، برجاء المحاولة مرة أخرى أو مراسلتنا على واتساب.");
    } catch {
      setFormError("تعذر الاتصال بالسيرفر، برجاء المحاولة مرة أخرى أو مراسلتنا على واتساب.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = isCamp
    ? "احجز مكانك في المعسكر"
    : typeof settings?.title === "string" && settings.title.trim()
      ? settings.title.trim()
      : "احجز حصة التقييم المجانية";
  const subtitle = isCamp
    ? selectedDemo?.description || ""
    : typeof settings?.subtitle === "string" && settings.subtitle.trim()
      ? settings.subtitle.trim()
      : typeof settings?.description === "string" && settings.description.trim()
        ? settings.description.trim()
        : "جلسة عملية مدتها 45 دقيقة لتقييم مستوى الطالب وتحديد أنسب مجموعة من بين 15 مستوى.";

  return (
    <section aria-label={title} className="glazier-scope glazier-b w-full" dir="rtl">
      <div className="max-w-7xl mx-auto glazier-xl-x">
        {/* Header Bay */}
        <div className="glazier-b glazier-seeded p-6 sm:p-10 lg:p-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-8 space-y-3">
              <h1 className="glazier-heading text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug">
                {title}
              </h1>
              <p className="glazier-muted text-sm sm:text-base leading-relaxed max-w-2xl">
                {subtitle}
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <Link
                to={buildStorefrontPath(location.pathname, "/collections", location.search)}
                className="glazier-clear glazier-frame inline-flex min-h-[46px] items-center gap-2 px-5 py-2.5 text-sm font-bold"
              >
                <span>{isGenericEdu ? "مراجعة المسارات أولاً" : "مراجعة الـ 15 مستوى أولاً"}</span>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        {/* 2-Bay Booking Architecture */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Right Protocol Bay */}
          <div className="lg:col-span-5 glazier-b lg:border-b-0 glazier-lg-e glazier-chamber p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
            {isCamp ? (
              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold leading-snug">{selectedDemo?.title}</h2>
                {priceTiers.length > 1 ? (
                  <ul className="space-y-1 pt-2">
                    {priceTiers.map((tier) => {
                      const dimmed = age !== null && (age < tier.ageFrom || age > tier.ageTo);
                      return (
                        <li
                          key={tier.ageFrom}
                          className={`flex items-baseline justify-between gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                          <span className="text-sm">
                            من {tier.ageFrom} إلى {tier.ageTo} سنة
                          </span>
                          <span className="text-2xl font-bold tabular-nums">{priceLabel(tier.price)}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="text-3xl font-bold tabular-nums">{priceLabel(campPrices(selectedDemo)[0])}</div>
                )}
              </div>
            ) : (
            <div className="space-y-6">
              <div>
                <div className="text-xs font-mono font-bold tracking-wide opacity-70 mb-2">
                  <bdi dir="ltr">{isGenericEdu ? "ASSESSMENT · DIAGNOSTIC" : "45 MIN · LIVE DIAGNOSTIC"}</bdi>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold leading-snug">
                  {isGenericEdu ? "ماذا يحدث داخل جلسة التقييم المجانية؟" : "ماذا يحدث داخل حصة التقييم المجانية؟"}
                </h2>
              </div>

              <div className="space-y-4">
                {[
                  {
                    step: "01",
                    head: isGenericEdu ? "تحديد المستوى والقدرات الحالية" : "قياس المنطق وطريقة التفكير",
                    body: "أسئلة تفاعلية تناسب عمر الطالب بدون ضغط امتحانات تقليدية.",
                  },
                  {
                    step: "02",
                    head: isGenericEdu ? "نشاط تطبيقي تفاعلي" : "تجربة كود عملية مباشرة",
                    body: isGenericEdu
                      ? "يجرب الطالب نشاطاً تطبيقياً قصيراً يناسب مستواه وتخصص المسار."
                      : "ينفّذ الطالب خطوة حقيقية في Scratch أو Python حسب مستواه الحالي.",
                  },
                  {
                    step: "03",
                    head: "تقرير واضح لولي الأمر",
                    body: isGenericEdu
                      ? "نحدد المسار والمجموعة الأنسب ونعرض المواعيد المتاحة حضورياً أو أونلاين."
                      : "نحدد المستوى الدقيق من بين 15 مستوى ونعرض أنسب موعد حضوري أو أونلاين.",
                  },
                ].map((item) => (
                  <div key={item.step} className="glazier-frame p-4 bg-white/5 border-white/25">
                    <div className="flex items-start gap-3">
                      <span className="font-mono tabular-nums text-xs font-bold opacity-75 pt-0.5">
                        <bdi dir="ltr">{item.step}</bdi>
                      </span>
                      <div className="space-y-1">
                        <div className="text-sm font-bold">{item.head}</div>
                        <p className="text-xs leading-relaxed opacity-80">{item.body}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            )}

            <div className="glazier-pane-cobalt glazier-frame p-5 space-y-1.5">
              <div className="text-xs font-mono tabular-nums opacity-85">
                المسار المحدد: <bdi dir="ltr">{resolvedTrackObj.ageRange} YRS</bdi>
              </div>
              <div className="text-base font-bold">{resolvedTrackObj.label}</div>
              <p className="text-xs leading-relaxed opacity-90">{resolvedTrackObj.summary}</p>
            </div>
          </div>

          {/* Left Booking Form Bay */}
          <div className="lg:col-span-7 glazier-clear p-6 sm:p-8 lg:p-10">
            {submittedReceipt ? (
              <div
                data-testid="glazier-booking-success"
                className="glazier-frame glazier-seeded p-6 sm:p-8 space-y-6"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-7 w-7 shrink-0 text-primary" aria-hidden="true" />
                  <div className="space-y-2">
                    <h2 className="glazier-heading text-xl sm:text-2xl font-bold">
                      {submittedReceipt.kind === "request"
                        ? "وصلنا طلب التقييم"
                        : submittedReceipt.kind === "camp"
                          ? "تم تسجيل مكانك في المعسكر"
                          : "تم تأكيد حجز التقييم بنجاح"}
                    </h2>
                    <p className="glazier-muted text-sm leading-relaxed">
                      {submittedReceipt.kind === "request" ? (
                        <>
                          شكراً أستاذ/ة {parentName}. سيتواصل معك فريق الأكاديمية لتحديد موعد التقييم
                          المجاني للطالب ({studentName}).
                        </>
                      ) : (
                        <>
                          شكراً أستاذ/ة {parentName}. تم تسجيل الطالب ({studentName}) في{" "}
                          <bdi>{submittedReceipt.demoTitle}</bdi>
                          {submittedReceipt.scheduledAt
                            ? ` — ${formatDemoDate(submittedReceipt.scheduledAt)}`
                            : ""}
                          .{submittedReceipt.price ? ` الاشتراك ${submittedReceipt.price}.` : ""}
                          {submittedReceipt.whatsappSent
                            ? " سيصلك تأكيد الموعد على واتساب."
                            : " سيتواصل معك فريق الأكاديمية لتأكيد الموعد."}
                        </>
                      )}
                    </p>
                    {submittedReceipt.studentCode ? (
                      <div className="text-xs font-mono tabular-nums glazier-muted">
                        كود الطالب: <bdi dir="ltr">{submittedReceipt.studentCode}</bdi>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  {whatsappConfirmUrl ? (
                    <a
                      href={whatsappConfirmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glazier-pane-emerald glazier-frame inline-flex min-h-[48px] items-center gap-2 px-5 py-3 text-sm font-bold"
                    >
                      <PhoneCall className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {submittedReceipt.kind === "request" ? "راسلنا على واتساب" : "تأكيد الموعد مباشرة عبر واتساب"}
                      </span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedReceipt(null);
                      setParentName("");
                      setPhone("");
                      setStudentName("");
                      setAgeInput("");
                      setFormError(null);
                    }}
                    className="glazier-clear glazier-frame inline-flex min-h-[48px] items-center px-5 py-3 text-sm font-bold"
                  >
                    تسجيل طالب آخر
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6" noValidate>
                {camps.length > 0 ? (
                  <div role="group" aria-label="نوع الحجز" className="grid grid-cols-2 gap-2">
                    {[
                      { id: "free", label: "تقييم المستوى", price: "مجاناً" },
                      { id: "camp", label: "المعسكر", price: campPriceLabel },
                    ].map((choice) => {
                      const active = (choice.id === "camp") === isCamp;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setOffer(choice.id)}
                          className={`glazier-frame min-h-[60px] p-2.5 text-center transition-colors ${
                            active ? "glazier-pane-cobalt" : "glazier-seeded"
                          }`}
                        >
                          <div className="text-sm font-bold">{choice.label}</div>
                          <div className="text-xs tabular-nums">{choice.price}</div>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label
                      htmlFor="glazier-parent-name"
                      className="block text-xs font-bold glazier-heading"
                    >
                      اسم ولي الأمر
                    </label>
                    <input
                      id="glazier-parent-name"
                      name="parentName"
                      type="text"
                      required
                      placeholder="مثال: م. أحمد محمود"
                      value={parentName}
                      onChange={(e) => setParentName(e.target.value)}
                      className="glazier-frame w-full min-h-[48px] px-4 text-sm font-medium bg-white focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="glazier-parent-phone"
                      className="block text-xs font-bold glazier-heading"
                    >
                      رقم الواتساب للتواصل
                    </label>
                    <input
                      id="glazier-parent-phone"
                      name="phone"
                      type="tel"
                      dir="ltr"
                      required
                      placeholder="010xxxxxxxx"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="glazier-frame w-full min-h-[48px] px-4 text-sm font-mono tabular-nums bg-white text-start focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label
                      htmlFor="glazier-student-name"
                      className="block text-xs font-bold glazier-heading"
                    >
                      اسم الطالب
                    </label>
                    <input
                      id="glazier-student-name"
                      name="studentName"
                      type="text"
                      required
                      placeholder="الاسم الأول والثاني"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="glazier-frame w-full min-h-[48px] px-4 text-sm font-medium bg-white focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="glazier-student-age"
                      className="block text-xs font-bold glazier-heading"
                    >
                      سن الطالب
                    </label>
                    <input
                      id="glazier-student-age"
                      name="studentAge"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      required
                      value={ageInput}
                      onChange={(e) => {
                        setAgeInput(e.target.value);
                        const typed = parseAge(e.target.value);
                        if (typed) setSelectedTrack(typed <= 9 ? "juniors" : typed <= 13 ? "builders" : "founders");
                      }}
                      className="glazier-frame w-full min-h-[48px] px-4 text-sm font-medium tabular-nums bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="glazier-track-select"
                    className="block text-xs font-bold glazier-heading"
                  >
                    المسار المهتم به
                  </label>
                  <select
                    id="glazier-track-select"
                    name="track"
                    value={selectedTrack}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedTrack(val);
                    }}
                    className="glazier-frame w-full min-h-[48px] px-4 text-sm font-medium bg-white focus:outline-none"
                  >
                    {trackChoices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.label} ({choice.ageRange} سنوات)
                      </option>
                    ))}
                  </select>
                </div>

                {companyError ? (
                  <div role="alert" className="glazier-frame glazier-pane-berry px-4 py-3 text-xs font-bold">
                    {companyError}
                  </div>
                ) : (
                  <GlazierTrialDateFields
                    isCamp={isCamp}
                    loading={demosLoading}
                    dates={dates}
                    selectedDemo={selectedDemo}
                    onSelectDemo={setSelectedDemoId}
                    places={places}
                    place={resolvedPlace.label}
                    onPlaceChange={setPlace}
                  />
                )}

                {formError ? (
                  <div
                    role="alert"
                    className="glazier-frame glazier-pane-berry px-4 py-3 text-xs sm:text-sm font-bold"
                  >
                    {formError}
                  </div>
                ) : null}

                <div className="pt-2 flex flex-col sm:flex-row gap-3">
                  <button
                    type="submit"
                    disabled={submitting || demosLoading || Boolean(companyError)}
                    className="glazier-pane-cobalt glazier-frame flex-1 min-h-[52px] px-6 py-3 text-sm sm:text-base font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>
                      {submitting
                        ? "جارٍ تسجيل الطلب..."
                        : isCamp
                          ? `تسجيل في المعسكر${selectedPrice ? ` (${selectedPrice})` : ""}`
                          : selectedDemo
                            ? "تأكيد حجز التقييم المجاني"
                            : "اطلب التقييم المجاني"}
                    </span>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {whatsappConfirmUrl ? (
                    <a
                      href={whatsappConfirmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="glazier-clear glazier-frame min-h-[52px] px-5 py-3 text-sm font-bold inline-flex items-center justify-center gap-2"
                    >
                      <PhoneCall className="h-4 w-4" aria-hidden="true" />
                      <span>أو راسلنا واتساب</span>
                    </a>
                  ) : null}
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
