/** "الآن"، "5 د"، "3 س"، "أمس"، "4 أيام": fits beside a title. */
export function shortAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes < 1) return "الآن";
  if (hours < 1) return `${minutes} د`;
  if (days < 1) return `${hours} س`;
  if (days === 1) return "أمس";
  return days === 2 ? "يومين" : `${days} ${days <= 10 ? "أيام" : "يوم"}`;
}

/** One readable line out of a message: no Markdown marks, tables or line breaks. */
export function plainLine(text: string): string {
  return text
    .replace(/^[|\s:-]+$/gm, ' ')
    .replace(/[*_`#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

/** "الآن" / "قبل ٥ دقائق" / "خلال ٣ ساعات". */
export function relativeAr(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const distance = Math.abs(diff);
  if (distance < 60_000) return "الآن";
  if (distance < 3_600_000) return RELATIVE.format(-Math.round(diff / 60_000), "minute");
  if (distance < 86_400_000) return RELATIVE.format(-Math.round(diff / 3_600_000), "hour");
  return RELATIVE.format(-Math.round(diff / 86_400_000), "day");
}
