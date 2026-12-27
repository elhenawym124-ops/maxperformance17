import { useEffect, useState } from "react";
import { companyAwareApi } from "../../../services/companyAwareApi";
import type { PosTaxSettings } from "./posTotals";

/** The company's tax settings, and whether this is a shop or a restaurant. */
export function usePosSettings() {
  const [settings, setSettings] = useState<PosTaxSettings & { isCafe: boolean }>({
    taxRate: 0,
    pricesIncludeTax: false,
    isCafe: false,
  });

  useEffect(() => {
    companyAwareApi
      .get<any>("/pos/bootstrap")
      .then((res) => {
        const data = res.data?.data;
        if (!data) return;
        setSettings({
          taxRate: Number(data.settings.taxRate),
          pricesIncludeTax: data.settings.pricesIncludeTax,
          isCafe: data.mode === "CAFE",
        });
      })
      .catch((error) => console.error(error));
  }, []);

  return settings;
}
