import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../../services/apiClient";

export interface PreparationCarrierOption {
  id: string;
  name: string;
  providerKey?: string | null;
  integrationMode?: string | null;
  isActive?: boolean;
}

const STORAGE_KEY = "preparation:queue:carrier-filter:v1";

const readStoredCarrier = (): string => {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
};

/**
 * Page-scoped carrier filter for the preparation queue.
 * Kept independent from the shared URL/state sync so no other preparation filter changes.
 */
export function usePreparationCarrierFilter() {
  const [carrierFilter, setCarrierFilterState] = useState<string>(readStoredCarrier);
  const [carrierOptions, setCarrierOptions] = useState<PreparationCarrierOption[]>([]);
  const [carriersLoading, setCarriersLoading] = useState(true);

  const setCarrierFilter = useCallback((value: string) => {
    const next = String(value || "");
    setCarrierFilterState(next);
    try {
      if (next) window.localStorage.setItem(STORAGE_KEY, next);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage quota / privacy mode
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await apiClient.get("/shipping-companies", {
          params: { all: "true", includeAllAccounts: "true" },
        });
        if (cancelled) return;
        const payload = response.data as { data?: unknown } | undefined;
        const list = Array.isArray(payload?.data) ? (payload.data as any[]) : [];
        const mapped: PreparationCarrierOption[] = list
          .filter((c: any) => c && c.id && c.name)
          .map((c: any) => ({
            id: String(c.id),
            name: String(c.name),
            providerKey: c.providerKey || null,
            integrationMode: c.integrationMode || null,
            isActive: c.isActive !== false,
          }));
        setCarrierOptions(mapped);
      } catch (error) {
        console.warn("Failed to load carriers for preparation filter:", error);
      } finally {
        if (!cancelled) setCarriersLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    carrierFilter,
    setCarrierFilter,
    carrierOptions,
    carriersLoading,
  };
}
