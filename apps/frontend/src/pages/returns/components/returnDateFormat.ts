// One date format for the whole returns area: DD/MM/YYYY with Latin digits,
// matching the DD/MM/YYYY date filters. Time uses Arabic AM/PM with Latin digits.

const toDate = (value: string | number | Date): Date | null => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** 20/12/2026 */
export const formatReturnDate = (value?: string | number | Date | null): string => {
  if (value === null || value === undefined || value === "") return "-";
  const d = toDate(value);
  return d ? d.toLocaleDateString("en-GB") : "-";
};

/** 07:34 م */
export const formatReturnTime = (value?: string | number | Date | null): string => {
  if (value === null || value === undefined || value === "") return "";
  const d = toDate(value);
  return d
    ? d.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "2-digit", minute: "2-digit" })
    : "";
};

/** 20/12/2026 07:34 م */
export const formatReturnDateTime = (value?: string | number | Date | null): string => {
  const date = formatReturnDate(value);
  if (date === "-") return date;
  return `${date} ${formatReturnTime(value)}`;
};
