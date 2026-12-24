const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

export function relativeAr(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const distance = Math.abs(diff);
  if (distance < 60_000) return "الآن";
  if (distance < 3_600_000) return RELATIVE.format(-Math.round(diff / 60_000), "minute");
  if (distance < 86_400_000) return RELATIVE.format(-Math.round(diff / 3_600_000), "hour");
  return RELATIVE.format(-Math.round(diff / 86_400_000), "day");
}

/** "19 س" / "4 ي" — the sidebar row has no room for the full phrase. */
export function shortRelativeAr(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "الآن";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} د`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} س`;
  return `${Math.round(diff / 86_400_000)} ي`;
}
