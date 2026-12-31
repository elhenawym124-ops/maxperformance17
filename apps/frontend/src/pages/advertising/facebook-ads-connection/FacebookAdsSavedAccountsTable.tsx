import React from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import type { FacebookAdsSavedAdAccountStatus } from "../../../services/facebookAdsService";
import type { AdsConnectionTexts } from "../facebookAdsConnection.constants";

type MetaStatusTone = "success" | "destructive" | "warning" | "muted";

const metaStatusInfo = (
  code: string,
  t: AdsConnectionTexts,
): { text: string; tone: MetaStatusTone } => {
  switch (code) {
    case "1":
      return { text: t.statusMetaActive, tone: "success" };
    case "2":
      return { text: t.statusMetaDisabled, tone: "destructive" };
    case "7":
      return { text: t.statusMetaReview, tone: "warning" };
    case "3":
    case "8":
    case "9":
      return { text: t.statusMetaPaymentDue, tone: "warning" };
    case "100":
    case "101":
      return { text: t.statusMetaClosed, tone: "destructive" };
    default:
      return { text: t.statusMetaUnavailable, tone: "muted" };
  }
};

const toneClass: Record<MetaStatusTone, string> = {
  success: "bg-success/10 text-success dark:bg-success/15 dark:text-success",
  destructive:
    "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive",
  warning: "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning",
  muted: "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground",
};

const dotClass: Record<MetaStatusTone, string> = {
  success: "bg-success",
  destructive: "bg-destructive",
  warning: "bg-warning",
  muted: "bg-muted",
};

interface Props {
  accounts: FacebookAdsSavedAdAccountStatus[];
  loading: boolean;
  activatingAccountId?: string | null;
  onSetActive?: (account: FacebookAdsSavedAdAccountStatus) => void;
  changingAccountId?: string | null;
  onToggleHidden?: (account: FacebookAdsSavedAdAccountStatus) => void;
  t: AdsConnectionTexts;
}

export const FacebookAdsSavedAccountsTable: React.FC<Props> = ({
  accounts,
  loading,
  activatingAccountId,
  onSetActive,
  changingAccountId,
  onToggleHidden,
  t,
}) => {
  const visibleAccounts = accounts.filter((account) => !account.isHidden);
  const activeVisible = visibleAccounts.filter((account) => account.isActive);
  const chosen = activeVisible.length === 1 ? activeVisible[0] : null;
  const orderedAccounts = chosen
    ? [chosen, ...accounts.filter((account) => account.id !== chosen.id)]
    : accounts;
  const showChooseWarning = visibleAccounts.length > 0 && !chosen;

  return (
    <>
      {showChooseWarning ? (
        <p className="mt-4 text-xs font-semibold text-warning dark:text-warning">
          {t.chooseActiveWarning}
        </p>
      ) : null}
      <div
        className={[
          showChooseWarning ? "mt-2" : "mt-4",
          "overflow-x-auto rounded-xl border border-border dark:border-border",
        ].join(" ")}
      >
      <table className="w-full text-start text-xs">
        <thead className="bg-muted/90 text-muted-foreground dark:bg-muted dark:text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 text-start font-semibold">{t.tableAccount}</th>
            <th className="hidden px-4 py-2.5 text-start font-semibold sm:table-cell">{t.tableSource}</th>
            <th className="hidden px-4 py-2.5 text-start font-semibold sm:table-cell">{t.tableCurrency}</th>
            <th className="px-4 py-2.5 text-start font-semibold">{t.tableStatus}</th>
            <th className="hidden px-4 py-2.5 text-start font-semibold sm:table-cell">{t.tableTokenType}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border dark:divide-border">
          {loading ? (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                <Loader2 className="me-2 inline-block h-4 w-4 animate-spin text-primary" />
                {t.loadingAccounts}
              </td>
            </tr>
          ) : accounts.length ? (
            orderedAccounts.map((account) => {
              const metaStatus = account.metaHealth?.accountStatus;
              const statusMeta = metaStatus ? metaStatusInfo(metaStatus, t) : null;
              const isChosen = chosen?.id === account.id;
              const isActivating = activatingAccountId === account.id;

              return (
                <tr
                  key={account.id}
                  className="transition-colors hover:bg-muted dark:hover:bg-muted"
                >
                  <td className="px-4 py-3">
                    <p className="font-bold text-foreground dark:text-white">
                      {account.name}
                    </p>
                    <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {account.accountId}
                    </p>
                    {account.tokenSource === "system_user" &&
                    (account.systemUserLabel || account.systemUserTokenLast4) ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1 sm:hidden">
                        {account.systemUserLabel ? (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                            {account.systemUserLabel}
                          </span>
                        ) : null}
                        {account.systemUserTokenLast4 ? (
                          <span
                            dir="ltr"
                            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground"
                          >
                            ••••{account.systemUserTokenLast4}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </td>
                  <td className="hidden px-4 py-3 font-medium text-foreground sm:table-cell dark:text-muted-foreground">
                    {account.connectionSource?.facebookUserName ||
                      account.connectionSource?.facebookUserEmail ||
                      (account.tokenSource === "system_user" ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{account.systemUserLabel || t.systemUserSource}</span>
                          {account.systemUserTokenLast4 ? (
                            <span
                              dir="ltr"
                              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground"
                            >
                              ••••{account.systemUserTokenLast4}
                            </span>
                          ) : null}
                        </div>
                      ) : account.connectionSourceId ? (
                        t.facebookAccount
                      ) : (
                        t.legacySource
                      ))}
                  </td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono font-semibold tabular-nums text-foreground dark:bg-muted dark:text-muted-foreground">
                      {account.currency}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {account.isHidden ? (
                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          {t.statusHidden}
                        </span>
                      ) : statusMeta ? (
                        <span
                          className={[
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            toneClass[statusMeta.tone],
                          ].join(" ")}
                        >
                          <span
                            className={[
                              "h-1.5 w-1.5 rounded-full",
                              dotClass[statusMeta.tone],
                            ].join(" ")}
                          />
                          {statusMeta.text}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground dark:bg-muted dark:text-muted-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-muted" />
                          {t.statusSaved}
                        </span>
                      )}

                      {isChosen ? (
                        <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary dark:bg-primary/15 dark:text-primary">
                          {t.chosenBadge}
                        </span>
                      ) : null}

                      {!account.isHidden && !isChosen && onSetActive ? (
                        <button
                          type="button"
                          onClick={() => onSetActive(account)}
                          disabled={isActivating}
                          className="inline-flex h-6 items-center gap-1 rounded-md border border-primary bg-primary/10 px-2 text-[10px] font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-50 dark:border-primary/60 dark:bg-primary/15 dark:text-primary"
                        >
                          {isActivating ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : null}
                          {isActivating ? t.settingActive : t.setActive}
                        </button>
                      ) : null}

                      {account.canHide && onToggleHidden ? (
                        <button
                          type="button"
                          onClick={() => onToggleHidden(account)}
                          disabled={changingAccountId === account.id}
                          className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md border border-border/70 px-2 text-[10px] font-semibold text-foreground transition hover:bg-muted active:scale-[.97] disabled:opacity-50"
                        >
                          {changingAccountId === account.id ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : account.isHidden ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <EyeOff className="h-3 w-3" />
                          )}
                          {account.isHidden ? t.showAccount : t.hideAccount}
                        </button>
                      ) : null}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 font-medium text-foreground sm:table-cell dark:text-muted-foreground">
                    {account.tokenSource === "facebook_account"
                      ? t.tokenFromSource
                      : account.tokenSource === "system_user"
                        ? t.tokenSystemUser
                        : account.hasIsolatedToken
                          ? t.tokenIsolated
                          : t.tokenMissing}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                {t.noSavedAccounts}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </>
  );
};
