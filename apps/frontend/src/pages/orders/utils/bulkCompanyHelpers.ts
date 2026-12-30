import { orderNumbersByCompany } from "./orderCompany";

export interface BulkStatusDef {
  code: string;
  name: string;
  color?: string;
}

const isBulkAssignable = (code: string) => code !== "TRASH" && code !== "DRAFT";

/**
 * In multi-company mode, only statuses present in EVERY company represented in the current
 * selection can be applied across all selected orders.
 */
export function intersectBulkStatuses<T extends BulkStatusDef>(
  selectedOrders: string[],
  orderStatusesByCompany: Map<string, T[]> | undefined,
  fallbackStatuses: T[],
  normalizeStatusCode: (code: string) => string,
): T[] {
  const defaultList = fallbackStatuses.filter((s) => isBulkAssignable(normalizeStatusCode(s.code)));
  if (!orderStatusesByCompany || orderStatusesByCompany.size === 0 || selectedOrders.length === 0) {
    return defaultList;
  }

  const companyIds = [...orderNumbersByCompany(selectedOrders).keys()].filter(Boolean);
  if (companyIds.length === 0) return defaultList;

  const lists = companyIds
    .map((cid) => orderStatusesByCompany.get(cid))
    .filter((list): list is T[] => Array.isArray(list) && list.length > 0);

  if (lists.length !== companyIds.length) return defaultList;

  const first = lists[0]!.filter((s) => isBulkAssignable(normalizeStatusCode(s.code)));
  if (lists.length === 1) return first;

  const sets = lists.slice(1).map((list) => new Set(list.map((s) => normalizeStatusCode(s.code))));
  return first.filter((status) => {
    const code = normalizeStatusCode(status.code);
    return sets.every((set) => set.has(code));
  });
}

export function formatBulkFailureLine({
  orderNumber,
  companyName,
  error,
  orderLabel,
  unknownError,
}: {
  orderNumber: string;
  companyName?: string;
  error?: string;
  orderLabel: string;
  unknownError: string;
}): string {
  const prefix = companyName ? `[${companyName}] ` : "";
  return `${prefix}${orderLabel} ${orderNumber}: ${error || unknownError}`;
}
