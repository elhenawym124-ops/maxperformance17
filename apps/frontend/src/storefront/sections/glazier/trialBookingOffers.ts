import type { CampAgePrice } from "../../../utils/campPrice";

export interface DemoDayOption {
  id: string;
  title: string;
  description?: string | null;
  scheduledAt: string;
  durationMinutes?: number;
  locationType?: string;
  /** DEMO = free assessment, WEBINAR = free talk, CAMP = paid. */
  eventType?: string | null;
  price?: number | null;
  agePrices?: CampAgePrice[] | null;
  room?: string | null;
  branchName?: string | null;
  branchCity?: string | null;
  capacity?: number;
  spotsLeft?: number;
}

export interface PlaceChoice {
  label: string;
  online: boolean;
}

const eventTypeOf = (demo: DemoDayOption): string =>
  String(demo.eventType || "DEMO").trim().toUpperCase();

/** A paid camp must never be offered as the free assessment, and a full event is not offered at all. */
export const splitOffers = (
  demoDays: DemoDayOption[],
): { assessments: DemoDayOption[]; camps: DemoDayOption[] } => {
  const open = demoDays.filter((demo) => demo.spotsLeft !== 0);
  return {
    assessments: open.filter((demo) => eventTypeOf(demo) === "DEMO"),
    camps: open.filter((demo) => eventTypeOf(demo) === "CAMP"),
  };
};

const DEFAULT_PLACES: PlaceChoice[] = [
  { label: "حضوري في مقر الأكاديمية", online: false },
  { label: "أونلاين", online: true },
];

/** Store setting lines look like «فرع فؤاد (وسط البلد) — 68 ش فؤاد»: the part before the dash is the branch. */
export const placeChoices = (branches: unknown): PlaceChoice[] => {
  const labels = (Array.isArray(branches) ? branches : [])
    .map((line) => (typeof line === "string" ? (line.split(/\s[—–-]\s/)[0] ?? "").trim() : ""))
    .filter(Boolean);
  return labels.length > 0
    ? labels.map((label) => ({ label, online: /أونلاين|اونلاين|online|zoom/i.test(label) }))
    : DEFAULT_PLACES;
};

export const formatDemoDate = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString("ar-EG-u-nu-latn", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
};

export const describeDemoLocation = (demo: DemoDayOption): string => {
  if (demo.locationType === "ONLINE") return "أونلاين — فصل تفاعلي مباشر";
  const place = demo.branchName || "مقر الأكاديمية";
  const extra = demo.room ? ` (${demo.room})` : "";
  return `${place}${extra}`;
};
