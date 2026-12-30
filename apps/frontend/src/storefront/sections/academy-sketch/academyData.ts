import { useEffect, useState } from "react";
import { buildApiUrl } from "../../../utils/urlHelper";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import type { DemoDayOption } from "../glazier/trialBookingOffers";

export interface AcademyLevel {
  level: number;
  name: string;
  price: number;
  ageFrom: number | null;
  ageTo: number | null;
  hours: number | null;
  months: number | null;
}

export interface AcademyBranch {
  name: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  hours: string | null;
  mapUrl: string | null;
}

export interface AcademyInfo {
  levels: AcademyLevel[];
  branches: AcademyBranch[];
}

export const SKETCH_TONES = ["sky", "green", "coral", "plum", "teal"] as const;
export type SketchTone = (typeof SKETCH_TONES)[number];

/** Levels taught to the same ages, in one colour. */
export interface AgeGroup {
  ageFrom: number;
  ageTo: number;
  tone: SketchTone;
  levels: AcademyLevel[];
}

// Several sections of one page read the same data: ask for it once.
const requests = new Map<string, Promise<unknown>>();
const readOnce = <T,>(path: string): Promise<T | null> => {
  const known = requests.get(path);
  if (known) return known as Promise<T | null>;
  const request = fetch(buildApiUrl(path))
    .then((res) => res.json())
    .then((payload) => {
      if (!payload?.success) throw new Error(payload?.error || "no data");
      return payload.data as T;
    })
    .catch(() => {
      requests.delete(path);
      return null;
    });
  requests.set(path, request);
  return request;
};

const useCompanyData = <T,>(path: string): { data: T | null; loading: boolean } => {
  const { settings } = useStorefrontSettings();
  const companyId = settings?.company?.id || "";
  const [state, setState] = useState<{ data: T | null; loading: boolean }>({ data: null, loading: true });
  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    void readOnce<T>(`${path}?companyId=${encodeURIComponent(companyId)}`).then((data) => {
      if (!cancelled) setState({ data, loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, [companyId, path]);
  return state;
};

export const useAcademyInfo = () => useCompanyData<AcademyInfo>("education/public/academy");
export const useUpcomingEvents = () => useCompanyData<DemoDayOption[]>("education/demo-day/public/upcoming");

export const ageGroups = (levels: AcademyLevel[]): AgeGroup[] => {
  const groups = new Map<string, AgeGroup>();
  [...levels]
    .sort((a, b) => a.level - b.level)
    .forEach((level) => {
      if (level.ageFrom === null || level.ageTo === null) return;
      const key = `${level.ageFrom}-${level.ageTo}`;
      const group = groups.get(key) ?? {
        ageFrom: level.ageFrom,
        ageTo: level.ageTo,
        tone: SKETCH_TONES[groups.size % SKETCH_TONES.length]!,
        levels: [],
      };
      group.levels.push(level);
      groups.set(key, group);
    });
  return [...groups.values()];
};

/** Where two groups share an age, the older group is the one a child of that age joins. */
export const groupForAge = (groups: AgeGroup[], age: number): AgeGroup | null =>
  groups
    .filter((group) => age >= group.ageFrom && age <= group.ageTo)
    .sort((a, b) => b.ageFrom - a.ageFrom)[0] ?? null;

/** «Level 3 - Scratch Intro» → «Scratch Intro» */
export const plainLevelName = (name: string): string =>
  name.replace(/^\s*(level|المستوى)\s*\d+\s*[-–—:]?\s*/i, "").trim() || name;

/** A text setting with one entry per line and « | » between its parts. */
export const settingRows = (value: unknown): string[][] =>
  (Array.isArray(value) ? value : String(value ?? "").split("\n"))
    .map((line) => String(line).split("|").map((part) => part.trim()))
    .filter((parts) => parts.some(Boolean));

export const settingText = (value: unknown, fallback = ""): string =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

/** /registration on this store, keeping what is already in the address (a theme preview, a campaign). */
export const registrationSearch = (search: string, extra: Record<string, string>): string => {
  const params = new URLSearchParams(search);
  Object.entries(extra).forEach(([key, value]) => params.set(key, value));
  const text = params.toString();
  return text ? `?${text}` : "";
};
