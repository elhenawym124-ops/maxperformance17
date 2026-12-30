import { useAuth } from "./useAuthSimple";

interface AccessUser {
  role?: string | null;
  permissions?: string[];
}

const ADMINS = ["SUPER_ADMIN", "OWNER", "COMPANY_ADMIN"];

/** The same rules the server applies in appControl.js and productCostAccess.js. */
export const companyAccess = (user: AccessUser | null | undefined) => {
  const role = user?.role || "";
  const isAdmin = ADMINS.includes(role);
  const holds = (...keys: string[]) => keys.some((key) => user?.permissions?.includes(key));
  // A visitor of the public store pages is sent to sign in by the button itself.
  const canControlApps = !user || isAdmin || holds("settings.manage");
  return {
    canControlApps,
    canDesignStore: canControlApps || holds("storefront.theme"),
    canViewProductCost:
      isAdmin ||
      ["MANAGER", "MERCHANT"].includes(role) ||
      holds("products.cost.view", "procurement.view", "inventory.manage"),
  };
};

export const useCompanyAccess = () => companyAccess(useAuth().user);
