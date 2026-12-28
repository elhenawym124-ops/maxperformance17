// Latin digits for figures (they sit in the tabular mono font); the unit stays in Arabic text.
export const formatMoney = (value: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(value || 0));

export const formatClock = (iso: string, isEn: boolean): { time: string; period: string } => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { time: "--:--", period: "" };
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  return {
    time: `${h % 12 || 12}:${m}`,
    period: isEn ? (h < 12 ? "AM" : "PM") : h < 12 ? "ص" : "م",
  };
};
