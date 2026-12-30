import React, { useMemo, useState } from "react";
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

/** Address that plays the video inside the page, or null for a link that can only be opened. */
export const videoEmbedUrl = (value: string): string | null => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|web)\./, "");
  if (host === "facebook.com" && /\/(reel|videos|watch)\b/.test(url.pathname)) {
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(value)}&show_text=false&autoplay=true`;
  }
  const youtubeId =
    host === "youtu.be"
      ? url.pathname.slice(1)
      : host === "youtube.com"
        ? url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/)?.[1]
        : "";
  return youtubeId && /^[\w-]+$/.test(youtubeId)
    ? `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1`
    : null;
};

const PLACEHOLDERS = [
  { title: "هنا فيديو عرض حقيقي من Demo Day", sub: "اسم المشروع، اسم الطالب وسنه" },
  { title: "مشروع طالب", sub: "صورة أو لعبة تتجرب" },
  { title: "مشروع طالب", sub: "صورة أو لعبة تتجرب" },
];

export const SketchStage: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const location = useLocation();
  const isPreview = new URLSearchParams(location.search).has("previewTheme");
  const title = settingText(settings?.["title"], "وفي الآخر بيقف ويعرض شغله.");
  const [playing, setPlaying] = useState<number | null>(null);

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
        <div
          className={items.length === 0 ? "sk-reel" : "sk-videos"}
          style={{ ["--sk-cols" as string]: String(Math.min(items.length, 4)) }}
        >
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
                      <img src={item.imageUrl} alt="" loading="lazy" />
                    ) : null}
                    {item.videoUrl ? (
                      <svg className="sk-play" viewBox="0 0 48 48" aria-hidden="true">
                        <circle cx="24" cy="24" r="24" />
                        <path d="M19 15v18l15-9z" />
                      </svg>
                    ) : null}
                    <span className="sk-tile-body">
                      {item.project ? <b>{item.project}</b> : null}
                      {item.student ? <span>{item.student}</span> : null}
                    </span>
                  </>
                );
                const embed = videoEmbedUrl(item.videoUrl);
                if (embed && playing === index) {
                  return (
                    <div key={`${item.project}-${index}`} className="sk-tile">
                      <iframe
                        src={embed}
                        title={item.project || "فيديو طالب"}
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        allowFullScreen
                      />
                    </div>
                  );
                }
                if (embed) {
                  return (
                    <button
                      key={`${item.project}-${index}`}
                      type="button"
                      className="sk-tile"
                      aria-label={`شغّل الفيديو: ${item.project || "مشروع طالب"}`}
                      onClick={() => setPlaying(index)}
                    >
                      {body}
                    </button>
                  );
                }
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
