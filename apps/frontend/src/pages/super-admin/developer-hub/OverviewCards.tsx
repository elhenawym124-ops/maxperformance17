import React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Blocks,
  Database,
  ExternalLink,
  Key,
  ShieldCheck,
  Users,
  Webhook,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DeveloperHubOverview } from "./types";

interface OverviewCardsProps {
  overview: DeveloperHubOverview | null;
  onSelectTab: (tab: string) => void;
}

export const OverviewCards: React.FC<OverviewCardsProps> = ({
  overview,
  onSelectTab,
}) => {
  if (!overview) return null;

  const hasAlerts =
    overview.webhooks.autoDisabled > 0 ||
    overview.webhooks.pendingRetries > 0 ||
    (overview.oauthApps.inReview || 0) > 0 ||
    (overview.ecosystem.appPayoutsPending || 0) > 0 ||
    overview.ecosystem.agentPartnersPending > 0 ||
    overview.ecosystem.themeDevelopersPending > 0 ||
    overview.ecosystem.themePayoutsPending > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onSelectTab("keys")}
          className="rounded-xl border border-border bg-card p-4 text-start transition hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              مفاتيح التجار والموظفين
            </span>
            <Key className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {overview.merchantCredentials.total + overview.userApiKeys.total}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            <span>API: {overview.merchantCredentials.activeApi}</span>
            <span>· MCP: {overview.merchantCredentials.activeMcp}</span>
            <span>· Sandbox: {overview.merchantCredentials.sandbox}</span>
            <span>· موظفين: {overview.userApiKeys.active}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("oauth")}
          className="rounded-xl border border-border bg-card p-4 text-start transition hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              تطبيقات OAuth 2.0 والتنصيبات
            </span>
            <Blocks className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {overview.oauthApps.active} / {overview.oauthApps.total}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            <span>تنصيبات نشطة: {overview.oauthApps.installationsActive}</span>
            <span>· PKCE: {overview.oauthApps.installationsPkce}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("webhooks")}
          className="rounded-xl border border-border bg-card p-4 text-start transition hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              الويب هوك الصادرة (24 ساعة)
            </span>
            <Webhook className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-foreground">
              {overview.webhooks.active} / {overview.webhooks.total}
            </span>
            {overview.webhooks.autoDisabled > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {overview.webhooks.autoDisabled} متوقف تلقائياً
              </Badge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            <span>إرسالات: {overview.webhooks.logs24h}</span>
            <span>· أخطاء: {overview.webhooks.logsFailed24h}</span>
            <span>· إعادة محاولة: {overview.webhooks.pendingRetries}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("logs")}
          className="rounded-xl border border-border bg-card p-4 text-start transition hover:border-primary/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              حركة API و Metafields
            </span>
            <Activity className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 text-2xl font-bold text-foreground">
            {overview.apiUsage24h.totalRequests.toLocaleString("en-US")}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>أخطاء 24س: {overview.apiUsage24h.errorRequests}</span>
            <span>· متوسط: {overview.apiUsage24h.avgDurationMs}ms</span>
            <span className="inline-flex items-center gap-1">
              <Database className="h-3 w-3" /> {overview.metafields.total} حقول
            </span>
          </div>
        </button>
      </div>

      {hasAlerts && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span className="font-semibold text-foreground">تنبيهات التشغيل والاعتمادات:</span>
            {overview.webhooks.autoDisabled > 0 && (
              <button
                type="button"
                onClick={() => onSelectTab("webhooks")}
                className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 font-medium text-destructive hover:bg-destructive/15"
              >
                {overview.webhooks.autoDisabled} ويب هوك متوقف تلقائياً
              </button>
            )}
            {(overview.oauthApps.inReview || 0) > 0 && (
              <button
                type="button"
                onClick={() => onSelectTab("oauth")}
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary hover:bg-primary/15"
              >
                {overview.oauthApps.inReview} تطبيق OAuth بانتظار الاعتماد
              </button>
            )}
            {(overview.ecosystem.appPayoutsPending || 0) > 0 && (
              <button
                type="button"
                onClick={() => onSelectTab("oauth")}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300"
              >
                {overview.ecosystem.appPayoutsPending} طلب سحب أرباح OAuth معلق
              </button>
            )}
            {overview.ecosystem.agentPartnersPending > 0 && (
              <Link
                to="/super-admin/agent-partners"
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300"
              >
                <Users className="h-3 w-3" />
                {overview.ecosystem.agentPartnersPending} طلب شريك إيجنت معلق
                <ExternalLink className="h-3 w-3" />
              </Link>
            )}
            {(overview.ecosystem.themeDevelopersPending > 0 ||
              overview.ecosystem.themePayoutsPending > 0) && (
              <Link
                to="/super-admin/theme-marketplace"
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary"
              >
                <ShieldCheck className="h-3 w-3" />
                مطورو الثيمات: {overview.ecosystem.themeDevelopersPending} معلق · سحوبات:{" "}
                {overview.ecosystem.themePayoutsPending}
                <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>
          <div className="flex items-center gap-3 text-muted-foreground">
            <button
              type="button"
              onClick={() => onSelectTab("metafields")}
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              Metafields — منتجات: {overview.metafields.PRODUCT} · طلبات: {overview.metafields.ORDER} · عملاء:{" "}
              {overview.metafields.CUSTOMER}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
