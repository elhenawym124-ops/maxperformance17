export const AGENCY_TAB_IDS = [
  "overview",
  "proposals",
  "clients",
  "invoices",
  "approvals",
  "activity",
  "suite",
  "visual-identity",
] as const;

export type AgencyTabId = (typeof AGENCY_TAB_IDS)[number];

export const AGENCY_DEFAULT_TAB: AgencyTabId = "overview";

export const isAgencyTab = (value: string | null | undefined): value is AgencyTabId =>
  Boolean(value) && (AGENCY_TAB_IDS as readonly string[]).includes(value as string);
