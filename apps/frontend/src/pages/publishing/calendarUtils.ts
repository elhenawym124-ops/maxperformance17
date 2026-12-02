import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import type { SocialPost } from "../../services/socialPublishingService";

export interface CalendarDay {
  date: Date;
  key: string;
  inMonth: boolean;
  isToday: boolean;
}

export const dayKey = (date: Date): string => format(date, "yyyy-MM-dd");

export const postDate = (post: SocialPost): Date | null => {
  const value = post.scheduledAt || post.publishedAt;
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const buildMonthMatrix = (month: Date, now = new Date()): CalendarDay[] => {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn: 6 });
  const end = endOfWeek(endOfMonth(month), { weekStartsOn: 6 });
  const todayKey = dayKey(now);

  return eachDayOfInterval({ start, end }).map((date) => ({
    date,
    key: dayKey(date),
    inMonth: date.getMonth() === month.getMonth(),
    isToday: dayKey(date) === todayKey,
  }));
};

export const groupPostsByDay = (posts: SocialPost[]): Record<string, SocialPost[]> => {
  const grouped: Record<string, SocialPost[]> = {};
  for (const post of posts) {
    const date = postDate(post);
    if (!date) continue;
    const key = dayKey(date);
    const bucket = grouped[key] || [];
    bucket.push(post);
    grouped[key] = bucket;
  }
  return grouped;
};

export const movePostToDay = (
  post: SocialPost,
  target: Date,
  fallbackHour = 10,
): string => {
  const source = post.scheduledAt ? new Date(post.scheduledAt) : null;
  const hours = source && !Number.isNaN(source.getTime()) ? source.getHours() : fallbackHour;
  const minutes = source && !Number.isNaN(source.getTime()) ? source.getMinutes() : 0;
  const next = new Date(target);
  next.setHours(hours, minutes, 0, 0);
  return next.toISOString();
};

export const nextMonth = (month: Date): Date => addMonths(month, 1);
export const previousMonth = (month: Date): Date => addMonths(month, -1);

export const monthRange = (month: Date): { from: string; to: string } => ({
  from: startOfMonth(month).toISOString(),
  to: endOfMonth(month).toISOString(),
});

export const monthLabel = (month: Date, locale = "ar-EG"): string =>
  new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
