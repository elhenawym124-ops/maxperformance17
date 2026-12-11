/**
 * أسماء قوالب ميتا الخام بتيجي زي `education_demo_day_registeredmwqeonyg`
 * (snake_case طويل + هاش). بنعرضها مقروءة بدل ما تطلع كنص تقني في فقاعة الرسالة.
 * الأسماء القصيرة/العادية بتفضل زي ما هي.
 */
export const formatTemplateLabel = (raw: string): string => {
  const value = String(raw || "").trim();
  if (!/^[a-z0-9_]{20,}$/i.test(value)) return value;
  const withoutHash = value.replace(/mw[a-z0-9]{5,}$/i, "");
  const words = withoutHash.split("_").filter(Boolean);
  if (!words.length) return value;
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
};

export default formatTemplateLabel;
