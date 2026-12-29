import React from "react";
import {
  TruckIcon,
  PencilIcon,
  TrashIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import { ShippingCompanyLogo } from "./ShippingCompanyLogo";
import { CarrierAccountsList } from "./CarrierAccountsList";
import { MULTI_ACCOUNT_PROVIDERS, isBuiltInShippingCompany, type ShippingCompany } from "../types";

export interface ShippingCompanyCardsViewProps {
  displayedCompanies: ShippingCompany[];
  accountsByProvider?: Record<string, ShippingCompany[]>;
  togglingId: string | null;
  settingDefaultId?: string | null;
  testingConnection: boolean;
  handleToggleActive: (company: ShippingCompany, e: React.MouseEvent) => Promise<void>;
  handleSetDefaultAccount?: (company: ShippingCompany, e: React.MouseEvent) => Promise<void>;
  handleOpenSettings: (company: ShippingCompany, autoActivate?: boolean) => void;
  handleOpenNewAccount?: (providerKey: string) => void;
  handleTestConnection: (companyId: string) => Promise<void>;
  handleDelete: (company: ShippingCompany, e: React.MouseEvent) => Promise<void>;
}

export const ShippingCompanyCardsView: React.FC<ShippingCompanyCardsViewProps> = ({
  displayedCompanies,
  accountsByProvider = {},
  togglingId,
  settingDefaultId = null,
  testingConnection,
  handleToggleActive,
  handleSetDefaultAccount,
  handleOpenSettings,
  handleOpenNewAccount,
  handleTestConnection,
  handleDelete,
}) => {
  return (
    <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {displayedCompanies.map((company) => {
        const hasApiKey = Boolean(company.hasApiCredentials);
        const isLive = company.integrationMode === "LIVE";
        const isDemo = company.integrationMode === "DEMO";
        const providerKey = company.providerKey || "";
        const multiConfig = MULTI_ACCOUNT_PROVIDERS[providerKey];
        const providerAccounts = multiConfig ? (accountsByProvider[providerKey] || []) : [];
        const showAccountsList = Boolean(multiConfig && providerAccounts.length > 1);
        const shown = showAccountsList && multiConfig
          ? { ...company, name: multiConfig.title, slug: multiConfig.slug }
          : company;
        const canAddAccount = Boolean(multiConfig && company.hasApiCredentials && company.isActive);

        return (
          <div
            key={company.id}
            className="rounded-xl border border-border/80 dark:border-border/60 bg-card/60 backdrop-blur-xs p-4 flex flex-col justify-between hover:border-border transition-colors shadow-2xs"
          >
            <div className="space-y-3">
              {/* Top Row: Name, Slug & Active Switch */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ShippingCompanyLogo company={shown} />
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      {shown.name}
                    </h3>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      /{shown.slug || shown.id.slice(0, 8)}
                    </p>
                  </div>
                </div>

                {/* Micro-LED Active Toggle */}
                {!showAccountsList && (
                  <button
                    type="button"
                    onClick={(e) => handleToggleActive(company, e)}
                    disabled={togglingId === company.id}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-hidden ${
                      company.isActive ? "bg-emerald-500" : "bg-muted-foreground/30"
                    }`}
                    title={company.isActive ? "إيقاف العمل بالشركة" : "تفعيل العمل بالشركة"}
                  >
                    <span
                      className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow-2xs transition duration-200 ${
                        company.isActive ? "translate-x-0" : "-translate-x-4"
                      }`}
                    />
                  </button>
                )}
              </div>

              {/* Telemetry Chips */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {company.providerKey === "MAXP_NETWORK" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/15 text-primary dark:text-primary border border-primary/30">
                    <span className="size-1.5 rounded-full bg-primary" />
                    <span>شحن على MaxP</span>
                  </span>
                )}
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  isLive
                    ? "bg-emerald-500/10 text-success dark:text-success border-success/20"
                    : isDemo
                    ? "bg-amber-500/10 text-warning dark:text-warning border-warning/20"
                    : "bg-muted text-muted-foreground border-border/60"
                }`}>
                  <span className={`size-1.5 rounded-full ${isLive ? "bg-emerald-500" : isDemo ? "bg-amber-500" : "bg-muted-foreground"}`} />
                  <span>{company.integrationMode || "MANUAL"}</span>
                </span>

                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-border/60 bg-muted/30 text-muted-foreground">
                  {company.providerKey || "MANUAL"}
                </span>

                {/* Connection status */}
                {isLive && (
                  <span className={`inline-flex items-center text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    hasApiKey
                      ? "text-success dark:text-success bg-success/10"
                      : "text-warning dark:text-warning bg-warning/10"
                  }`}>
                    {hasApiKey ? "API: Configured" : "API: Missing Key"}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Row Actions */}
            {!showAccountsList && (
              <div className="pt-3 mt-3 border-t border-border/60 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenSettings(company, !company.isActive)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border/80 bg-background/80 hover:bg-muted text-foreground transition active:scale-[0.98]"
                >
                  <PencilIcon className="size-3.5 text-muted-foreground" />
                  <span>{company.isActive ? "إعدادات الربط والـ API" : "تفعيل وإعدادات الربط"}</span>
                </button>

                {isLive && company.isActive && (
                  <button
                    type="button"
                    onClick={() => handleTestConnection(company.id)}
                    disabled={testingConnection}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-border/80 bg-background/80 hover:bg-muted text-foreground transition active:scale-[0.98]"
                    title="فحص واختبار الاتصال"
                  >
                    <ArrowPathIcon className={`size-3 text-muted-foreground ${testingConnection ? "animate-spin" : ""}`} />
                    <span>فحص</span>
                  </button>
                )}

                {isBuiltInShippingCompany(company) ? (
                  <span className="text-[11px] text-muted-foreground bg-muted/30 border border-border/40 px-2 py-1 rounded-md shrink-0">
                    شركة مدمجة - استخدم إيقاف العمل
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleDelete(company, e)}
                    className="p-1.5 text-muted-foreground hover:text-destructive rounded-lg hover:bg-destructive/10 transition active:scale-[0.98]"
                    title="حذف الشركة"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                )}
              </div>
            )}

            {(showAccountsList || canAddAccount) && (
              <CarrierAccountsList
                accounts={providerAccounts}
                canAddAccount={canAddAccount}
                togglingId={togglingId}
                settingDefaultId={settingDefaultId}
                onSetDefault={(acc, e) => {
                  if (handleSetDefaultAccount) void handleSetDefaultAccount(acc, e);
                }}
                onOpenSettings={(acc) => handleOpenSettings(acc)}
                onToggleActive={(acc, e) => {
                  void handleToggleActive(acc, e);
                }}
                onDelete={(acc, e) => {
                  void handleDelete(acc, e);
                }}
                onAddAccount={() => handleOpenNewAccount?.(providerKey)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
