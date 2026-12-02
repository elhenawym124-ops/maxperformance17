import React, { useEffect } from "react";
import { useCompany } from "../contexts/CompanyContext";
import { syncDashboardFontFromCompany } from "../utils/dashboardFont";

interface DashboardFontSyncProps {
  enabled?: boolean;
}

/**
 * Applies the company-wide dashboard font whenever company data is available.
 * The company settings are the source of truth; localStorage is only a cache
 * so the correct font paints before `/companies/current` resolves.
 */
export const DashboardFontSync: React.FC<DashboardFontSyncProps> = ({
  enabled = true,
}) => {
  const { company } = useCompany();
  const settings = company?.settings;

  useEffect(() => {
    if (!enabled || !company || settings === undefined || settings === null) {
      return;
    }
    syncDashboardFontFromCompany(settings);
  }, [enabled, company, settings]);

  return null;
};

export default DashboardFontSync;
