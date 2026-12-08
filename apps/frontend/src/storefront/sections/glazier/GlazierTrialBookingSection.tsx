import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, CalendarDays, PhoneCall, Loader2 } from "lucide-react";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { useStorefrontTheme } from "../../engine/ThemeProvider";
import { buildStorefrontPath } from "../../utils/paths";
import { buildApiUrl } from "../../../utils/urlHelper";
import "../../styles/academy-stage.css";

interface TrackChoice {
  id: string;
  label: string;
  ageRange: string;
  summary: string;
}

interface DemoDayOption {
  id: string;
  title: string;
  scheduledAt: string;
  durationMinutes?: number;
  locationType?: string;
  room?: string | null;
  branchName?: string | null;
  branchCity?: string | null;
  capacity?: number;
  spotsLeft?: number;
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

// «10–13» → 10 (بنبعت أقل سن في الفئة بدل ما نبعت نص مش رقم)
const parseAge = (value: string): number | null => {
  const match = String(value || "").match(/\d+/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
};

const formatDemoDate = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString("ar-EG-u-nu-latn", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
};

const describeDemoLocation = (demo: DemoDayOption): string => {
  if (demo.locationType === "ONLINE") return "أونلاين — فصل تفاعلي مباشر";
  const place = demo.branchName || "مقر الأكاديمية";
  const extra = demo.room ? ` (${demo.room})` : "";
  return `${place}${extra}`;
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
    [key: string]: unknown;
  };
}

/**
 * Free evaluation / demo-day booking screen (replaces the legacy membership form on /registration).
 * Books into a real scheduled demo day via the public demo-day API — no hardcoded slots.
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
  const [studentAge, setStudentAge] = useState(matchedTrack.ageRange);
  const [selectedTrack, setSelectedTrack] = useState(matchedTrack.id);
  const [demoDays, setDemoDays] = useState<DemoDayOption[]>([]);
  const [selectedDemoId, setSelectedDemoId] = useState<string>("");
  const [demosLoading, setDemosLoading] = useState(true);
  const [demosError, setDemosError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    studentCode?: string;
    demoTitle?: string;
    scheduledAt?: string | null;
    whatsappSent?: boolean;
  } | null>(null);

  // جلب مواعيد الديمو داي الحقيقية المتاحة للشركة
  useEffect(() => {
    if (!companyId) {
      setDemosLoading(false);
      setDemosError("تعذر تحديد المتجر الحالي، برجاء إعادة تحميل الصفحة.");
      return;
    }
    let cancelled = false;
    setDemosLoading(true);
    setDemosError(null);
    fetch(buildApiUrl(`education/demo-day/public/upcoming?companyId=${encodeURIComponent(companyId)}`))
      .then((res) => res.json())
      .then((payload) => {
        if (cancelled) return;
        if (!payload?.success) throw new Error(payload?.error || "تعذر جلب المواعيد المتاحة");
        const list: DemoDayOption[] = Array.isArray(payload.data) ? payload.data : [];
        setDemoDays(list);
        setSelectedDemoId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id || ""));
      })
      .catch((err: Error) => {
        if (!cancelled) setDemosError(err.message || "تعذر جلب المواعيد المتاحة");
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
      setStudentAge(nextMatch.ageRange);
    }
  }, [trackChoices, urlTrack]);

  const resolvedTrackObj = trackChoices.find((item) => item.id === selectedTrack) || trackChoices[1];
  const selectedDemo = useMemo(
    () => demoDays.find((demo) => demo.id === selectedDemoId) || null,
    [demoDays, selectedDemoId],
  );

  const resolvedWaPhone = normalizeWaDigits(
    settings?.whatsappPhone ||
      (storefrontSettings?.storefront?.settings?.["whatsappPhone"] as string) ||
      storefrontSettings?.company?.phone,
  );

  const whatsappConfirmUrl = useMemo(() => {
    if (!resolvedWaPhone) return "";
    const text = [
      `حجز حصة تقييم مجانية — ${storefrontSettings?.company?.name || "الأكاديمية"}`,
      `ولي الأمر: ${parentName || "-"}`,
      `رقم التواصل: ${phone || "-"}`,
      `اسم الطالب: ${studentName || "-"}`,
      `الفئة العمرية: ${studentAge} سنوات`,
      `المسار: ${resolvedTrackObj.label}`,
      selectedDemo ? `الموعد المختار: ${selectedDemo.title} — ${formatDemoDate(selectedDemo.scheduledAt)}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    return `https://wa.me/${resolvedWaPhone}?text=${encodeURIComponent(text)}`;
  }, [
    parentName,
    phone,
    resolvedTrackObj.label,
    resolvedWaPhone,
    selectedDemo,
    storefrontSettings?.company?.name,
    studentAge,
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

    if (!selectedDemo) {
      setFormError("لا يوجد موعد ديمو داي متاح للحجز حالياً، برجاء مراسلتنا على واتساب.");
      return;
    }

    setSubmitting(true);
    try {
      const utmSource = searchParams.get("utm_source") || searchParams.get("source") || undefined;
      const utmCampaign = searchParams.get("utm_campaign") || searchParams.get("campaign") || undefined;

      const response = await fetch(
        buildApiUrl(`education/demo-day/public/${encodeURIComponent(selectedDemo.id)}/register?companyId=${encodeURIComponent(companyId)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentName: studentName.trim(),
            guardianName: parentName.trim(),
            phone: cleanPhone,
            age: parseAge(studentAge),
            notes: [
              `المسار: ${resolvedTrackObj.label}`,
              `الفئة العمرية: ${studentAge}`,
              `نظام الحضور: ${describeDemoLocation(selectedDemo)}`,
            ].join(" | "),
            utm_source: utmSource,
            utm_campaign: utmCampaign,
            landingUrl: window.location.href,
          }),
        },
      );

      const payload = await response.json().catch(() => null);
      if (response.ok && payload?.success) {
        setSubmittedReceipt({
          studentCode: payload?.data?.studentCode,
          demoTitle: payload?.data?.title || selectedDemo.title,
          scheduledAt: payload?.data?.scheduledAt || selectedDemo.scheduledAt,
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

  const title =
    typeof settings?.title === "string" && settings.title.trim()
      ? settings.title.trim()
      : "احجز حصة التقييم المجانية";
  const subtitle =
    typeof settings?.subtitle === "string" && settings.subtitle.trim()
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
                      تم تأكيد حجز التقييم بنجاح
                    </h2>
                    <p className="glazier-muted text-sm leading-relaxed">
                      شكراً أستاذ/ة {parentName}. تم تسجيل الطالب ({studentName}) في{" "}
                      <bdi>{submittedReceipt.demoTitle}</bdi>
                      {submittedReceipt.scheduledAt
                        ? ` — ${formatDemoDate(submittedReceipt.scheduledAt)}`
                        : ""}
                      .
                      {submittedReceipt.whatsappSent
                        ? " سيصلك تأكيد الموعد على واتساب."
                        : " سيتواصل معك فريق الأكاديمية لتأكيد الموعد."}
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
                      <span>تأكيد الموعد مباشرة عبر واتساب</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedReceipt(null);
                      setParentName("");
                      setPhone("");
                      setStudentName("");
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
                        const match = trackChoices.find((c) => c.id === val);
                        if (match) setStudentAge(match.ageRange);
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
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-bold glazier-heading">
                    الفئة العمرية للطالب
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { age: "6–9", label: "تأسيس مبكر", trackId: "juniors" },
                      { age: "10–13", label: "صنّاع التطبيقات", trackId: "builders" },
                      { age: "14–17", label: "مسار بايثون والريادة", trackId: "founders" },
                    ].map((opt) => {
                      const active = studentAge === opt.age;
                      return (
                        <button
                          key={opt.age}
                          type="button"
                          onClick={() => {
                            setStudentAge(opt.age);
                            setSelectedTrack(opt.trackId);
                          }}
                          className={`glazier-frame min-h-[54px] p-2.5 text-center transition-colors ${
                            active ? "glazier-pane-cobalt" : "glazier-seeded"
                          }`}
                        >
                          <div className="font-mono tabular-nums text-sm font-bold">
                            <bdi dir="ltr">{opt.age}</bdi>
                          </div>
                          <div className="text-[11px] opacity-85">{opt.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* موعد الديمو داي — بيانات حقيقية من جدول فعاليات الشركة */}
                <div className="space-y-2">
                  <label
                    htmlFor="glazier-demo-select"
                    className="block text-xs font-bold glazier-heading"
                  >
                    موعد جلسة التقييم (ديمو داي)
                  </label>

                  {demosLoading ? (
                    <div className="glazier-frame flex min-h-[48px] items-center gap-2 px-4 text-xs glazier-muted">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>جارٍ تحميل المواعيد المتاحة…</span>
                    </div>
                  ) : demosError ? (
                    <div role="alert" className="glazier-frame glazier-pane-berry px-4 py-3 text-xs font-bold">
                      {demosError}
                    </div>
                  ) : demoDays.length === 0 ? (
                    <div className="glazier-frame glazier-seeded space-y-2 px-4 py-3">
                      <div className="text-xs font-bold">لا توجد مواعيد ديمو داي متاحة للحجز حالياً</div>
                      <p className="text-[11px] opacity-80">
                        سجّل بياناتك في واتساب وسنبلغك بأول موعد متاح.
                      </p>
                    </div>
                  ) : (
                    <select
                      id="glazier-demo-select"
                      name="demoDayId"
                      required
                      value={selectedDemoId}
                      onChange={(e) => setSelectedDemoId(e.target.value)}
                      className="glazier-frame w-full min-h-[48px] px-4 text-sm font-medium bg-white focus:outline-none"
                    >
                      {demoDays.map((demo) => (
                        <option key={demo.id} value={demo.id}>
                          {demo.title} — {formatDemoDate(demo.scheduledAt)} — {describeDemoLocation(demo)}
                          {typeof demo.spotsLeft === "number" ? ` — متبقي ${demo.spotsLeft} مقعد` : ""}
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedDemo ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] glazier-muted">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" aria-hidden="true" />
                        <bdi>{describeDemoLocation(selectedDemo)}</bdi>
                      </span>
                      {typeof selectedDemo.spotsLeft === "number" ? (
                        <span className="font-mono tabular-nums">
                          متبقي <bdi dir="ltr">{selectedDemo.spotsLeft}</bdi> من{" "}
                          <bdi dir="ltr">{selectedDemo.capacity ?? "-"}</bdi> مقعد
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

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
                    disabled={submitting || demosLoading || !selectedDemo}
                    className="glazier-pane-cobalt glazier-frame flex-1 min-h-[52px] px-6 py-3 text-sm sm:text-base font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>{submitting ? "جارٍ تسجيل الطلب..." : "تأكيد حجز التقييم المجاني"}</span>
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
