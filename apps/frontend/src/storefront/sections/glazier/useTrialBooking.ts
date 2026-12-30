import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { campAgeLimit, campPriceForAge, campPrices, campPriceTiers } from "../../../utils/campPrice";
import { buildApiUrl } from "../../../utils/urlHelper";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { formatStorefrontCurrency } from "../../utils/currency";
import {
  describeDemoLocation,
  formatDemoDate,
  placeChoices,
  splitOffers,
  type DemoDayOption,
} from "./trialBookingOffers";

export interface TrialBookingReceipt {
  kind: "assessment" | "camp" | "request";
  price?: string;
  studentCode?: string;
  demoTitle?: string;
  scheduledAt?: string | null;
  whatsappSent?: boolean;
}

interface TrialBookingOptions {
  settings?: { whatsappPhone?: string; branches?: string[]; [key: string]: unknown };
  /** The learning track, on the pages that ask for one. */
  trackLabel?: string;
}

const toAsciiDigits = (value: string): string =>
  value.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));

const normalizeWaDigits = (raw?: string): string => {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("01") && digits.length === 11) return `20${digits.slice(1)}`;
  if (digits.startsWith("20")) return digits;
  return digits;
};

// «١٢» و «12 سنة» → 12
export const parseChildAge = (value: string): number | null => {
  const match = toAsciiDigits(value).match(/\d+/);
  const age = match ? parseInt(match[0], 10) : 0;
  return age >= 3 && age <= 99 ? age : null;
};

/**
 * Everything behind the public booking form, whatever it looks like: a free assessment on an open
 * date, a request on the team's waiting list when there is none, or a paid camp with its price.
 */
export const useTrialBooking = ({ settings, trackLabel }: TrialBookingOptions) => {
  const [searchParams] = useSearchParams();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const companyId = storefrontSettings?.company?.id || "";

  const [parentName, setParentName] = useState("");
  const [phone, setPhone] = useState("");
  const [studentName, setStudentName] = useState("");
  const [ageInput, setAgeInput] = useState(searchParams.get("age") || "");
  const [demoDays, setDemoDays] = useState<DemoDayOption[]>([]);
  const [selectedDemoId, setSelectedDemoId] = useState(searchParams.get("event") || "");
  const [demosLoading, setDemosLoading] = useState(true);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [offer, setOffer] = useState<string>(searchParams.get("type") === "camp" ? "camp" : "free");
  const [place, setPlace] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TrialBookingReceipt | null>(null);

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

  const { assessments, camps } = useMemo(() => splitOffers(demoDays), [demoDays]);
  const isCamp = offer === "camp" && camps.length > 0;
  const dates = isCamp ? camps : assessments;
  const selectedDemo = dates.find((demo) => demo.id === selectedDemoId) || dates[0] || null;
  const places = placeChoices(settings?.branches);
  const resolvedPlace = places.find((choice) => choice.label === place) || places[0]!;
  const priceLabel = (amount?: number | null) =>
    amount ? formatStorefrontCurrency(Number(amount), storefrontSettings?.company?.currency) : "";
  const age = parseChildAge(ageInput);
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
      trackLabel ? `المسار: ${trackLabel}` : null,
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
    trackLabel,
    resolvedWaPhone,
    selectedDemo,
    selectedPrice,
    storefrontSettings?.company?.name,
    age,
    studentName,
  ]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!parentName.trim() || !phone.trim() || !studentName.trim()) {
      setFormError("يرجى إدخال اسم ولي الأمر، رقم الواتساب، واسم الطالب للمتابعة.");
      return;
    }

    const cleanPhone = toAsciiDigits(phone).replace(/[^\d+]/g, "");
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

    // A theme preview runs on the academy's real address: nobody may be booked from it.
    if (searchParams.has("previewTheme")) {
      setFormError("دي معاينة للقالب، والحجز مش بيتسجل منها.");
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
              ...(trackLabel ? [`المسار: ${trackLabel}`] : []),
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
        setReceipt({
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

  const reset = () => {
    setReceipt(null);
    setParentName("");
    setPhone("");
    setStudentName("");
    setAgeInput("");
    setFormError(null);
  };

  return {
    parentName, setParentName, phone, setPhone, studentName, setStudentName, ageInput, setAgeInput, age,
    loading: demosLoading, companyError, camps, isCamp, setOffer, dates, selectedDemo, setSelectedDemoId,
    places, place: resolvedPlace, setPlace, priceLabel, campPriceLabel, priceTiers, selectedPrice,
    submitting, formError, receipt, submit, reset, whatsappUrl: whatsappConfirmUrl,
  };
};
