import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../services/apiClient";
import { Bot, Building2, KeyRound, Wallet, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import PartnerJoinRequest from "./PartnerJoinRequest";
import PartnerAgentsTab from "./PartnerAgentsTab";
import PartnerEarningsTab from "./PartnerEarningsTab";
import PartnerProfileTab from "./PartnerProfileTab";
import ApiKeysTab from "../settings/developer/ApiKeysTab";
import ApiDocsTab from "../settings/developer/ApiDocsTab";
import McpTab from "../settings/developer/McpTab";

export interface PartnerInfo {
  companyId: string;
  contactName: string;
  companyName: string;
  status: string;
  revenueSharePct: number;
  requestedAt?: string;
  decidedAt?: string;
}

export interface PartnerPayoutRequest {
  id: string;
  amount: number;
  currency: string;
  payoutMethod: string;
  status: string;
  transactionRef?: string;
  reviewNotes?: string;
  createdAt: string;
  paidAt?: string | null;
}

export interface PartnerEarnings {
  revenueSharePct: number;
  activeAgents: number;
  activeMerchants: number;
  monthlyEarnings: number;
  lifetimeEarnings: number;
  totalPaid?: number;
  pendingPayout?: number;
  availableBalance?: number;
  minPayoutAmount?: number;
  payoutRequests?: PartnerPayoutRequest[];
  rows: Array<{
    companyId: string;
    agentName: string;
    templateSlug: string;
    monthlyPrice: number;
    shareAmount: number;
    status: string;
  }>;
}

type PartnerTab = "agents" | "keys" | "earnings" | "profile";

/**
 * External agent-partner portal at /partner. Same platform account (JWT) —
 * a dedicated merchant-free surface: my agents, keys/docs, earnings, profile.
 */
export default function PartnerPortalPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [partner, setPartner] = useState<PartnerInfo | null>(null);
  const [earnings, setEarnings] = useState<PartnerEarnings | null>(null);
  const [tab, setTab] = useState<PartnerTab>("agents");

  const loadMe = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{
        partner?: PartnerInfo | null;
        earnings?: PartnerEarnings | null;
      }>("/agent-partner/me");
      setPartner(res?.data?.partner || null);
      setEarnings(res?.data?.earnings || null);
    } catch {
      setPartner(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const tabs: { key: PartnerTab; label: string; icon: React.ReactNode }[] = [
    { key: "agents", label: t("partner.tabs.agents", "إيجنتاتي"), icon: <Bot className="size-4 stroke-[1.5]" /> },
    { key: "keys", label: t("partner.tabs.keys", "المفاتيح والمستندات"), icon: <KeyRound className="size-4 stroke-[1.5]" /> },
    { key: "earnings", label: t("partner.tabs.earnings", "الأرباح"), icon: <Wallet className="size-4 stroke-[1.5]" /> },
    { key: "profile", label: t("partner.tabs.profile", "الملف"), icon: <UserRound className="size-4 stroke-[1.5]" /> },
  ];

  return (
    <div dir="rtl" className="min-h-screen bg-background">
      <header className="border-b border-border/70 bg-card">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Building2 className="size-5 stroke-[1.5]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-foreground truncate">
                {t("partner.title", "بوابة شركاء الإيجنت")}
              </h1>
              {partner?.companyName && (
                <p className="text-xs text-muted-foreground truncate">{partner.companyName}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/settings/developer"
              className="text-xs font-medium text-muted-foreground hover:text-foreground border border-border/60 rounded-md px-2.5 py-1"
            >
              {t("partner.switchHub", "المفاتيح و OAuth")}
            </a>
            <a
              href="/developer"
              className="text-xs font-medium text-muted-foreground hover:text-foreground border border-border/60 rounded-md px-2.5 py-1"
            >
              {t("partner.switchThemeStudio", "استوديو القوالب")}
            </a>
            {partner?.status === "ACTIVE" && (
              <span className="text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-md shrink-0">
                {t("partner.status.active", "شريك معتمد")}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-5">
        {loading ? (
          <div className="space-y-3">
            <div className="h-10 w-64 rounded-lg bg-muted animate-pulse" />
            <div className="h-32 rounded-xl bg-muted/60 animate-pulse" />
          </div>
        ) : !partner || partner.status === "REJECTED" ? (
          <PartnerJoinRequest partner={partner} onSubmitted={loadMe} />
        ) : partner.status === "PENDING" ? (
          <div className="max-w-xl rounded-xl border border-border/60 bg-card p-5 text-center">
            <Building2 className="size-8 text-primary mx-auto mb-3 stroke-[1.5]" />
            <h2 className="text-sm font-bold text-foreground">
              {t("partner.pending.title", "طلبك قيد المراجعة")}
            </h2>
            <p className="text-xs text-muted-foreground mt-1.5">
              {t("partner.pending.body", "فريق ماكس بيراجع طلب الانضمام ويرد عليك. لسه ما تقدرش تبني إيجنتات لحد الاعتماد.")}
            </p>
          </div>
        ) : (
          <>
            <nav className="flex gap-1 border-b border-border/70 overflow-x-auto scrollbar-none mb-4">
              {tabs.map(({ key, label, icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={cn(
                    "flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors active:scale-[0.97]",
                    tab === key
                      ? "border-primary text-primary font-semibold"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </nav>

            {tab === "agents" && <PartnerAgentsTab onChanged={loadMe} />}
            {tab === "keys" && (
              <div className="space-y-6">
                <ApiKeysTab />
                <ApiDocsTab />
                <McpTab />
              </div>
            )}
            {tab === "earnings" && <PartnerEarningsTab earnings={earnings} onChanged={loadMe} />}
            {tab === "profile" && <PartnerProfileTab partner={partner} earnings={earnings} />}
          </>
        )}
      </main>
    </div>
  );
}
