import React, { useMemo } from "react";
import { TruckIcon, BoltIcon, UserIcon } from "@heroicons/react/24/outline";
import { ShippingCompany, CourierMode } from "./shippingCardTypes";

export interface ShippingCarrierTabsProps {
  courierMode: CourierMode;
  setCourierMode: (mode: CourierMode) => void;
  setIsManualCourier: (isManual: boolean) => void;
  turboCompany?: ShippingCompany;
  megaCompany?: ShippingCompany;
  qpCompany?: ShippingCompany;
  bostaCompany?: ShippingCompany;
  customCompanies?: ShippingCompany[];
  companies?: ShippingCompany[];
  selectedCompanyId?: string;
  setSelectedCompanyId?: (id: string) => void;
}

const MULTI_ACCOUNT_TAB_TITLES: Record<string, string> = {
  TURBO: "تربو (Turbo)",
  BOSTA: "بوستا (Bosta)",
};

export const ShippingCarrierTabs: React.FC<ShippingCarrierTabsProps> = React.memo(
  ({
    courierMode,
    setCourierMode,
    setIsManualCourier,
    turboCompany,
    megaCompany,
    qpCompany,
    bostaCompany,
    customCompanies,
    companies,
    selectedCompanyId,
    setSelectedCompanyId,
  }) => {
    const { activeCompanies, accountIdsByProvider, providerByAccountId } = useMemo(() => {
      let list: ShippingCompany[] = [];
      if (companies && companies.length > 0) {
        list = [...companies];
      } else {
        if (turboCompany) list.push(turboCompany);
        if (megaCompany) list.push(megaCompany);
        if (qpCompany) list.push(qpCompany);
        if (bostaCompany) list.push(bostaCompany);
        if (customCompanies && customCompanies.length > 0) {
          list.push(...customCompanies);
        }
      }
      const seen = new Set<string>();
      const filtered = list.filter((c) => {
        if (!c || !c.id || seen.has(c.id)) return false;
        seen.add(c.id);
        return c.isActive !== false;
      });

      const rowsByProvider: Record<string, ShippingCompany[]> = {};
      const idsByProvider: Record<string, Set<string>> = {};
      const provByAccountId = new Map<string, string>();

      for (const company of filtered) {
        const key = (company.providerKey || "").toUpperCase();
        if (!company.accountRole || !MULTI_ACCOUNT_TAB_TITLES[key]) continue;
        (rowsByProvider[key] ??= []).push(company);
        (idsByProvider[key] ??= new Set<string>()).add(company.id);
        provByAccountId.set(company.id, key);
      }

      const insertedProviders = new Set<string>();
      const collapsed: ShippingCompany[] = [];
      for (const company of filtered) {
        const key = provByAccountId.get(company.id);
        if (key && (rowsByProvider[key]?.length || 0) > 1) {
          if (!insertedProviders.has(key)) {
            collapsed.push(rowsByProvider[key]?.find((c) => c.isDefaultAccount) ?? company);
            insertedProviders.add(key);
          }
          continue;
        }
        collapsed.push(company);
      }

      return {
        activeCompanies: collapsed,
        accountIdsByProvider: idsByProvider,
        providerByAccountId: provByAccountId,
      };
    }, [companies, turboCompany, megaCompany, qpCompany, bostaCompany, customCompanies]);

    const getTabTitle = (company: ShippingCompany) => {
      const provider = providerByAccountId.get(company.id);
      if (provider && (accountIdsByProvider[provider]?.size || 0) > 1) {
        return MULTI_ACCOUNT_TAB_TITLES[provider];
      }
      const normKey = (company.providerKey || "").toUpperCase();
      const normSlug = (company.slug || "").toLowerCase();
      const normName = (company.name || "").toLowerCase();

      if (normKey === "TURBO" || normSlug === "turbo" || normName.includes("turbo") || normName.includes("تربو")) {
        return company.name.includes("(") ? company.name : "تربو (Turbo)";
      }
      if (normKey === "MEGA" || normSlug === "mega" || normName.includes("mega") || normName.includes("ميجا")) {
        return company.name.includes("(") ? company.name : "ميجا (Mega)";
      }
      if (normKey === "QP_EXPRESS" || normSlug === "qp" || normName.includes("qp") || normName.includes("كيو بي")) {
        return company.name.includes("(") ? company.name : "كيو بي (QP Express)";
      }
      if (normKey === "BOSTA" || normSlug === "bosta" || normName.includes("bosta") || normName.includes("بوستا")) {
        return company.name.includes("(") ? company.name : "بوستا (Bosta)";
      }
      return company.name;
    };

    const isCompanyActive = (company: ShippingCompany) => {
      if (courierMode === "manual") return false;
      const provider = providerByAccountId.get(company.id);
      if (
        provider &&
        selectedCompanyId &&
        providerByAccountId.get(selectedCompanyId) === provider
      ) {
        return true;
      }
      if (selectedCompanyId && selectedCompanyId === company.id) return true;
      if (courierMode === company.id) return true;

      const normKey = (company.providerKey || "").toUpperCase();
      const normSlug = (company.slug || "").toLowerCase();
      const normName = (company.name || "").toLowerCase();

      if (courierMode === "turbo" && (normKey === "TURBO" || normSlug === "turbo" || normName.includes("turbo") || normName.includes("تربو"))) {
        return true;
      }
      if (courierMode === "mega" && (normKey === "MEGA" || normSlug === "mega" || normName.includes("mega") || normName.includes("ميجا"))) {
        return true;
      }
      if (courierMode === "qp" && (normKey === "QP_EXPRESS" || normSlug === "qp" || normName.includes("qp") || normName.includes("كيو بي"))) {
        return true;
      }
      if (courierMode === "bosta" && (normKey === "BOSTA" || normSlug === "bosta" || normName.includes("bosta") || normName.includes("بوستا"))) {
        return true;
      }
      return false;
    };

    const handleCompanyClick = (company: ShippingCompany) => {
      setIsManualCourier(false);
      const clickedProvider = providerByAccountId.get(company.id);
      const isAlreadySelectedSameProvider = Boolean(
        clickedProvider &&
          selectedCompanyId &&
          providerByAccountId.get(selectedCompanyId) === clickedProvider
      );
      if (setSelectedCompanyId && !isAlreadySelectedSameProvider) {
        setSelectedCompanyId(company.id);
      }
      const normKey = (company.providerKey || "").toUpperCase();
      const normSlug = (company.slug || "").toLowerCase();
      const normName = (company.name || "").toLowerCase();

      if (normKey === "TURBO" || normSlug === "turbo" || normName.includes("turbo") || normName.includes("تربو")) {
        setCourierMode("turbo");
      } else if (normKey === "MEGA" || normSlug === "mega" || normName.includes("mega") || normName.includes("ميجا")) {
        setCourierMode("mega");
      } else if (normKey === "QP_EXPRESS" || normSlug === "qp" || normName.includes("qp") || normName.includes("كيو بي")) {
        setCourierMode("qp");
      } else if (normKey === "BOSTA" || normSlug === "bosta" || normName.includes("bosta") || normName.includes("بوستا")) {
        setCourierMode("bosta");
      } else {
        setCourierMode(company.id);
      }
    };

    const renderCompanyIcon = (company: ShippingCompany) => {
      const normKey = (company.providerKey || "").toUpperCase();
      const normSlug = (company.slug || "").toLowerCase();
      const normName = (company.name || "").toLowerCase();

      if (normKey === "TURBO" || normSlug === "turbo" || normName.includes("turbo") || normName.includes("تربو")) {
        return <TruckIcon className="hidden size-3.5 shrink-0 sm:block" />;
      }
      if (normKey === "MEGA" || normSlug === "mega" || normName.includes("mega") || normName.includes("ميجا")) {
        return <TruckIcon className="hidden size-3.5 shrink-0 sm:block" />;
      }
      if (normKey === "QP_EXPRESS" || normSlug === "qp" || normName.includes("qp") || normName.includes("كيو بي")) {
        return <BoltIcon className="hidden size-3.5 shrink-0 sm:block" />;
      }
      if (normKey === "BOSTA" || normSlug === "bosta" || normName.includes("bosta") || normName.includes("بوستا")) {
        return <TruckIcon className="hidden size-3.5 shrink-0 sm:block" />;
      }
      return <TruckIcon className="hidden size-3.5 shrink-0 sm:block" />;
    };

    return (
      <div
        role="group"
        aria-label="شركات الشحن المتاحة"
        className="flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-xs font-medium scrollbar-none"
      >
        {activeCompanies.map((company) => {
          const active = isCompanyActive(company);
          return (
            <button
              key={company.id}
              type="button"
              onClick={() => handleCompanyClick(company)}
              aria-pressed={active}
              className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.98] sm:min-h-9 sm:px-3.5 ${
                active
                  ? "border border-border/70 bg-card font-bold text-primary shadow-2xs"
                  : "border border-transparent text-muted-foreground hover:bg-card/70 hover:text-foreground"
              }`}
            >
              {renderCompanyIcon(company)}
              <span>{getTabTitle(company)}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setCourierMode("manual");
            setIsManualCourier(true);
          }}
          aria-pressed={courierMode === "manual"}
          className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.98] sm:min-h-9 sm:px-3.5 ${
            courierMode === "manual"
              ? "border border-border/70 bg-card font-bold text-primary shadow-2xs"
              : "border border-transparent text-muted-foreground hover:bg-card/70 hover:text-foreground"
          }`}
        >
          <UserIcon className="hidden size-3.5 shrink-0 sm:block" />
          <span>شحن يدوي / خاص</span>
        </button>
      </div>
    );
  }
);

ShippingCarrierTabs.displayName = "ShippingCarrierTabs";
