import React, { useId, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { formatStorefrontCurrency } from "../../utils/currency";
import { buildStorefrontPath } from "../../utils/paths";
import { SketchText } from "./SketchText";
import {
  ageGroups,
  groupForAge,
  registrationSearch,
  settingRows,
  settingText,
  useAcademyInfo,
  type AgeGroup,
} from "./academyData";
import "../../styles/academy-sketch.css";

interface AgeCopyRow {
  from: number;
  to: number;
  text: string;
}

const parseAgeRows = (value: unknown): AgeCopyRow[] =>
  settingRows(value).reduce<AgeCopyRow[]>((acc, parts) => {
    const range = (parts[0] ?? "").match(/(\d+)\s*(?:[-–—]\s*(\d+))?/);
    const text = parts[1] ?? "";
    if (!range || !text) return acc;
    const from = Number(range[1]);
    const to = range[2] ? Number(range[2]) : from;
    if (!Number.isFinite(from) || !Number.isFinite(to)) return acc;
    acc.push({ from: Math.min(from, to), to: Math.max(from, to), text });
    return acc;
  }, []);

const formatGroupMeta = (group: AgeGroup, currency: string): string => {
  const prices = [
    ...new Set(group.levels.map((level) => level.price).filter((p) => Number.isFinite(p) && p > 0)),
  ].sort((a, b) => a - b);
  const hours = [
    ...new Set(
      group.levels
        .map((level) => level.hours)
        .filter((h): h is number => h !== null && Number.isFinite(h) && h > 0),
    ),
  ].sort((a, b) => a - b);

  const priceLine =
    prices.length === 0
      ? ""
      : prices.length === 1
        ? formatStorefrontCurrency(prices[0]!, currency)
        : `من ${prices[0]!.toLocaleString("en-US")} إلى ${formatStorefrontCurrency(prices[prices.length - 1]!, currency)}`;
  const hoursLine =
    hours.length === 0
      ? ""
      : hours.length === 1
        ? `${hours[0]!.toLocaleString("en-US")} ساعات في الشهر`
        : `من ${hours[0]!.toLocaleString("en-US")} إلى ${hours[hours.length - 1]!.toLocaleString("en-US")} ساعات في الشهر`;
  return [priceLine, hoursLine].filter(Boolean).join("، ");
};

const groupLabel = (group: AgeGroup) => `${group.ageFrom} إلى ${group.ageTo} سنة`;

export const SketchAgeHero: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const radioName = useId();
  const location = useLocation();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const { data: academy } = useAcademyInfo();
  const currency = storefrontSettings?.company?.currency || "EGP";

  const title = settingText(settings?.["title"], "طفلك عنده كام سنة؟");
  const subtitle = settingText(
    settings?.["subtitle"],
    "اختار السن وشوف هيبدأ منين. والتقييم المجاني بيحدد المستوى بالظبط.",
  );
  const ctaText = settingText(settings?.["ctaText"], "احجز تقييم مجاني");
  const ctaLink = settingText(settings?.["ctaLink"], "/registration");
  const copyRows = useMemo(() => parseAgeRows(settings?.["items"]), [settings]);

  const groups = useMemo(() => ageGroups(academy?.levels ?? []), [academy?.levels]);
  const [minAge, maxAge] = useMemo(() => {
    if (groups.length === 0) return [6, 17] as const;
    return [
      Math.min(...groups.map((group) => group.ageFrom)),
      Math.max(...groups.map((group) => group.ageTo)),
    ] as const;
  }, [groups]);

  const ages = useMemo(
    () => Array.from({ length: Math.max(1, maxAge - minAge + 1) }, (_, idx) => minAge + idx),
    [minAge, maxAge],
  );

  const [pickedAge, setPickedAge] = useState<number | null>(null);
  const activeAge =
    pickedAge !== null && pickedAge >= minAge && pickedAge <= maxAge
      ? pickedAge
      : ages.includes(9)
        ? 9
        : (ages[0] ?? 9);

  const group = groups.length > 0 ? groupForAge(groups, activeAge) : null;
  const finish =
    ages.length <= 1 ? 0.85 : ((activeAge - minAge) / Math.max(1, maxAge - minAge)) * 0.85;
  const toneColor = group
    ? `var(--sk-${group.tone})`
    : groups.length > 0
      ? "var(--sk-teal)"
      : "var(--sk-sky)";

  const matchedCopy = copyRows.find((row) => activeAge >= row.from && activeAge <= row.to)?.text;
  const firstLevel = group?.levels[0]?.level;
  const lastLevel = group?.levels[group.levels.length - 1]?.level;

  const younger =
    groups.length > 0 && !group
      ? [...groups].filter((g) => g.ageTo < activeAge).sort((a, b) => b.ageTo - a.ageTo)[0] ?? null
      : null;
  const older =
    groups.length > 0 && !group
      ? [...groups].filter((g) => g.ageFrom > activeAge).sort((a, b) => a.ageFrom - b.ageFrom)[0] ?? null
      : null;

  const ctaHref = useMemo(() => {
    if (/^(#|https?:|mailto:|tel:)/i.test(ctaLink)) {
      return buildStorefrontPath(location.pathname, ctaLink, location.search);
    }
    const [base = "/registration", existing = ""] = ctaLink.split("?");
    const extra: Record<string, string> = { age: String(activeAge) };
    new URLSearchParams(existing).forEach((value, key) => {
      if (!(key in extra)) extra[key] = value;
    });
    return buildStorefrontPath(
      location.pathname,
      `${base}${registrationSearch(location.search, extra)}`,
      location.search,
    );
  }, [activeAge, ctaLink, location.pathname, location.search]);

  return (
    <section className="sk sk-hero" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <div>
          <h1>{title}</h1>
          {subtitle ? <p className="sk-sub">{subtitle}</p> : null}
          <fieldset className="sk-ages">
            <legend className="sk-sr">سن الطفل</legend>
            {ages.map((age) => (
              <label key={age}>
                <input
                  type="radio"
                  name={radioName}
                  value={age}
                  checked={age === activeAge}
                  onChange={() => setPickedAge(age)}
                  aria-label={`${age} سنة`}
                />
                <span className="sk-num">{age}</span>
              </label>
            ))}
          </fieldset>
          <Link className="sk-btn" to={ctaHref}>
            {ctaText}
          </Link>
        </div>
        <div className="sk-answer" aria-live="polite">
          <div key={activeAge} className="sk-digit sk-drawn" aria-hidden="true">
            <SketchText
              text={String(activeAge)}
              finish={finish}
              colors={[toneColor]}
              fontSize={500}
              width={activeAge > 9 ? 590 : 330}
              height={350}
            />
          </div>
          <div key={`r-${activeAge}`} className="sk-result sk-in">
            {groups.length === 0 ? (
              matchedCopy ? <b>{matchedCopy}</b> : null
            ) : group ? (
              <>
                <b>{matchedCopy || (firstLevel !== undefined ? `هيبدأ من المستوى ${firstLevel}` : "")}</b>
                {firstLevel !== undefined && lastLevel !== undefined ? (
                  <span>
                    {firstLevel === lastLevel
                      ? `المستوى ${firstLevel}`
                      : `المستويات من ${firstLevel} إلى ${lastLevel}`}
                  </span>
                ) : null}
                <span>
                  <bdi>{formatGroupMeta(group, currency)}</bdi>
                </span>
              </>
            ) : (
              <>
                <b>هنا التقييم هو اللي بيحدد</b>
                {younger || older ? (
                  <span>
                    {younger && older
                      ? `بين مجموعة ${groupLabel(younger)} ومجموعة ${groupLabel(older)}`
                      : younger
                        ? `بعد مجموعة ${groupLabel(younger)}`
                        : older
                          ? `قبل مجموعة ${groupLabel(older)}`
                          : ""}
                  </span>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
