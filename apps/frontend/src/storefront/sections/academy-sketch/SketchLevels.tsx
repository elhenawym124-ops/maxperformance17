import React, { useId, useMemo, useState } from "react";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import { formatStorefrontCurrency } from "../../utils/currency";
import { SketchText } from "./SketchText";
import {
  ageGroups,
  plainLevelName,
  settingRows,
  settingText,
  useAcademyInfo,
  type SketchTone,
} from "./academyData";
import "../../styles/academy-sketch.css";

const parseImageList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : String(value ?? "").split("\n"))
    .map((line) => String(line).trim())
    .filter(Boolean);

export const SketchLevels: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const radioName = useId();
  const { settings: storefrontSettings } = useStorefrontSettings();
  const { data: academy } = useAcademyInfo();
  const currency = storefrontSettings?.company?.currency || "EGP";

  const levels = useMemo(
    () => [...(academy?.levels ?? [])].sort((a, b) => a.level - b.level),
    [academy?.levels],
  );
  const groups = useMemo(() => ageGroups(levels), [levels]);
  const images = useMemo(() => parseImageList(settings?.["images"]), [settings]);

  const labelByLevel = useMemo(() => {
    const map = new Map<number, string>();
    settingRows(settings?.["items"]).forEach((parts) => {
      const num = Number((parts[0] ?? "").match(/\d+/)?.[0]);
      const name = parts[1] ?? "";
      if (Number.isFinite(num) && num > 0 && name) {
        map.set(num, name);
      }
    });
    return map;
  }, [settings]);

  const metaByLevel = useMemo(() => {
    const map = new Map<number, { tone: SketchTone; groupIndex: number }>();
    groups.forEach((group, groupIndex) => {
      group.levels.forEach((lv) => {
        map.set(lv.level, { tone: group.tone, groupIndex });
      });
    });
    return map;
  }, [groups]);

  const [pickedLevel, setPickedLevel] = useState<number | null>(null);

  if (levels.length === 0) return null;

  const active = levels.find((lv) => lv.level === pickedLevel) ?? levels[0]!;
  const activeName = labelByLevel.get(active.level) || plainLevelName(active.name);
  const activeMeta = metaByLevel.get(active.level);
  const activeImage = activeMeta ? images[activeMeta.groupIndex] ?? "" : "";
  const title = settingText(settings?.["title"], "الإيد بتثبت مع كل مستوى.");

  const hasAges = active.ageFrom !== null && active.ageTo !== null;
  const hasPrice = Number.isFinite(active.price) && active.price > 0;
  const hasMonths = active.months !== null && active.months > 0;
  const hasHours = active.hours !== null && active.hours > 0;

  return (
    <section id="levels" className="sk sk-levels" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <h2>{title}</h2>
        <fieldset
          className="sk-strip"
          style={{ ["--sk-cols" as string]: String(levels.length) }}
        >
          <legend className="sk-sr">اختار المستوى</legend>
          {levels.map((lv, index) => {
            const label = labelByLevel.get(lv.level) || plainLevelName(lv.name);
            const tone = metaByLevel.get(lv.level)?.tone ?? "sky";
            const finish = levels.length === 1 ? 1 : index / (levels.length - 1);
            return (
              <label key={lv.level}>
                <input
                  type="radio"
                  name={radioName}
                  value={lv.level}
                  checked={lv.level === active.level}
                  onChange={() => setPickedLevel(lv.level)}
                  aria-label={`المستوى ${lv.level}: ${label}`}
                />
                <SketchText
                  text={String(lv.level)}
                  finish={finish}
                  colors={[`var(--sk-${tone})`]}
                  fontSize={88}
                  width={112}
                  height={92}
                />
              </label>
            );
          })}
        </fieldset>

        {groups.length > 0 ? (
          <div
            className="sk-tracks"
            aria-hidden="true"
            style={{ gridTemplateColumns: groups.map((group) => `${group.levels.length}fr`).join(" ") }}
          >
            {groups.map((group) => (
              <span
                key={`${group.ageFrom}-${group.ageTo}`}
                className={`sk-track sk-tone-${group.tone}`}
              >
                من <bdi className="sk-num">{group.ageFrom}</bdi> إلى{" "}
                <bdi className="sk-num">{group.ageTo}</bdi> سنة
              </span>
            ))}
          </div>
        ) : null}

        <div className={activeImage ? "sk-detail" : "sk-detail sk-detail-solo"} aria-live="polite">
          <div>
            <h3>{activeName}</h3>
            {hasAges || hasPrice || hasMonths || hasHours ? (
              <div className="sk-facts">
                {hasAges ? (
                  <div>
                    <b className="sk-num">
                      {active.ageFrom} إلى {active.ageTo}
                    </b>
                    <span>سنة</span>
                  </div>
                ) : null}
                {hasPrice ? (
                  <div>
                    <b className="sk-num">{formatStorefrontCurrency(active.price, currency)}</b>
                    <span>الاشتراك</span>
                  </div>
                ) : null}
                {hasMonths || hasHours ? (
                  <div>
                    {hasMonths ? (
                      <b className="sk-num">{active.months} شهور</b>
                    ) : (
                      <b className="sk-num">{active.hours} ساعات</b>
                    )}
                    {hasMonths && hasHours ? (
                      <span>
                        <bdi className="sk-num">{active.hours}</bdi> ساعات في الشهر
                      </span>
                    ) : (
                      <span>في الشهر</span>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {activeImage ? <img src={activeImage} alt="" width={900} height={600} loading="lazy" /> : null}
        </div>
      </div>
    </section>
  );
};
