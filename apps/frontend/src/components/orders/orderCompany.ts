/**
 * Orders of several companies in one list. Two companies can use the same order number, so the
 * number alone never says which order is meant. `companyId` is set only while the list shows the
 * work of someone in several companies; without it everything is as for one company.
 */
export interface OrderOfCompany {
  orderNumber: string;
  companyId?: string | null;
}

/** What identifies an order in the list, the selection and React keys. */
export const orderKey = ({ companyId, orderNumber }: OrderOfCompany): string =>
  companyId ? `${companyId}|${orderNumber}` : orderNumber;

/** Selected keys by company; the open company is "". */
export const orderNumbersByCompany = (keys: string[]): Map<string, string[]> => {
  const groups = new Map<string, string[]>();
  for (const key of keys) {
    const at = key.indexOf("|");
    const companyId = at < 0 ? "" : key.slice(0, at);
    groups.set(companyId, [...(groups.get(companyId) ?? []), key.slice(at + 1)]);
  }
  return groups;
};

/** Adds the order's company to an address of the orders pages, which then work in that company. */
export const inOrderCompany = (path: string, companyId?: string | null): string =>
  companyId ? `${path}${path.includes("?") ? "&" : "?"}co=${encodeURIComponent(companyId)}` : path;
