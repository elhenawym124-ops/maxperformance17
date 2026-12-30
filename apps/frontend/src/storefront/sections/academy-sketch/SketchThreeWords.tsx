import React, { useMemo } from "react";
import { SketchText } from "./SketchText";
import { settingRows, settingText } from "./academyData";
import "../../styles/academy-sketch.css";

const LETTER_VARS = [
  "var(--sk-l1)",
  "var(--sk-l2)",
  "var(--sk-l3)",
  "var(--sk-l4)",
  "var(--sk-l5)",
  "var(--sk-l6)",
  "var(--sk-l7)",
  "var(--sk-l8)",
  "var(--sk-l9)",
];

const ROW_OFFSETS = [0, 4, 2];

const DEFAULT_ROWS: string[][] = [
  ["Code", "يكتب الكود بنفسه، من البلوكات لحد Python."],
  ["Startup", "يحوّل مشروعه لفكرة ليها ناس محتاجاها."],
  ["Pitch", "يقف ويشرحها بثقة قدام جمهور."],
];

const rotateColors = (offset: number): string[] =>
  LETTER_VARS.map((_, idx) => LETTER_VARS[(idx + offset) % LETTER_VARS.length]!);

export const SketchThreeWords: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const title = settingText(settings?.["title"], "مش كود وبس.");
  const rows = useMemo(() => {
    const parsed = settingRows(settings?.["items"]).filter((parts) => Boolean(parts[0]));
    return parsed.length > 0 ? parsed : DEFAULT_ROWS;
  }, [settings]);

  return (
    <section className="sk sk-words" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <h2>{title}</h2>
        {rows.map((parts, index) => {
          const word = parts[0] ?? "";
          const caption = parts[1] ?? "";
          const finish = rows.length === 1 ? 1 : 0.05 + (0.95 * index) / (rows.length - 1);
          const offset = ROW_OFFSETS[index] ?? (index * 3) % LETTER_VARS.length;
          const svgWidth = Math.max(240, Math.round(word.length * 72 + 40));

          return (
            <div key={`${word}-${index}`} className="sk-word-row">
              <div className="sk-word-art">
                <span className="sk-sr">{word}</span>
                <SketchText
                  text={word}
                  finish={finish}
                  colors={rotateColors(offset)}
                  fontSize={120}
                  width={svgWidth}
                  height={150}
                />
              </div>
              {caption ? <p>{caption}</p> : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
