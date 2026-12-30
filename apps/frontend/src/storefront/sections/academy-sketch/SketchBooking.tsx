import React, { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { campPrices } from "../../../utils/campPrice";
import { describeDemoLocation, formatDemoDate } from "../glazier/trialBookingOffers";
import { useTrialBooking } from "../glazier/useTrialBooking";
import "../../styles/academy-sketch.css";
import { settingText, useAcademyInfo } from "./academyData";

interface SketchBookingProps {
  settings?: Record<string, unknown>;
}

/** The booking form in pencil dress. What it books, and for how much, is decided in useTrialBooking. */
export const SketchBooking: React.FC<SketchBookingProps> = ({ settings }) => {
  const { data: academy } = useAcademyInfo();
  const bookingSettings = useMemo(() => {
    const names = academy?.branches.map((branch) => branch.name) ?? [];
    const chosen = settings?.["branches"];
    return {
      ...settings,
      branches: Array.isArray(chosen)
        ? (chosen as string[])
        : names.length > 0
          ? [...names, "أونلاين"]
          : undefined,
    };
  }, [academy, settings]);
  const booking = useTrialBooking({ settings: bookingSettings });
  const Title = useLocation().pathname.includes("/registration") ? "h1" : "h2";
  const { isCamp, selectedDemo, selectedPrice, priceTiers, receipt } = booking;

  const title = isCamp ? "احجز مكان في المعسكر" : settingText(settings?.["title"], "احجز تقييم مجاني");
  const subtitle = isCamp
    ? selectedDemo?.description || ""
    : settingText(settings?.["subtitle"], "45 دقيقة، حضوري أو أونلاين. بنشوف بيفكر إزاي ونحدد المستوى المناسب.");

  return (
    <section id="book" aria-label={title} className="sk sk-book" dir="rtl">
      <div className="sk-wrap">
        <div>
          <Title className="sk-title">{title}</Title>
          {subtitle ? <p className="sk-lead">{subtitle}</p> : null}
          {isCamp && priceTiers.length > 1 ? (
            <ul className="sk-prices">
              {priceTiers.map((tier) => (
                <li
                  key={tier.ageFrom}
                  className={
                    booking.age !== null && (booking.age < tier.ageFrom || booking.age > tier.ageTo)
                      ? "sk-dim"
                      : undefined
                  }
                >
                  <span>
                    من {tier.ageFrom} إلى {tier.ageTo} سنة
                  </span>
                  <b>{booking.priceLabel(tier.price)}</b>
                </li>
              ))}
            </ul>
          ) : isCamp ? (
            <p className="sk-price">{booking.priceLabel(campPrices(selectedDemo)[0])}</p>
          ) : null}
        </div>

        {receipt ? (
          <div className="sk-receipt" role="status" data-testid="sketch-booking-success">
            <h3>
              {receipt.kind === "request"
                ? "وصلنا طلبك"
                : receipt.kind === "camp"
                  ? "مكانه اتسجل في المعسكر"
                  : "التقييم اتحجز"}
            </h3>
            <p>
              {receipt.kind === "request"
                ? `شكرًا ${booking.parentName}. هنكلمك نحدد ميعاد التقييم المجاني لـ ${booking.studentName}.`
                : `شكرًا ${booking.parentName}. ${booking.studentName} متسجل في ${receipt.demoTitle ?? ""}${
                    receipt.scheduledAt ? `، ${formatDemoDate(receipt.scheduledAt)}` : ""
                  }.`}
              {receipt.price ? ` الاشتراك ${receipt.price}.` : ""}
              {receipt.kind === "request"
                ? ""
                : receipt.whatsappSent
                  ? " التأكيد هيوصلك على واتساب."
                  : " هنكلمك نأكد الميعاد."}
            </p>
            <div className="sk-actions">
              {booking.whatsappUrl ? (
                <a className="sk-btn" href={booking.whatsappUrl} target="_blank" rel="noopener noreferrer">
                  كلمنا على واتساب
                </a>
              ) : null}
              <button type="button" className="sk-link" onClick={booking.reset}>
                سجّل طفل تاني
              </button>
            </div>
          </div>
        ) : (
          <form className="sk-form" onSubmit={booking.submit} noValidate>
            {booking.camps.length > 0 ? (
              <div className="sk-choice sk-wide" role="group" aria-label="نوع الحجز">
                {[
                  { id: "free", label: "تقييم المستوى", price: "مجانًا" },
                  { id: "camp", label: "المعسكر", price: booking.campPriceLabel },
                ].map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    aria-pressed={(choice.id === "camp") === isCamp}
                    onClick={() => booking.setOffer(choice.id)}
                  >
                    <b>{choice.label}</b>
                    <span>{choice.price}</span>
                  </button>
                ))}
              </div>
            ) : null}

            <label className="sk-field">
              <span>اسم ولي الأمر</span>
              <input
                name="parentName"
                autoComplete="name"
                required
                value={booking.parentName}
                onChange={(event) => booking.setParentName(event.target.value)}
              />
            </label>
            <label className="sk-field">
              <span>رقم الواتساب</span>
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                required
                placeholder="010xxxxxxxx"
                value={booking.phone}
                onChange={(event) => booking.setPhone(event.target.value)}
              />
            </label>
            <label className="sk-field">
              <span>اسم الطفل</span>
              <input
                name="studentName"
                required
                value={booking.studentName}
                onChange={(event) => booking.setStudentName(event.target.value)}
              />
            </label>
            <label className="sk-field">
              <span>السن</span>
              <input
                name="studentAge"
                inputMode="numeric"
                maxLength={2}
                required
                value={booking.ageInput}
                onChange={(event) => booking.setAgeInput(event.target.value)}
              />
            </label>

            {booking.dates.length > 0 ? (
              <label className="sk-field sk-wide">
                <span>{isCamp ? "ميعاد المعسكر" : "ميعاد التقييم"}</span>
                <select
                  name="demoDayId"
                  value={selectedDemo?.id ?? ""}
                  onChange={(event) => booking.setSelectedDemoId(event.target.value)}
                >
                  {booking.dates.map((demo) => (
                    <option key={demo.id} value={demo.id}>
                      {formatDemoDate(demo.scheduledAt)}، {describeDemoLocation(demo).split(" — ")[0]}
                      {typeof demo.spotsLeft === "number" ? `، فاضل ${demo.spotsLeft} مكان` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="sk-field sk-wide">
                <span>المكان</span>
                <select
                  name="place"
                  value={booking.place.label}
                  onChange={(event) => booking.setPlace(event.target.value)}
                >
                  {booking.places.map((choice) => (
                    <option key={choice.label} value={choice.label}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {booking.companyError || booking.formError ? (
              <p className="sk-error sk-wide" role="alert">
                {booking.companyError || booking.formError}
              </p>
            ) : null}

            <button
              type="submit"
              className="sk-btn sk-wide"
              disabled={booking.submitting || booking.loading || Boolean(booking.companyError)}
            >
              {booking.submitting
                ? "بنسجل…"
                : isCamp
                  ? `سجّل في المعسكر${selectedPrice ? ` (${selectedPrice})` : ""}`
                  : selectedDemo
                    ? "احجز التقييم المجاني"
                    : "اطلب التقييم المجاني"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
};
