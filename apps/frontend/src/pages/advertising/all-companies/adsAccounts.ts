/** Pure helpers for showing the ad accounts of several companies as one list. */
import type { MyCompany } from "../../../hooks/useMyCompanies";
import type { FacebookAdsPerformanceSummary } from "../../../services/facebookAdsService";

export type AdsPeriod = "today" | "yesterday" | "last_7d";
const PERIOD_DAYS: Record<AdsPeriod, number> = { today: 1, yesterday: 1, last_7d: 7 };

/** One ad account as Meta answers now. Only the first part is there when Meta did not answer. */
export interface AdsAccount {
  accountId: string;
  name: string;
  currency: string;
  isActive: boolean;
  failed: boolean;
  isUsable?: boolean;
  statusLabel?: string;
  performance?: FacebookAdsPerformanceSummary["totals"];
  activeCampaigns?: number;
  campaignsWithIssues?: string[];
  capLeft?: number | null;
  prepaid?: string | null;
}

export interface AdsAccountRow extends AdsAccount {
  /** The companies it is connected in, the one that uses it first. */
  companies: [MyCompany, ...MyCompany[]];
}

export type Attention = "unusable" | "issues" | "capReached" | "capLow" | "failed" | "idle";
/** What stops the ads now comes first. */
const URGENCY: Attention[] = ["unusable", "capReached", "issues", "capLow", "failed", "idle"];

export function attentionOf(account: AdsAccount, period: AdsPeriod): Attention | null {
  if (account.failed) return "failed";
  if (account.isUsable === false) return "unusable";
  const spend = account.performance?.spend ?? 0;
  const capLeft = account.capLeft ?? null;
  if (capLeft === 0) return "capReached";
  if (account.campaignsWithIssues?.length) return "issues";
  if (capLeft !== null && spend > 0 && capLeft <= spend / PERIOD_DAYS[period]) return "capLow";
  return account.activeCampaigns && spend === 0 ? "idle" : null;
}

/** Nothing runs on it, nothing was spent and nothing is wrong. */
export const isQuiet = (account: AdsAccount, period: AdsPeriod): boolean =>
  !attentionOf(account, period) && !account.activeCampaigns && !account.performance?.spend;

/**
 * One Meta login can be connected in several companies, which then list the same accounts: each
 * is shown once. What needs attention comes first, then the highest spend.
 */
export function toRows(
  answers: Array<{ company: MyCompany; accounts: AdsAccount[] }>,
  period: AdsPeriod,
): AdsAccountRow[] {
  const rows = new Map<string, AdsAccountRow>();
  for (const { company, accounts } of answers) {
    for (const account of accounts) {
      const known = rows.get(account.accountId);
      if (!known) rows.set(account.accountId, { ...account, companies: [company] });
      else {
        const isBetter = (known.failed && !account.failed) || (known.failed === account.failed && !known.isActive && account.isActive);
        rows.set(account.accountId, {
          ...(isBetter ? account : known),
          companies: isBetter ? [company, ...known.companies] : [...known.companies, company],
        });
      }
    }
  }
  const urgency = (row: AdsAccountRow) => {
    const attention = attentionOf(row, period);
    return attention ? URGENCY.indexOf(attention) : URGENCY.length;
  };
  return [...rows.values()].sort(
    (first, second) =>
      urgency(first) - urgency(second) ||
      (second.performance?.spend ?? 0) - (first.performance?.spend ?? 0),
  );
}
