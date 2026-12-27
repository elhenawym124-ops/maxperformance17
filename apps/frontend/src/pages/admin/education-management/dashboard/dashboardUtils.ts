// Safe Date Formatter helper
export const formatSafeDateTime = (dateStr?: string | null, isEn = false) => {
  if (!dateStr) return { date: "…", time: "…" };
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { date: dateStr, time: "…" };
  return {
    date: d.toLocaleDateString(isEn ? "en-US" : "ar-EG"),
    time: d.toLocaleTimeString(isEn ? "en-US" : "ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};
