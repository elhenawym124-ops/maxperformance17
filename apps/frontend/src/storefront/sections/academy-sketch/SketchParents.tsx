import React, { useMemo } from "react";
import { settingRows, settingText } from "./academyData";
import "../../styles/academy-sketch.css";

const DEFAULT_ITEMS: string[][] = [
  ["الحصص والحضور", "كل حصة حضرها أو غابها، والمواعيد الجاية."],
  ["الدرجات والشهادات", "نتيجة كل اختبار، والشهادة تتحمّل PDF."],
  ["الأقساط والإيصالات", "الدفع أونلاين، وإيصال لكل دفعة."],
  ["تغيير ميعاد حصة", "طلب يتبعت للأكاديمية من غير مكالمة."],
];

export const SketchParents: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const title = settingText(settings?.["title"], "وإنت متابع من موبايلك.");
  const ctaText = settingText(settings?.["ctaText"], "دخول ولي الأمر");
  const ctaLink = settingText(settings?.["ctaLink"], "/parent/login");

  const items = useMemo(() => {
    const parsed = settingRows(settings?.["items"]).filter((parts) => Boolean(parts[0]));
    return parsed.length > 0 ? parsed : DEFAULT_ITEMS;
  }, [settings]);

  return (
    <section id="parents" className="sk sk-parents" dir="rtl" aria-label={title}>
      <div className="sk-wrap">
        <div>
          <h2>{title}</h2>
          <a className="sk-login-link" href={ctaLink}>
            {ctaText}
          </a>
        </div>
        <dl className="sk-dl">
          {items.map((parts, index) => (
            <div key={`${parts[0]}-${index}`}>
              <dt>{parts[0]}</dt>
              {parts[1] ? <dd>{parts[1]}</dd> : null}
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
};
