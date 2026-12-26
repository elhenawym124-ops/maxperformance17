import React, { useState } from "react";
import { AlertTriangle, ChevronDown, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import type { MyCompany } from "../../../hooks/useMyCompanies";
import { cn } from "../../../lib/utils";
import { formatNumber, getPrimaryResultMeta } from "../../../utils/facebookAdsHelpers";
import { attentionOf, isQuiet, type AdsAccountRow, type AdsPeriod, type Attention } from "./adsAccounts";
import { useCompaniesAds } from "./useCompaniesAds";

const campaignsAr = (count: number) =>
  count === 1 ? "حملة" : count === 2 ? "حملتين" : `${formatNumber(count)} ${count <= 10 ? "حملات" : "حملة"}`;

const AR = {
  title: "إعلانات كل الشركات",
  periods: { today: "اليوم", yesterday: "أمس", last_7d: "آخر 7 أيام" } as Record<AdsPeriod, string>,
  refresh: "تحديث",
  account: "الحساب",
  state: "الحالة",
  spend: "الصرف",
  results: "النتائج",
  roas: "العائد",
  left: "الباقي",
  capLeft: "من حد الصرف",
  prepaid: "رصيد مدفوع مقدماً",
  active: (count: number) => (count ? `${campaignsAr(count)} شغالة` : "مفيش حملات شغالة"),
  unusable: (label?: string) => label,
  attention: {
    capReached: "وصل لحد الصرف",
    capLow: "حد الصرف قرب يخلص",
    failed: "تعذرت القراءة من Meta",
    idle: "حملات شغالة من غير صرف",
  } as Partial<Record<Attention, string>>,
  issues: (count: number) => `${campaignsAr(count)} عليها ${count === 1 ? "مشكلة" : "مشاكل"}`,
  quiet: (count: number) => `حسابات من غير حملات شغالة (${formatNumber(count)})`,
  missing: "تعذر التحميل من:",
  unconnected: "من غير حسابات إعلانية:",
  empty: "مفيش حسابات إعلانية مربوطة",
};
const EN: typeof AR = {
  title: "Ads of all companies",
  periods: { today: "Today", yesterday: "Yesterday", last_7d: "Last 7 days" },
  refresh: "Refresh",
  account: "Account",
  state: "Status",
  spend: "Spend",
  results: "Results",
  roas: "ROAS",
  left: "Left",
  capLeft: "of spending cap",
  prepaid: "prepaid balance",
  active: (count) => (count ? `${formatNumber(count)} active` : "No active campaigns"),
  // The server names Meta's account states in Arabic only.
  unusable: () => "Account needs attention in Meta",
  attention: {
    capReached: "Spending cap reached",
    capLow: "Spending cap almost used",
    failed: "Could not read from Meta",
    idle: "Active but not spending",
  },
  issues: (count) => (count === 1 ? "1 campaign with an issue" : `${formatNumber(count)} campaigns with issues`),
  quiet: (count) => `Accounts without active campaigns (${formatNumber(count)})`,
  missing: "Could not load:",
  unconnected: "No ad accounts:",
  empty: "No ad accounts connected",
};
type Texts = typeof AR;

const STOPS_ADS: Attention[] = ["unusable", "capReached", "issues"];
const COLUMNS = "lg:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]";

/** Opens a page in the company it is about, whichever one is open. */
const inCompany = (path: string, company: MyCompany, params: Record<string, string> = {}) =>
  `${path}?${new URLSearchParams({ ...params, switchCompany: company.id })}`;

const Money: React.FC<{ value: number; currency: string }> = ({ value, currency }) => (
  <>
    <span className="font-mono tabular-nums">{formatNumber(value, 2)}</span> {currency === "EGP" ? "ج.م" : currency}
  </>
);

/** Without a value it keeps its column on a wide screen, and gives up its place on a phone. */
const Cell: React.FC<{ label: string; note?: React.ReactNode; children: React.ReactNode }> = ({ label, note, children }) => (
  <div className={cn("min-w-0", !children && "max-lg:hidden")}>
    <div className="text-[11px] text-muted-foreground lg:hidden">{label}</div>
    <div className="truncate text-sm font-semibold">{children || "—"}</div>
    {note && <div className="truncate text-[11px] text-muted-foreground">{note}</div>}
  </div>
);

const AccountRow: React.FC<{ row: AdsAccountRow; period: AdsPeriod; t: Texts; isEn: boolean }> = ({ row, period, t, isEn }) => {
  const { performance, currency } = row;
  const attention = attentionOf(row, period);
  const issues = row.campaignsWithIssues ?? [];
  const hasCap = typeof row.capLeft === "number";
  // Meta gives a prepaid balance only as a sentence, with the amount between brackets.
  const prepaid = row.prepaid && (/\(([^()]*\d[^()]*)\)/.exec(row.prepaid)?.[1] ?? row.prepaid);
  const result = performance && getPrimaryResultMeta(performance, null, isEn);
  const state =
    attention === "unusable" ? t.unusable(row.statusLabel) : attention === "issues" ? t.issues(issues.length) : attention ? t.attention[attention] : t.active(row.activeCampaigns ?? 0);

  return (
    <li>
      <Link
        to={inCompany("/advertising/facebook-ads", row.companies[0], { adAccountId: row.accountId })}
        className={cn("grid grid-cols-3 gap-x-3 gap-y-2.5 px-3 py-3 text-foreground transition-colors hover:bg-muted/40 sm:px-6 lg:items-center", COLUMNS)}
      >
        <div className="col-span-3 min-w-0 lg:col-span-1">
          <div className="truncate text-sm font-semibold">{row.name}</div>
          <div className="truncate text-xs text-muted-foreground">{row.companies.map(({ name }) => name).join(isEn ? ", " : "، ")}</div>
        </div>
        <div
          className={cn(
            "col-span-3 flex min-w-0 items-center gap-1.5 text-xs font-medium lg:col-span-1",
            !attention ? "text-muted-foreground" : STOPS_ADS.includes(attention) ? "text-destructive" : "text-warning",
          )}
        >
          {attention && <AlertTriangle className="size-3.5 shrink-0" aria-hidden />}
          <span className="truncate" title={attention === "issues" ? issues.join("\n") : undefined}>{state}</span>
        </div>
        {performance && result && (
          <>
            <Cell label={t.spend}>
              <Money value={performance.spend} currency={currency} />
            </Cell>
            <Cell label={t.results} note={result.value > 0 && <Money value={result.cost} currency={currency} />}>
              <span className="font-mono tabular-nums">{formatNumber(result.value)}</span> {result.value > 0 && result.label}
            </Cell>
            <Cell label={t.roas}>
              {performance.purchaseValue > 0 && <span className="font-mono tabular-nums">{formatNumber(performance.roas, 2)}x</span>}
            </Cell>
            <Cell label={t.left} note={hasCap ? t.capLeft : prepaid && t.prepaid}>
              {hasCap ? <Money value={row.capLeft ?? 0} currency={currency} /> : prepaid}
            </Cell>
          </>
        )}
      </Link>
    </li>
  );
};

const CompanyLinks: React.FC<{ label: string; companies: MyCompany[] }> = ({ label, companies }) => (
  <p className="flex flex-wrap gap-x-3 gap-y-1 border-b border-border/70 px-3 py-2.5 text-xs text-muted-foreground sm:px-6">
    <span>{label}</span>
    {companies.map((company) => (
      <Link key={company.id} to={inCompany("/advertising/facebook-ads/connection", company)} className="font-medium text-foreground underline-offset-4 hover:underline">
        {company.name}
      </Link>
    ))}
  </p>
);

const AllCompaniesAdsPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = Boolean(i18n.language?.startsWith("en"));
  const t = isEn ? EN : AR;
  const [params, setParams] = useSearchParams();
  const asked = params.get("period") as AdsPeriod | null;
  const period = asked && asked in t.periods ? asked : "today";
  const { rows, missing, unconnected, loading, refresh } = useCompaniesAds(period);
  const [showsQuiet, setShowsQuiet] = useState(false);
  const quiet = rows.filter((row) => isQuiet(row, period));
  const busy = rows.filter((row) => !isQuiet(row, period));
  const list = (items: AdsAccountRow[]) => (
    <ul className="divide-y divide-border/70 border-b border-border/70">
      {items.map((row) => (
        <AccountRow key={row.accountId} row={row} period={period} t={t} isEn={isEn} />
      ))}
    </ul>
  );

  return (
    <div dir={isEn ? "ltr" : "rtl"} className="min-h-screen bg-card text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-3 py-4 sm:px-6">
        <h1 className="text-lg font-bold">{t.title}</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-border/70 p-0.5">
            {(Object.keys(t.periods) as AdsPeriod[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === period}
                onClick={() => setParams({ period: key }, { replace: true })}
                className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-all active:scale-[0.97]", key === period ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {t.periods[key]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label={t.refresh}
            title={t.refresh}
            className="rounded-lg border border-border/70 p-2 transition-all hover:bg-muted active:scale-[0.97] disabled:opacity-50"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </header>

      {missing.length > 0 && <CompanyLinks label={t.missing} companies={missing} />}
      {loading && !rows.length ? (
        <div className="animate-pulse divide-y divide-border/70" aria-busy>
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="px-3 py-5 sm:px-6">
              <div className="h-4 w-2/3 rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : (
        <div className={cn("transition-opacity", loading && "opacity-60")}>
          {busy.length > 0 && (
            <>
              <div className={cn("hidden gap-x-3 border-b border-border/70 px-6 py-2 text-[11px] font-medium text-muted-foreground lg:grid", COLUMNS)}>
                {[t.account, t.state, t.spend, t.results, t.roas, t.left].map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
              {list(busy)}
            </>
          )}
          {!rows.length && !missing.length && <p className="px-3 py-12 text-center text-sm text-muted-foreground sm:px-6">{t.empty}</p>}
          {quiet.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={showsQuiet}
                onClick={() => setShowsQuiet((shown) => !shown)}
                className="flex w-full items-center gap-2 border-b border-border/70 px-3 py-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 sm:px-6"
              >
                <ChevronDown className={cn("size-3.5 transition-transform", showsQuiet && "rotate-180")} />
                {t.quiet(quiet.length)}
              </button>
              {showsQuiet && list(quiet)}
            </>
          )}
          {unconnected.length > 0 && <CompanyLinks label={t.unconnected} companies={unconnected} />}
        </div>
      )}
    </div>
  );
};

export default AllCompaniesAdsPage;
