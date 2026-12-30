import React, { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { settingRows, settingText } from "./academyData";
import "../../styles/academy-sketch.css";

interface StageItem {
  project: string;
  student: string;
  videoUrl: string;
  imageUrl: string;
}

const isSafeHref = (value: string): boolean => /^(https?:\/\/|\/)/i.test(value.trim());

const PLACEHOLDERS = [
  { title: "هنا فيديو عرض حقيقي من Demo Day", sub: "اسم المشروع، اسم الطالب وسنه" },
  { title: "مشروع طالب", sub: "صورة أو لعبة تتجرب" },
  { title: "مشروع طالب", sub: "صورة أو لعبة تتجرب" },
];

export const SketchStage: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const location = useLocation();
  const isPreview = new URLSearchParams(location.search).has("previewTheme");
  const title = settingText(settings?.["title"], "وفي الآخر بيعرض مشروعه على المسرح.");

  const items = useMemo<StageItem[]>(
    () =>
      settingRows(settings?.["items"])
        .filter((parts) => Boolean(parts[0] || parts[2] || parts[3]))
        .map((parts) => ({
          project: parts[0] ?? "",
          student: parts[1] ?? "",
          videoUrl: parts[2] ?? "",
          imageUrl: parts[3] ?? "",
        })),
    [settings],
  );

  if (items.length === 0 && !isPreview) return null;

  return (
    <section id="stage" className="sk sk-stage" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <h2>{title}</h2>
        <div className="sk-reel">
          {items.length === 0
            ? PLACEHOLDERS.map((slot, index) => (
                <div key={index} className="sk-slot">
                  <b>{slot.title}</b>
                  <span>{slot.sub}</span>
                </div>
              ))
            : items.map((item, index) => {
                const body = (
                  <>
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.project} loading="lazy" />
                    ) : null}
                    <div className="sk-tile-body">
                      {item.project ? <b>{item.project}</b> : null}
                      {item.student ? <span>{item.student}</span> : null}
                    </div>
                  </>
                );
                if (item.videoUrl && isSafeHref(item.videoUrl)) {
                  return (
                    <a
                      key={`${item.project}-${index}`}
                      className="sk-tile"
                      href={item.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {body}
                    </a>
                  );
                }
                return (
                  <div key={`${item.project}-${index}`} className="sk-tile">
                    {body}
                  </div>
                );
              })}
        </div>
      </div>
    </section>
  );
};
