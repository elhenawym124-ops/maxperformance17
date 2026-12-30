/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useMemo, useRef } from "react";
import { useCompanyApi } from "../../../../services/companyApi";
import { ShippingCompany, CourierMode } from "./shippingCardTypes";

function getCourierModeForCompany(company: ShippingCompany): CourierMode {
  const normKey = (company.providerKey || "").toUpperCase();
  const normSlug = (company.slug || "").toLowerCase();
  const normName = (company.name || "").toLowerCase();

  if (normKey === "TURBO" || normSlug === "turbo" || normName.includes("turbo") || normName.includes("تربو")) {
    return "turbo";
  }
  if (normKey === "QP_EXPRESS" || normSlug === "qp" || normName.includes("qp") || normName.includes("كيو بي")) {
    return "qp";
  }
  if (normKey === "BOSTA" || normSlug === "bosta" || normName.includes("bosta") || normName.includes("بوستا")) {
    return "bosta";
  }
  if (normKey === "MEGA" || normSlug === "mega" || normName.includes("mega") || normName.includes("ميجا")) {
    return "mega";
  }
  return company.id;
}

export function useShippingCompanies(order?: any) {
  const apiClient = useCompanyApi();
  const [companies, setCompanies] = useState<ShippingCompany[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [courierMode, setCourierMode] = useState<CourierMode>("manual");
  const [isManualCourier, setIsManualCourier] = useState(false);
  const initialOrderRef = useRef(order);

  useEffect(() => {
    let cancelled = false;
    const fetchCompanies = async () => {
      setLoadingCompanies(true);
      try {
        let activeOnes: ShippingCompany[] = [];
        try {
          const res: any = await apiClient.get("/shipping-companies/active-carriers");
          if (res.data?.success && Array.isArray(res.data.data)) {
            activeOnes = res.data.data.filter((c: ShippingCompany) => c.isActive !== false);
          }
        } catch {
          const fallbackRes: any = await apiClient.get("/shipping-companies?status=active&all=true");
          if (fallbackRes.data?.success && Array.isArray(fallbackRes.data.data)) {
            activeOnes = fallbackRes.data.data.filter((c: ShippingCompany) => c.isActive);
          }
        }

        if (cancelled) return;
        setCompanies(activeOnes);

        if (activeOnes.length > 0) {
          const suggestedId = String(initialOrderRef.current?.suggestedCarrierId || "");
          const suggestedKey = String(initialOrderRef.current?.suggestedCarrierProviderKey || "").toUpperCase();
          const byId = suggestedId
            ? activeOnes.find((company) => company.id === suggestedId)
            : undefined;
          const byKey = !byId && suggestedKey
            ? activeOnes.find(
                (company) =>
                  String(company.providerKey || "").toUpperCase() === suggestedKey &&
                  Boolean(company.isDefaultAccount)
              ) ||
              activeOnes.find(
                (company) => String(company.providerKey || "").toUpperCase() === suggestedKey
              )
            : undefined;
          const preferred = byId || byKey || activeOnes[0];
          if (preferred) {
            setSelectedCompanyId(preferred.id);
            setIsManualCourier(false);
            setCourierMode(getCourierModeForCompany(preferred));
          }
        } else {
          setCourierMode("manual");
          setIsManualCourier(true);
        }
      } catch (err) {
        console.error("Error fetching shipping companies:", err);
      } finally {
        if (!cancelled) setLoadingCompanies(false);
      }
    };
    fetchCompanies();
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  const qpCompany = useMemo(
    () => companies.find(
      (c) => c.providerKey === "QP_EXPRESS" || c.name?.toLowerCase().includes("qp") || c.name?.includes("كيو بي")
    ),
    [companies]
  );

  const bostaAccounts = useMemo(
    () =>
      companies.filter(
        (c) => (c.providerKey || "").toUpperCase() === "BOSTA" && Boolean(c.accountRole)
      ),
    [companies]
  );

  const bostaCompany = useMemo(() => {
    const bostaRows = companies.filter(
      (c) =>
        (c.providerKey || "").toUpperCase() === "BOSTA" ||
        c.name?.toLowerCase().includes("bosta") ||
        c.name?.includes("بوستا")
    );
    return bostaRows.find((c) => c.isDefaultAccount) || bostaRows[0];
  }, [companies]);

  const turboAccounts = useMemo(
    () =>
      companies.filter(
        (c) => (c.providerKey || "").toUpperCase() === "TURBO" && Boolean(c.accountRole)
      ),
    [companies]
  );

  const turboCompany = useMemo(() => {
    const turboRows = companies.filter(
      (c) =>
        (c.providerKey || "").toUpperCase() === "TURBO" ||
        c.slug === "turbo" ||
        c.name?.toLowerCase().includes("turbo") ||
        c.name?.includes("تربو")
    );
    return turboRows.find((c) => c.isDefaultAccount) || turboRows[0];
  }, [companies]);

  const megaCompany = useMemo(
    () => companies.find(
      (c) => c.providerKey === "MEGA" || c.slug === "mega" || c.name?.toLowerCase().includes("mega") || c.name?.includes("ميجا")
    ),
    [companies]
  );

  const customCompanies = useMemo(
    () => companies.filter(
      (c) =>
        c !== qpCompany &&
        c !== bostaCompany &&
        c !== turboCompany &&
        c !== megaCompany &&
        (c.providerKey || "").toUpperCase() !== "TURBO" &&
        (c.providerKey || "").toUpperCase() !== "BOSTA"
    ),
    [companies, qpCompany, bostaCompany, turboCompany, megaCompany]
  );

  const qpSettings = useMemo(() => {
    if (!qpCompany?.settings) return {};
    if (typeof qpCompany.settings === "object") return qpCompany.settings;
    try {
      return JSON.parse(qpCompany.settings);
    } catch {
      return {};
    }
  }, [qpCompany?.settings]);

  return {
    companies,
    loadingCompanies,
    selectedCompanyId,
    setSelectedCompanyId,
    courierMode,
    setCourierMode,
    isManualCourier,
    setIsManualCourier,
    qpCompany,
    bostaCompany,
    bostaAccounts,
    turboCompany,
    turboAccounts,
    megaCompany,
    customCompanies,
    qpSettings,
  };
}
