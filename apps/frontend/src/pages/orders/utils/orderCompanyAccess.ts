import type { ActiveCarrierOption } from "../hooks/useOrdersLookupData.types";
import type { Order } from "./orderTransformer.types";

export const ADMIN_ROLES = ["OWNER", "COMPANY_ADMIN", "SUPER_ADMIN", "MANAGER"];

export interface UserCompanyLike {
  id: string;
  name: string;
  phone?: string | null;
  logo?: string | null;
  currency?: string;
  isActive?: boolean;
  role?: string;
  activeApps?: string[];
}

export interface UserAccessLike {
  role?: string;
  companyId?: string | null;
  company?: {
    id?: string;
    name?: string;
    phone?: string | null;
    logo?: string | null;
    currency?: string;
    activeApps?: string[];
  } | null;
  companies?: UserCompanyLike[];
}

export const isRestrictedMultiCompanyRole = (role?: string | null): boolean =>
  role === "MERCHANT" || role === "AFFILIATE";

export const getRoleInCompany = (
  user: UserAccessLike | null | undefined,
  companyId?: string | null,
): string | undefined => {
  if (!companyId || companyId === user?.companyId) return user?.role;
  return user?.companies?.find((c) => c.id === companyId)?.role;
};

export const isAdminInCompany = (
  user: UserAccessLike | null | undefined,
  companyId?: string | null,
): boolean => ADMIN_ROLES.includes(getRoleInCompany(user, companyId) || "");

export const isMerchantInCompany = (
  user: UserAccessLike | null | undefined,
  companyId?: string | null,
): boolean => getRoleInCompany(user, companyId) === "MERCHANT";

export const canSelectInCompany = (
  user: UserAccessLike | null | undefined,
  companyId?: string | null,
): boolean => isAdminInCompany(user, companyId) && !isMerchantInCompany(user, companyId);

export const canSelectOrder = (
  user: UserAccessLike | null | undefined,
  order: Pick<Order, "companyId">,
): boolean => canSelectInCompany(user, order.companyId);

export const getCompanyMeta = (
  user: UserAccessLike | null | undefined,
  companyId?: string | null,
) => {
  const matched = companyId
    ? user?.companies?.find((c) => c.id === companyId)
    : undefined;
  if (matched) {
    return {
      companyName: matched.name || "",
      companyPhone: matched.phone ?? null,
      companyLogo: matched.logo ?? null,
      currency: matched.currency || "EGP",
      activeApps: matched.activeApps || [],
    };
  }
  return {
    companyName: user?.company?.name || "",
    companyPhone: user?.company?.phone ?? null,
    companyLogo: user?.company?.logo ?? null,
    currency: user?.company?.currency || "EGP",
    activeApps: user?.company?.activeApps || [],
  };
};

export const parseOrderRef = (
  ref: string,
  explicitCompanyId?: string | null,
): { key: string; companyId?: string; orderNumber: string } => {
  const at = ref.indexOf("|");
  if (at >= 0) {
    const companyId = ref.slice(0, at) || explicitCompanyId || undefined;
    const orderNumber = ref.slice(at + 1);
    return { key: companyId ? `${companyId}|${orderNumber}` : orderNumber, companyId, orderNumber };
  }
  const companyId = explicitCompanyId || undefined;
  return { key: companyId ? `${companyId}|${ref}` : ref, companyId, orderNumber: ref };
};

export const computeActiveCarrierFlags = (carriers: ActiveCarrierOption[]) => ({
  hasActiveTurbo: carriers.some(
    (c) =>
      c.isActive &&
      (c.providerKey === "TURBO" ||
        c.slug === "turbo" ||
        c.name?.toLowerCase().includes("turbo") ||
        c.name?.includes("تربو")),
  ),
  hasActiveQpExpress: carriers.some(
    (c) =>
      c.isActive &&
      (c.providerKey === "QP_EXPRESS" ||
        c.slug === "qp-express" ||
        c.name?.toLowerCase().includes("qp") ||
        c.name?.includes("كيو بي")),
  ),
  hasActiveBosta: carriers.some(
    (c) =>
      c.isActive &&
      (c.providerKey === "BOSTA" ||
        c.slug === "bosta" ||
        c.name?.toLowerCase().includes("bosta") ||
        c.name?.includes("بوستا")),
  ),
    hasActiveMega: carriers.some(
    (c) =>
      c.isActive &&
      (c.providerKey === "MEGA" ||
        c.slug === "mega" ||
        c.name?.toLowerCase().includes("mega") ||
        c.name?.includes("ميجا")),
  ),
});
