/** Arabic copy with Latin digits — money, dates and IDs must read the same everywhere. */
const AR_LATIN = "ar-EG-u-nu-latn";

export const formatDate = (value?: string | null): string => {
  if (!value) return "";
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "";
  return new Date(parsed).toLocaleDateString(AR_LATIN, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const formatLongDate = (value?: string | null): string => {
  if (!value) return "";
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "";
  return new Date(parsed).toLocaleDateString(AR_LATIN, {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

export const formatTime = (value?: string | null): string => {
  if (!value) return "";
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "";
  return new Date(parsed).toLocaleTimeString(AR_LATIN, {
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatMonth = (month: string): string => {
  const [year, monthIndex] = month.split("-").map(Number);
  if (!year || !monthIndex) return month;
  return new Date(year, monthIndex - 1, 1).toLocaleDateString(AR_LATIN, {
    month: "long",
    year: "numeric",
  });
};

export const shiftMonth = (month: string, delta: number): string => {
  const [year, monthIndex] = month.split("-").map(Number);
  if (!year || !monthIndex) return month;
  const date = new Date(year, monthIndex - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};
