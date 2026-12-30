import { useMemo } from "react";
import {
  AFFILIATE_OPERATION_APP_SLUGS,
  AGENT_WORKSPACE_APP_SLUGS,
  MERCHANT_OPERATION_APP_SLUGS,
  ORDER_SOURCE_TRACKING_APP_SLUGS,
  getCurrentCompanyActiveApps,
  hasAnyCompanyAppSlug,
  normalizeCompanyAppSlug,
} from "../../../utils/companyApps";
import type { MyCompany } from "../../../hooks/useMyCompanies";
import type { OrdersFilters } from "../ordersFilterTypes";

export interface UseOrdersOperationPermissionsParams {
  user?: {
    role?: string;
    activeApps?: any[];
    company?: any;
    companies?: any[];
  } | null;
  company?: {
    settings?: any;
    activeApps?: any[];
  } | null;
  adminCompanies?: MyCompany[];
  isAdmin: boolean;
  isMerchant: boolean;
  filters: OrdersFilters;
  merchantOptions: any[];
  affiliateOptions: any[];
}

export interface UseOrdersOperationPermissionsReturn {
  hasAgentWorkspace: boolean;
  canShowUnifiedOperationFilters: boolean;
  showOrderSourceFilter: boolean;
  showMerchantOperationFilters: boolean;
  showAffiliateOperationFilter: boolean;
  showUnifiedOperationFilters: boolean;
  merchantOperationFilterIsActive: boolean;
  affiliateFilterIsActive: boolean;
  sourceFilterIsActive: boolean;
}

export function useOrdersOperationPermissions({
  user,
  company,
  adminCompanies,
  isAdmin,
  isMerchant,
  filters,
  merchantOptions,
  affiliateOptions,
}: UseOrdersOperationPermissionsParams): UseOrdersOperationPermissionsReturn {
  const activeCompanyAppSlugSet = useMemo(() => {
    if (adminCompanies) {
      const union = new Set<string>();
      adminCompanies.forEach(({ id }) => {
        const match = user?.companies?.find((c: any) => c.id === id);
        const apps = Array.isArray(match?.activeApps) ? match.activeApps : [];
        apps.map(normalizeCompanyAppSlug).filter(Boolean).forEach((s: string) => union.add(s));
      });
      return union;
    }
    return new Set(
      getCurrentCompanyActiveApps(user, company)
        .map(normalizeCompanyAppSlug)
        .filter(Boolean),
    );
  }, [adminCompanies, company, user]);

  const hasAffiliateOperationsApp = hasAnyCompanyAppSlug(
    activeCompanyAppSlugSet,
    AFFILIATE_OPERATION_APP_SLUGS,
  );
  const hasMerchantOperationsApp = hasAnyCompanyAppSlug(
    activeCompanyAppSlugSet,
    MERCHANT_OPERATION_APP_SLUGS,
  );
  const hasAgentWorkspace = hasAnyCompanyAppSlug(
    activeCompanyAppSlugSet,
    AGENT_WORKSPACE_APP_SLUGS,
  );

  const merchantOperationFilterIsActive = Boolean(
    (filters.merchantId && filters.merchantId.length > 0) ||
      (filters.fulfillmentSource && filters.fulfillmentSource.length > 0) ||
      (filters.merchantOperationStatus &&
        filters.merchantOperationStatus.length > 0) ||
      (filters.merchantSettlementStatus &&
        filters.merchantSettlementStatus.length > 0),
  );

  const affiliateFilterIsActive = Boolean(
    filters.affiliateId && filters.affiliateId.length > 0,
  );

  const canShowUnifiedOperationFilters = adminCompanies
    ? adminCompanies.length > 0
    : isAdmin && !isMerchant;

  const sourceFilterIsActive = Boolean(
    filters.sourceType && filters.sourceType.length > 0,
  );

  const hasOrderSourceTrackingApp = hasAnyCompanyAppSlug(
    activeCompanyAppSlugSet,
    ORDER_SOURCE_TRACKING_APP_SLUGS,
  );

  const showOrderSourceFilter =
    canShowUnifiedOperationFilters &&
    (hasOrderSourceTrackingApp || sourceFilterIsActive);

  const showMerchantOperationFilters =
    canShowUnifiedOperationFilters &&
    (merchantOptions.length > 0 ||
      merchantOperationFilterIsActive ||
      hasMerchantOperationsApp);

  const showAffiliateOperationFilter =
    canShowUnifiedOperationFilters &&
    (hasAffiliateOperationsApp ||
      affiliateOptions.length > 0 ||
      affiliateFilterIsActive);

  const showUnifiedOperationFilters =
    showMerchantOperationFilters || showAffiliateOperationFilter;

  return {
    hasAgentWorkspace,
    canShowUnifiedOperationFilters,
    showOrderSourceFilter,
    showMerchantOperationFilters,
    showAffiliateOperationFilter,
    showUnifiedOperationFilters,
    merchantOperationFilterIsActive,
    affiliateFilterIsActive,
    sourceFilterIsActive,
  };
}
