import { addCairoDays, cairoDateKey } from "../admin/education-demo-day/confirmation/time";

export { cairoDateKey };

/** First and last Cairo day (`YYYY-MM-DD`) of a filter preset; `weekStart` is 0 for Sunday, 1 for Monday. */
export function presetRange(
  preset: "today" | "this_week" | "this_month",
  weekStart: 0 | 1 = 0,
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const endDate = cairoDateKey(now);
  if (preset === "today") return { startDate: endDate, endDate };
  if (preset === "this_month") return { startDate: `${endDate.slice(0, 8)}01`, endDate };
  const weekday = new Date(`${endDate}T12:00:00Z`).getUTCDay();
  return { startDate: addCairoDays(endDate, -((weekday - weekStart + 7) % 7)), endDate };
}
