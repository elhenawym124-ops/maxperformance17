import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../services/apiClient";
import { Bot, CheckCircle2, Code2, ExternalLink, KeyRound, UserRound, Wallet } from "lucide-react";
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
    <div dir="rtl" className="flex min-h-screen flex-col bg-muted/25 text-foreground">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-petrol text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-emerald-300">
              <Code2 className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight">
                  MaxP <span className="font-normal text-white/70">partners</span>
                </span>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white">
                  {t("partner.title", "بوابة شركاء الإيجنت")}
                </span>
              </div>
              {partner?.companyName && (
                <p className="text-[11px] text-white/70 truncate">{partner.companyName}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
            <a
              href="/settings/developer"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-white/85 hover:bg-white/10 hover:text-white transition-colors"
            >
              <span>{t("partner.switchHub", "المفاتيح و OAuth")}</span>
              <ExternalLink className="size-3" />
            </a>
            <a
              href="/developer"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-white/85 hover:bg-white/10 hover:text-white transition-colors"
            >
              <span>{t("partner.switchThemeStudio", "استوديو القوالب")}</span>
              <ExternalLink className="size-3" />
            </a>
            {partner?.status === "ACTIVE" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-200 shrink-0">
                <CheckCircle2 className="size-3" />
                {t("partner.status.active", "شريك معتمد")}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-5">
        {loading ? (
          <div className="space-y-3">
            <div className="h-10 w-64 rounded-lg bg-muted animate-pulse" />
            <div className="h-32 rounded-xl bg-muted/60 animate-pulse" />
          </div>
        ) : !partner || partner.status === "REJECTED" ? (
          <PartnerJoinRequest partner={partner} onSubmitted={loadMe} />
        ) : partner.status === "PENDING" ? (
          <div className="mx-auto max-w-xl rounded-xl border border-border/60 bg-card p-5 text-center shadow-xs">
            <Bot className="size-8 text-primary mx-auto mb-3 stroke-[1.5]" />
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
