import { useEffect, useState } from "react";
import type { DemoDayEvent } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type DemoDayPhase = "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED" | "UNSCHEDULED";

type Timing = Pick<DemoDayEvent, "status" | "scheduledAt" | "durationMinutes">;

const startOf = (event: Timing) => {
  const raw = event?.scheduledAt;
  if (!raw) return NaN;
  return new Date(raw).getTime();
};

const endOf = (event: Timing, start: number) =>
  start + Math.max(1, Number(event?.durationMinutes) || 60) * MINUTE;

/**
 * Real lifecycle of a session, derived from the clock — the stored status is
 * never auto-advanced, so an event that already ended still reads SCHEDULED.
 */
export const resolveDemoDayPhase = (event: Timing, now: number = Date.now()): DemoDayPhase => {
  const status = String(event?.status || "").toUpperCase();
  if (status === "CANCELLED") return "CANCELLED";
  const start = startOf(event);
  if (!Number.isFinite(start)) return "UNSCHEDULED";
  if (status === "COMPLETED") return "ENDED";
  if (now >= endOf(event, start)) return "ENDED";
  if (now >= start) return "LIVE";
  return "SCHEDULED";
};

/** `3 أيام و4 ساعات` — Latin digits so it lines up with the tabular numerals. */
const humanSpan = (ms: number, isEn: boolean): string => {
  const totalMinutes = Math.max(0, Math.ceil(ms / MINUTE));
  const unit = (value: number, ar: [string, string, string], en: [string, string]) =>
    isEn
      ? `${value} ${value === 1 ? en[0] : en[1]}`
      : value === 1
        ? ar[0]
        : value === 2
          ? ar[1]
          : `${value} ${value <= 10 ? ar[2] : ar[0]}`;
  const join = (a: string, b: string) => (isEn ? `${a} ${b}` : `${a} و${b}`);

  if (totalMinutes < 1) return isEn ? "less than a minute" : "أقل من دقيقة";
  if (totalMinutes < 60) return unit(totalMinutes, ["دقيقة", "دقيقتين", "دقائق"], ["minute", "minutes"]);
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) {
    const minutes = totalMinutes % 60;
    const head = unit(hours, ["ساعة", "ساعتين", "ساعات"], ["hour", "hours"]);
    return minutes
      ? join(head, unit(minutes, ["دقيقة", "دقيقتين", "دقائق"], ["minute", "minutes"]))
      : head;
  }
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  const head = unit(days, ["يوم", "يومين", "أيام"], ["day", "days"]);
  return restHours
    ? join(head, unit(restHours, ["ساعة", "ساعتين", "ساعات"], ["hour", "hours"]))
    : head;
};

/** Badge copy + tone per phase, shared by the event card and the attendees banner. */
export const phaseBadge = (phase: DemoDayPhase, isEn: boolean) => {
  switch (phase) {
    case "LIVE":
      return {
        label: isEn ? "Live now" : "جارية الآن",
        cls: "bg-success/10 text-success dark:text-success border-success/20 animate-pulse",
      };
    case "ENDED":
      return { label: isEn ? "Ended" : "انتهت", cls: "bg-muted text-muted-foreground border-border" };
    case "CANCELLED":
      return { label: isEn ? "Cancelled" : "ملغي", cls: "bg-destructive/10 text-destructive border-destructive/20" };
    case "UNSCHEDULED":
      return {
        label: isEn ? "No time set" : "موعد غير محدد",
        cls: "bg-warning/10 text-warning dark:text-warning border-warning/30",
      };
    default:
      return { label: isEn ? "Scheduled" : "مجدول", cls: "bg-primary/10 text-primary dark:text-primary border-primary/20" };
  }
};

/**
 * Remaining / elapsed time copy. `urgent` marks a session starting within a day
 * so the card can colour it, and `null` means there is nothing to time-stamp.
 */
export const demoDayTiming = (event: Timing, now: number, isEn: boolean) => {
  const phase = resolveDemoDayPhase(event, now);
  const start = startOf(event);
  const end = endOf(event, start);
  const remaining = start - now;
  switch (phase) {
    case "UNSCHEDULED":
      return { phase, text: null, urgent: false };
    case "CANCELLED":
      return { phase, text: null, urgent: false };
    case "ENDED":
      return {
        phase,
        text: isEn ? `Ended ${humanSpan(now - end, isEn)} ago` : `انتهت قبل ${humanSpan(now - end, isEn)}`,
        urgent: false,
      };
    case "LIVE":
      return {
        phase,
        text: isEn ? `Remaining ${humanSpan(end - now, isEn)}` : `باقي ${humanSpan(end - now, isEn)}`,
        urgent: true,
      };
    default:
      return {
        phase,
        text: isEn ? `In ${humanSpan(remaining, isEn)}` : `باقي ${humanSpan(remaining, isEn)}`,
        urgent: remaining <= DAY,
      };
  }
};

/** Re-renders on an interval so countdowns never freeze on a stale timestamp. */
export const useNow = (intervalMs: number = 30_000): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
};

// Live first, then what is coming, then the untimed ones, dead ones last.
const PHASE_RANK: Record<DemoDayPhase, number> = {
  LIVE: 0,
  SCHEDULED: 1,
  UNSCHEDULED: 2,
  ENDED: 3,
  CANCELLED: 4,
};

/** Phase-first ordering so the list reads "live → next → past" instead of by raw date. */
export const sortByPhase = <T extends Timing>(events: T[], now: number = Date.now()): T[] =>
  [...events].sort((a, b) => {
    const phaseA = resolveDemoDayPhase(a, now);
    const phaseB = resolveDemoDayPhase(b, now);
    if (phaseA !== phaseB) return PHASE_RANK[phaseA] - PHASE_RANK[phaseB];
    const startA = startOf(a) || 0;
    const startB = startOf(b) || 0;
    // Ended sessions read newest-first, everything else soonest-first.
    return phaseA === "ENDED" ? startB - startA : startA - startB;
  });
