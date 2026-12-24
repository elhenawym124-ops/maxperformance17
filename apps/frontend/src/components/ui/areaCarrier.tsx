import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useOptionalAuth } from "../../hooks/useAuthSimple";
import type { AreaSearchResult } from "./GovernorateAreaSearch";

/** The carrier whose area list the order address picker searches. */
export type AreaCarrier = "TURBO" | "MEGA";

/** Swan only: every other company keeps searching Turbo's list. */
const SWAN_COMPANY_ID = "cmleybpf70028juo2wwpmp8rt";
const MEGA_AREAS_TTL_MS = 30 * 60 * 1000;

interface AreaCarrierContextValue {
  carrier: AreaCarrier | null;
  setCarrier: (carrier: AreaCarrier) => void;
}

const AreaCarrierContext = createContext<AreaCarrierContextValue | null>(null);
const ignoreCarrier = () => {};

/** Shares the carrier selected in the shipping card with the address picker on the same page. */
export const AreaCarrierProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [carrier, setCarrier] = useState<AreaCarrier | null>(null);
  const value = useMemo(() => ({ carrier, setCarrier }), [carrier]);
  return <AreaCarrierContext.Provider value={value}>{children}</AreaCarrierContext.Provider>;
};

export const useSetAreaCarrier = () => useContext(AreaCarrierContext)?.setCarrier ?? ignoreCarrier;

/** Same default as the shipping card: the company's first active carrier. */
async function loadDefaultCarrier(): Promise<AreaCarrier> {
  try {
    const { apiClient } = await import("../../services/apiClient");
    const response = await apiClient.get<{ data?: { providerKey?: string | null }[] }>(
      "/shipping-companies/active-carriers",
    );
    const first = response.data?.data?.[0];
    return String(first?.providerKey || "").toUpperCase() === "MEGA" ? "MEGA" : "TURBO";
  } catch {
    return "TURBO";
  }
}

/** `followsCarrier` is false for every company but Swan; `carrier` is null while the default loads. */
export function useAreaCarrier(): { carrier: AreaCarrier | null; followsCarrier: boolean } {
  const followsCarrier = useOptionalAuth()?.user?.companyId === SWAN_COMPANY_ID;
  const selected = useContext(AreaCarrierContext)?.carrier ?? null;
  const [fallback, setFallback] = useState<AreaCarrier | null>(null);
  const needsFallback = followsCarrier && !selected;

  useEffect(() => {
    if (!needsFallback) return undefined;
    let cancelled = false;
    void loadDefaultCarrier().then((carrier) => {
      if (!cancelled) setFallback(carrier);
    });
    return () => {
      cancelled = true;
    };
  }, [needsFallback]);

  return { carrier: followsCarrier ? selected || fallback : "TURBO", followsCarrier };
}

const normalize = (text: string) =>
  String(text || "")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .trim();

/** Mega stretches some names ("البرلـــس") and stores one twice ("عزبة النخلعزبة النخل"). */
const cleanAreaName = (name: string) => {
  const text = String(name || "").replace(/\u0640/g, "").trim();
  const half = text.slice(0, text.length / 2);
  return half && half + half === text ? half : text;
};

interface MegaSector {
  id: number | string;
  name: string;
  gov_id?: number | string | null;
  gov_name?: string | null;
}

let megaAreas: { at: number; rows: Promise<AreaSearchResult[]> } | null = null;

export function loadMegaAreas(): Promise<AreaSearchResult[]> {
  if (megaAreas && Date.now() - megaAreas.at < MEGA_AREAS_TTL_MS) return megaAreas.rows;
  const rows = (async () => {
    const { apiClient } = await import("../../services/apiClient");
    const response = await apiClient.get<{ data?: MegaSector[] }>("/mega/sectors", {
      params: { cached: 1 },
      _skipErrorToast: true,
    });
    const unique = new Map<string, AreaSearchResult>();
    for (const sector of response.data?.data || []) {
      const area = cleanAreaName(sector.name);
      const governorate = String(sector.gov_name || "").trim();
      const key = `${normalize(governorate)}|${normalize(area)}`;
      if (!area || unique.has(key)) continue;
      unique.set(key, {
        governorateId: String(sector.gov_id ?? governorate),
        governorate,
        areaId: String(sector.id),
        area,
        confidence: 1,
      });
    }
    return Array.from(unique.values());
  })();
  megaAreas = { at: Date.now(), rows };
  rows.catch(() => {
    megaAreas = null;
  });
  return rows;
}

/** Areas of one governorate; an unknown governorate has none. */
export const megaAreasOf = (rows: AreaSearchResult[], governorate: string) =>
  rows.filter((row) => normalize(row.governorate) === normalize(governorate));

const hasPhrase = (text: string, phrase: string) =>
  phrase.length > 2 && ` ${text} `.includes(` ${phrase} `);

/** Finds areas by name or inside a full address; a governorate on its own lists all its areas. */
export function searchMegaAreas(rows: AreaSearchResult[], text: string): AreaSearchResult[] {
  const query = normalize(text);
  if (query.length < 2) return [];

  const scored = rows
    .map((row) => {
      const area = normalize(row.area);
      const inGovernorate = hasPhrase(query, normalize(row.governorate));
      let confidence = 0;
      if (area === query) confidence = 1;
      else if (area.includes(query)) confidence = 0.9;
      else if (hasPhrase(query, area)) confidence = inGovernorate ? 0.88 : 0.8;
      else if (inGovernorate) confidence = 0.75;
      return { ...row, confidence };
    })
    .filter((row) => row.confidence > 0)
    .sort((a, b) => b.confidence - a.confidence);
  const named = scored.filter((row) => row.confidence > 0.75);
  const isGovernorate = rows.some((row) => normalize(row.governorate) === query);
  return isGovernorate || named.length === 0 ? scored : named;
}
