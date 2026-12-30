import React, { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { campPrices, campPriceTiers } from "../../../utils/campPrice";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { splitOffers, type DemoDayOption } from "../glazier/trialBookingOffers";
import { registrationSearch, settingText, useUpcomingEvents } from "./academyData";
import "../../styles/academy-sketch.css";

const CAIRO_TZ = "Africa/Cairo";

const formatCairo = (iso: string, options: Intl.DateTimeFormatOptions): string => {
  try {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { ...options, timeZone: CAIRO_TZ }).format(date);
  } catch {
    return "";
  }
};

const cairoDayKey = (iso: string): string => {
  try {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: CAIRO_TZ,
    }).format(date);
  } catch {
    return "";
  }
};

const placeOf = (camp: DemoDayOption): string =>
  camp.locationType === "ONLINE" ? "أونلاين" : camp.branchName?.trim() || "أونلاين";

/** What every date of the camp says about it. A line about one date only would be wrong over the whole table. */
const sharedDescription = (camps: DemoDayOption[]): string => {
  const sentences = camps.map((camp) =>
    String(camp.description ?? "")
      .split(/\.\s*/)
      .map((sentence) => sentence.trim())
      .filter(Boolean),
  );
  return (sentences[0] ?? [])
    .filter((sentence) => sentences.every((list) => list.includes(sentence)))
    .map((sentence) => `${sentence}.`)
    .join(" ");
};

export const SketchCampDates: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const location = useLocation();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const { data: events } = useUpcomingEvents();
  const currency = storefrontSettings?.company?.currency || "EGP";

  const camps = useMemo(() => {
    const now = Date.now();
    return splitOffers(events ?? [])
      .camps.filter((camp) => {
        const ts = new Date(camp.scheduledAt).getTime();
        return Number.isFinite(ts) && ts > now;
      })
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [events]);

  const table = useMemo(() => {
    const places = [...new Set(camps.map(placeOf))].sort((a, b) => {
      if (a === "أونلاين") return 1;
      if (b === "أونلاين") return -1;
      return 0;
    });
    const days = new Set(camps.map((camp) => cairoDayKey(camp.scheduledAt)).filter(Boolean));
    const multipleDays = days.size > 1;

    const rowMap = new Map<
      string,
      { timeLabel: string; dayLabel: string; order: number; cells: Record<string, DemoDayOption> }
    >();
    camps.forEach((camp) => {
      const timeLabel = formatCairo(camp.scheduledAt, {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      const dayKey = cairoDayKey(camp.scheduledAt);
      const dayLabel = multipleDays
        ? formatCairo(camp.scheduledAt, { weekday: "short", day: "numeric", month: "short" })
        : "";
      const key = multipleDays ? `${dayKey}|${timeLabel}` : timeLabel;
      const existing = rowMap.get(key) ?? {
        timeLabel: timeLabel || "موعد",
        dayLabel,
        order: new Date(camp.scheduledAt).getTime(),
        cells: {},
      };
      const place = placeOf(camp);
      if (!existing.cells[place]) {
        existing.cells[place] = camp;
      }
      rowMap.set(key, existing);
    });

    const rows = [...rowMap.entries()]
      .sort(([, a], [, b]) => a.order - b.order)
      .map(([key, row]) => ({ key, ...row }));

    return { places, rows };
  }, [camps]);

  if (camps.length === 0) return null;

  const firstCamp = camps[0]!;
  const startLabel = formatCairo(firstCamp.scheduledAt, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const title = settingText(
    settings?.["title"],
    startLabel ? `المعسكر بيبدأ ${startLabel}` : "مواعيد المعسكر",
  );
  const description = settingText(settings?.["subtitle"], sharedDescription(camps));
  const priceSource = camps.find((camp) => campPrices(camp).length > 0) ?? firstCamp;
  const tiers = campPriceTiers(priceSource);
  const singlePrice = campPrices(priceSource)[0];

  return (
    <section id="camp" className="sk sk-camp" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <h2>{title}</h2>
        {description ? <p className="sk-lead">{description}</p> : null}
        {tiers.length > 0 ? (
          <ul className="sk-camp-prices">
            {tiers.map((tier) => (
              <li key={`${tier.ageFrom}-${tier.ageTo}`}>
                من <bdi className="sk-num">{tier.ageFrom}</bdi> إلى{" "}
                <bdi className="sk-num">{tier.ageTo}</bdi> سنة:{" "}
                <bdi className="sk-num">{formatStorefrontCurrency(tier.price, currency)}</bdi>
              </li>
            ))}
          </ul>
        ) : singlePrice ? (
          <p className="sk-camp-prices">
            الاشتراك: <bdi className="sk-num">{formatStorefrontCurrency(singlePrice, currency)}</bdi>
          </p>
        ) : null}

        <div className="sk-slots-wrap">
          <table className="sk-slots">
            <thead>
              <tr>
                <th>
                  <span className="sk-sr">الميعاد</span>
                </th>
                {table.places.map((place) => (
                  <th key={place} scope="col">
                    {place}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">
                    {row.dayLabel ? <span className="sk-slot-day">{row.dayLabel}</span> : null}
                    <bdi className="sk-num">{row.timeLabel}</bdi>
                  </th>
                  {table.places.map((place) => {
                    const camp = row.cells[place];
                    if (!camp) {
                      return (
                        <td key={place}>
                          <span className="sk-slot-empty">-</span>
                        </td>
                      );
                    }
                    const spots =
                      typeof camp.spotsLeft === "number" && Number.isFinite(camp.spotsLeft)
                        ? camp.spotsLeft
                        : null;
                    const href = buildStorefrontPath(
                      location.pathname,
                      `/registration${registrationSearch(location.search, {
                        type: "camp",
                        event: camp.id,
                      })}`,
                      location.search,
                    );
                    return (
                      <td key={place}>
                        <Link
                          className="sk-slot-link"
                          to={href}
                          aria-label={
                            spots !== null
                              ? `${place}، ${row.dayLabel ? `${row.dayLabel}، ` : ""}${row.timeLabel}، فاضل ${spots} مكان`
                              : `${place}، ${row.dayLabel ? `${row.dayLabel}، ` : ""}${row.timeLabel}`
                          }
                        >
                          {spots !== null ? (
                            <>
                              <b className="sk-num">{spots}</b>
                              <span>مكان فاضي</span>
                            </>
                          ) : (
                            <span>احجز</span>
                          )}
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
