export type PeriodPreset =
  | "today" | "yesterday" | "7d" | "30d" | "thisMonth" | "thisWeek" | "90d" | "thisYear" | "custom";

/** Shown as one-tap buttons; the rest sit in the "more" list. */
export const QUICK_PERIODS: PeriodPreset[] = ["today", "yesterday", "7d", "30d", "thisMonth"];
export const MORE_PERIODS: PeriodPreset[] = ["thisWeek", "90d", "thisYear", "custom"];

export const PERIOD_LABEL_KEYS: Record<PeriodPreset, string> = {
  today: "companyDashboard.presets.today",
  yesterday: "companyDashboard.presets.yesterday",
  "7d": "companyDashboard.presets.last7Days",
  "30d": "companyDashboard.presets.last30Days",
  "90d": "companyDashboard.presets.last90Days",
  thisWeek: "companyDashboard.presets.thisWeek",
  thisMonth: "companyDashboard.presets.thisMonth",
  thisYear: "companyDashboard.presets.thisYear",
  custom: "companyDashboard.presets.custom",
};

/** The viewer's own calendar day; toISOString would give yesterday just after midnight in Egypt. */
export const toLocalDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const resolvePeriodDates = (
  period: PeriodPreset,
  custom: { start: string; end: string },
  now = new Date(),
): { startDate?: string; endDate?: string } => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (days: number) =>
    toLocalDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
  const endDate = toLocalDate(today);

  switch (period) {
    case "today": return { startDate: endDate, endDate };
    case "yesterday": return { startDate: daysAgo(1), endDate: daysAgo(1) };
    case "7d": return { startDate: daysAgo(6), endDate };
    case "30d": return { startDate: daysAgo(29), endDate };
    case "90d": return { startDate: daysAgo(89), endDate };
    // The week starts on Saturday.
    case "thisWeek": return { startDate: daysAgo((today.getDay() + 1) % 7), endDate };
    case "thisMonth": return { startDate: toLocalDate(new Date(today.getFullYear(), today.getMonth(), 1)), endDate };
    case "thisYear": return { startDate: toLocalDate(new Date(today.getFullYear(), 0, 1)), endDate };
    case "custom": return { startDate: custom.start || undefined, endDate: custom.end || undefined };
  }
};

const STORAGE_KEY = "maxp_dashboard_period";

export const loadPeriod = (): PeriodPreset => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as PeriodPreset | null;
    if (saved && saved !== "custom" && saved in PERIOD_LABEL_KEYS) return saved;
  } catch {
    // storage unavailable
  }
  return "7d";
};

export const savePeriod = (period: PeriodPreset): void => {
  try {
    localStorage.setItem(STORAGE_KEY, period);
  } catch {
    // storage unavailable
  }
};
