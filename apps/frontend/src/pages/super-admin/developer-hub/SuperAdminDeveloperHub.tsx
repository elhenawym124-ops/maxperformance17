import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Activity,
  Blocks,
  BookOpen,
  Code2,
  Database,
  ExternalLink,
  Key,
  RefreshCw,
  Webhook,
} from "lucide-react";
import { apiClient } from "../../../services/apiClient";
import { getDirection } from "../../../i18n";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OverviewCards } from "./OverviewCards";
import { MerchantKeysPanel } from "./MerchantKeysPanel";
import { OAuthAppsPanel } from "./OAuthAppsPanel";
import { WebhooksPanel } from "./WebhooksPanel";
import { MetafieldsPanel } from "./MetafieldsPanel";
import { UsageAndAuditPanel } from "./UsageAndAuditPanel";
import {
  AdminAppPayoutRow,
  ApiUsageRow,
  CreateMerchantCredentialInput,
  CredentialAuditRow,
  DeveloperHubOverview,
  MerchantCredentialRow,
  MetafieldRow,
  OAuthAppRow,
  OAuthInstallationRow,
  UserApiKeyRow,
  WebhookConfigRow,
  WebhookLogRow,
} from "./types";

/**
 * SuperAdminDeveloperHub
 * Platform-wide observability and governance over Merchant Developer Hub keys,
 * employee keys, third-party OAuth 2.0 apps/installations, order webhooks, and usage audits.
 */
export default function SuperAdminDeveloperHub() {
  const [activeTab, setActiveTab] = useState("keys");
  const [overview, setOverview] = useState<DeveloperHubOverview | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Keys state
  const [keySubTab, setKeySubTab] = useState<"merchant" | "employee">("merchant");
  const [keyCompanyId, setKeyCompanyId] = useState("");
  const [keySearch, setKeySearch] = useState("");
  const [keyType, setKeyType] = useState("");
  const [keyStatus, setKeyStatus] = useState("");
  const [credentials, setCredentials] = useState<MerchantCredentialRow[]>([]);
  const [userKeys, setUserKeys] = useState<UserApiKeyRow[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);

  // OAuth apps state
  const [oauthSearch, setOauthSearch] = useState("");
  const [oauthStatus, setOauthStatus] = useState("");
  const [oauthReviewStatus, setOauthReviewStatus] = useState("");
  const [oauthApps, setOauthApps] = useState<OAuthAppRow[]>([]);
  const [appPayouts, setAppPayouts] = useState<AdminAppPayoutRow[]>([]);
  const [oauthLoading, setOauthLoading] = useState(false);

  // Webhooks state
  const [whSubTab, setWhSubTab] = useState<"configs" | "logs">("configs");
  const [whCompanyId, setWhCompanyId] = useState("");
  const [whSearch, setWhSearch] = useState("");
  const [whStatus, setWhStatus] = useState("");
  const [whLogStatus, setWhLogStatus] = useState("");
  const [webhooks, setWebhooks] = useState<WebhookConfigRow[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogRow[]>([]);
  const [webhooksLoading, setWebhooksLoading] = useState(false);

  // Logs state
  const [logKind, setLogKind] = useState<"usage" | "audit">("usage");
  const [logCompanyId, setLogCompanyId] = useState("");
  const [logSource, setLogSource] = useState("");
  const [logStatusGroup, setLogStatusGroup] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [usageLogs, setUsageLogs] = useState<ApiUsageRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<CredentialAuditRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Metafields state
  const [mfCompanyId, setMfCompanyId] = useState("");
  const [mfOwnerType, setMfOwnerType] = useState("");
  const [mfSearch, setMfSearch] = useState("");
  const [metafields, setMetafields] = useState<MetafieldRow[]>([]);
  const [mfLoading, setMfLoading] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiClient.get("/super-admin/developer-hub/overview");
      setOverview(res.data?.data || null);
    } catch {
      toast.error("تعذر تحميل ملخص بوابة المطورين");
    }
  }, []);

  const loadKeys = useCallback(async () => {
    setKeysLoading(true);
    try {
      const params: Record<string, string> = {};
      if (keyCompanyId) params.companyId = keyCompanyId;
      if (keySearch.trim()) params.search = keySearch.trim();
      if (keyStatus) params.status = keyStatus;

      if (keySubTab === "merchant") {
        if (keyType) params.type = keyType;
        const res = await apiClient.get("/super-admin/developer-hub/credentials", { params });
        setCredentials(res.data?.data?.items || []);
      } else {
        const res = await apiClient.get("/super-admin/developer-hub/user-keys", { params });
        setUserKeys(res.data?.data?.items || []);
      }
    } catch {
      toast.error("تعذر تحميل قائمة المفاتيح");
    } finally {
      setKeysLoading(false);
    }
  }, [keyCompanyId, keySearch, keyStatus, keySubTab, keyType]);

  const loadOAuthApps = useCallback(async () => {
    setOauthLoading(true);
    try {
      const params: Record<string, string> = {};
      if (oauthSearch.trim()) params.search = oauthSearch.trim();
      if (oauthStatus) params.status = oauthStatus;
      if (oauthReviewStatus) params.reviewStatus = oauthReviewStatus;
      const [res, payoutsRes] = await Promise.all([
        apiClient.get("/super-admin/developer-hub/oauth-apps", { params }),
        apiClient.get("/super-admin/developer-hub/app-payouts").catch(() => null),
      ]);
      setOauthApps(res.data?.data?.items || []);
      setAppPayouts(payoutsRes?.data?.data?.items || []);
    } catch {
      toast.error("تعذر تحميل تطبيقات OAuth");
    } finally {
      setOauthLoading(false);
    }
  }, [oauthReviewStatus, oauthSearch, oauthStatus]);

  const loadWebhooks = useCallback(async () => {
    setWebhooksLoading(true);
    try {
      const params: Record<string, string> = {};
      if (whCompanyId) params.companyId = whCompanyId;
      if (whSubTab === "configs") {
        if (whSearch.trim()) params.search = whSearch.trim();
        if (whStatus) params.status = whStatus;
        const res = await apiClient.get("/super-admin/developer-hub/webhooks", { params });
        setWebhooks(res.data?.data?.items || []);
      } else {
        if (whLogStatus) params.status = whLogStatus;
        const res = await apiClient.get("/super-admin/developer-hub/webhook-logs", { params });
        setWebhookLogs(res.data?.data?.items || []);
      }
    } catch {
      toast.error("تعذر تحميل بيانات الويب هوك");
    } finally {
      setWebhooksLoading(false);
    }
  }, [whCompanyId, whLogStatus, whSearch, whStatus, whSubTab]);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const params: Record<string, string> = { kind: logKind };
      if (logCompanyId) params.companyId = logCompanyId;
      if (logSearch.trim()) params.search = logSearch.trim();
      if (logKind === "usage") {
        if (logSource) params.source = logSource;
        if (logStatusGroup) params.statusGroup = logStatusGroup;
      }
      const res = await apiClient.get("/super-admin/developer-hub/usage-logs", { params });
      if (logKind === "usage") {
        setUsageLogs(res.data?.data?.items || []);
      } else {
        setAuditLogs(res.data?.data?.items || []);
      }
    } catch {
      toast.error("تعذر تحميل السجلات");
    } finally {
      setLogsLoading(false);
    }
  }, [logCompanyId, logKind, logSearch, logSource, logStatusGroup]);

  const loadMetafields = useCallback(async () => {
    setMfLoading(true);
    try {
      const params: Record<string, string> = {};
      if (mfCompanyId) params.companyId = mfCompanyId;
      if (mfOwnerType) params.ownerType = mfOwnerType;
      if (mfSearch.trim()) params.search = mfSearch.trim();
      const res = await apiClient.get("/super-admin/developer-hub/metafields", { params });
      setMetafields(res.data?.data?.items || []);
    } catch {
      toast.error("تعذر تحميل حقول Metafields");
    } finally {
      setMfLoading(false);
    }
  }, [mfCompanyId, mfOwnerType, mfSearch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === "keys") void loadKeys();
  }, [activeTab, loadKeys]);

  useEffect(() => {
    if (activeTab === "oauth") void loadOAuthApps();
  }, [activeTab, loadOAuthApps]);

  useEffect(() => {
    if (activeTab === "webhooks") void loadWebhooks();
  }, [activeTab, loadWebhooks]);

  useEffect(() => {
    if (activeTab === "logs") void loadLogs();
  }, [activeTab, loadLogs]);

  useEffect(() => {
    if (activeTab === "metafields") void loadMetafields();
  }, [activeTab, loadMetafields]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await loadOverview();
      if (activeTab === "keys") await loadKeys();
      if (activeTab === "oauth") await loadOAuthApps();
      if (activeTab === "webhooks") await loadWebhooks();
      if (activeTab === "metafields") await loadMetafields();
      if (activeTab === "logs") await loadLogs();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateCredential = async (input: CreateMerchantCredentialInput) => {
    const res = await apiClient.post("/super-admin/developer-hub/credentials", input);
    toast.success(res.data?.message || "تم إنشاء المفتاح");
    await Promise.all([loadKeys(), loadOverview()]);
    return res.data?.data?.key ? { key: String(res.data.data.key) } : null;
  };

  const handleRotateCredential = async (row: MerchantCredentialRow, graceHours: number) => {
    const res = await apiClient.post(`/super-admin/developer-hub/credentials/${row.id}/rotate`, {
      graceHours,
    });
    toast.success(res.data?.message || "تم تدوير المفتاح");
    await Promise.all([loadKeys(), loadOverview()]);
    return res.data?.data?.key ? { key: String(res.data.data.key) } : null;
  };

  const handleToggleCredential = async (row: MerchantCredentialRow) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/credentials/${row.id}`, {
      isActive: !row.isActive,
    });
    toast.success(res.data?.message || "تم تحديث المفتاح");
    await Promise.all([loadKeys(), loadOverview()]);
  };

  const handleUpdateRateLimit = async (row: MerchantCredentialRow, rateLimitPerMin: number) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/credentials/${row.id}`, {
      rateLimitPerMin,
    });
    toast.success(res.data?.message || "تم تحديث الحد بنجاح");
    await loadKeys();
  };

  const handleToggleUserKey = async (row: UserApiKeyRow) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/user-keys/${row.id}`, {
      isActive: !row.isActive,
    });
    toast.success(res.data?.message || "تم تحديث مفتاح الموظف");
    await Promise.all([loadKeys(), loadOverview()]);
  };

  const handleToggleOAuthApp = async (app: OAuthAppRow, revokeInstallations = false) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/oauth-apps/${app.id}`, {
      isActive: !app.isActive,
      revokeInstallations,
    });
    toast.success(res.data?.message || "تم تحديث التطبيق");
    await Promise.all([loadOAuthApps(), loadOverview()]);
  };

  const handleReviewOAuthApp = async (
    app: OAuthAppRow,
    decision: "APPROVED" | "REJECTED",
    reviewNotes?: string,
  ) => {
    const res = await apiClient.post(`/super-admin/developer-hub/oauth-apps/${app.id}/review`, {
      decision,
      reviewNotes,
    });
    toast.success(res.data?.message || "تم تسجيل قرار المراجعة");
    await Promise.all([loadOAuthApps(), loadOverview()]);
  };

  const handleDecideAppPayout = async (
    payout: AdminAppPayoutRow,
    decision: "APPROVE" | "MARK_PAID" | "REJECT",
  ) => {
    const res = await apiClient.post(`/super-admin/developer-hub/app-payouts/${payout.id}/decide`, {
      decision,
    });
    toast.success(res.data?.message || "تم تحديث طلب السحب");
    await Promise.all([loadOAuthApps(), loadOverview()]);
  };

  const handleLoadInstallations = async (appId: string): Promise<OAuthInstallationRow[]> => {
    const res = await apiClient.get(`/super-admin/developer-hub/oauth-apps/${appId}/installations`);
    return res.data?.data?.installations || [];
  };

  const handleRevokeInstallation = async (installationId: string) => {
    const res = await apiClient.delete(
      `/super-admin/developer-hub/oauth-installations/${installationId}`,
    );
    toast.success(res.data?.message || "تم سحب التنصيب");
    await Promise.all([loadOAuthApps(), loadOverview()]);
  };

  const handleToggleWebhook = async (w: WebhookConfigRow) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/webhooks/${w.id}`, {
      isActive: !w.isActive,
    });
    toast.success(res.data?.message || "تم تحديث الويب هوك");
    await Promise.all([loadWebhooks(), loadOverview()]);
  };

  const handleResetWebhookFailures = async (w: WebhookConfigRow) => {
    const res = await apiClient.patch(`/super-admin/developer-hub/webhooks/${w.id}`, {
      resetFailures: true,
    });
    toast.success(res.data?.message || "تم إعادة ضبط العداد");
    await Promise.all([loadWebhooks(), loadOverview()]);
  };

  const handleRetryWebhookLog = async (log: WebhookLogRow) => {
    try {
      const res = await apiClient.post(`/super-admin/developer-hub/webhook-logs/${log.id}/retry`);
      if (res.data?.success) {
        toast.success(res.data?.message || "تمت إعادة إرسال الويب هوك بنجاح");
      } else {
        toast.error(res.data?.message || "فشلت إعادة المحاولة");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إعادة إرسال الويب هوك");
    } finally {
      await Promise.all([loadWebhooks(), loadOverview()]);
    }
  };

  const handleDeleteMetafield = async (row: MetafieldRow) => {
    const res = await apiClient.delete(`/super-admin/developer-hub/metafields/${row.id}`);
    toast.success(res.data?.message || "تم حذف الحقل");
    await Promise.all([loadMetafields(), loadOverview()]);
  };

  const handleExportCsv = async () => {
    try {
      const params: Record<string, string> = { kind: logKind };
      if (logCompanyId) params.companyId = logCompanyId;
      if (logSearch.trim()) params.search = logSearch.trim();
      if (logKind === "usage") {
        if (logSource) params.source = logSource;
        if (logStatusGroup) params.statusGroup = logStatusGroup;
      }
      const res = await apiClient.get("/super-admin/developer-hub/usage-logs/export", {
        params,
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = logKind === "audit" ? "developer-audit-logs.csv" : "developer-usage-logs.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("تم تصدير ملف CSV بنجاح");
    } catch {
      toast.error("تعذر تصدير السجلات");
    }
  };

  const companies = overview?.companies || [];

  return (
    <div dir={getDirection()} className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border/60 pb-5 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <Code2 className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              حوكمة ومراقبة بوابة المطورين (Developer Hub)
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">
            إشراف مركزي عبر جميع المتاجر على مفاتيح التجار والموظفين، تطبيقات OAuth 2.0، نقاط
            الويب هوك الصادرة، وسجلات الاستخدام.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/public/ext/openapi.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <BookOpen className="h-4 w-4" />
            OpenAPI 3.0.3
            <ExternalLink className="h-3 w-3" />
          </a>
          <Link
            to="/super-admin/external-api"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            مفاتيح المهام القديمة
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={refreshing}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      <OverviewCards overview={overview} onSelectTab={setActiveTab} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
        <TabsList className="mb-4 flex w-full max-w-full justify-start overflow-x-auto scrollbar-none">
          <TabsTrigger value="keys" className="shrink-0 gap-1.5 whitespace-nowrap">
            <Key className="h-4 w-4" />
            مفاتيح API / MCP والموظفين
          </TabsTrigger>
          <TabsTrigger value="oauth" className="shrink-0 gap-1.5 whitespace-nowrap">
            <Blocks className="h-4 w-4" />
            تطبيقات OAuth والتنصيبات
          </TabsTrigger>
          <TabsTrigger value="webhooks" className="shrink-0 gap-1.5 whitespace-nowrap">
            <Webhook className="h-4 w-4" />
            الويب هوك وإعادة المحاولة
          </TabsTrigger>
          <TabsTrigger value="metafields" className="shrink-0 gap-1.5 whitespace-nowrap">
            <Database className="h-4 w-4" />
            حقول Metafields
          </TabsTrigger>
          <TabsTrigger value="logs" className="shrink-0 gap-1.5 whitespace-nowrap">
            <Activity className="h-4 w-4" />
            حركة الطلبات والتدقيق
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keys">
          <MerchantKeysPanel
            companies={companies}
            credentials={credentials}
            userKeys={userKeys}
            loading={keysLoading}
            subTab={keySubTab}
            onSubTabChange={setKeySubTab}
            companyId={keyCompanyId}
            onCompanyChange={setKeyCompanyId}
            search={keySearch}
            onSearchChange={setKeySearch}
            typeFilter={keyType}
            onTypeFilterChange={setKeyType}
            statusFilter={keyStatus}
            onStatusFilterChange={setKeyStatus}
            onCreateCredential={handleCreateCredential}
            onRotateCredential={handleRotateCredential}
            onToggleCredential={handleToggleCredential}
            onUpdateRateLimit={handleUpdateRateLimit}
            onToggleUserKey={handleToggleUserKey}
          />
        </TabsContent>

        <TabsContent value="oauth">
          <OAuthAppsPanel
            apps={oauthApps}
            appPayouts={appPayouts}
            loading={oauthLoading}
            search={oauthSearch}
            onSearchChange={setOauthSearch}
            statusFilter={oauthStatus}
            onStatusFilterChange={setOauthStatus}
            reviewStatusFilter={oauthReviewStatus}
            onReviewStatusFilterChange={setOauthReviewStatus}
            onToggleApp={handleToggleOAuthApp}
            onReviewApp={handleReviewOAuthApp}
            onDecidePayout={handleDecideAppPayout}
            onLoadInstallations={handleLoadInstallations}
            onRevokeInstallation={handleRevokeInstallation}
          />
        </TabsContent>

        <TabsContent value="webhooks">
          <WebhooksPanel
            companies={companies}
            webhooks={webhooks}
            logs={webhookLogs}
            loading={webhooksLoading}
            subTab={whSubTab}
            onSubTabChange={setWhSubTab}
            companyId={whCompanyId}
            onCompanyChange={setWhCompanyId}
            search={whSearch}
            onSearchChange={setWhSearch}
            statusFilter={whStatus}
            onStatusFilterChange={setWhStatus}
            logStatusFilter={whLogStatus}
            onLogStatusFilterChange={setWhLogStatus}
            onToggleWebhook={handleToggleWebhook}
            onResetFailures={handleResetWebhookFailures}
            onRetryLog={handleRetryWebhookLog}
          />
        </TabsContent>

        <TabsContent value="metafields">
          <MetafieldsPanel
            companies={companies}
            metafields={metafields}
            loading={mfLoading}
            companyId={mfCompanyId}
            onCompanyChange={setMfCompanyId}
            ownerType={mfOwnerType}
            onOwnerTypeChange={setMfOwnerType}
            search={mfSearch}
            onSearchChange={setMfSearch}
            onDeleteMetafield={handleDeleteMetafield}
          />
        </TabsContent>

        <TabsContent value="logs">
          <UsageAndAuditPanel
            companies={companies}
            usageLogs={usageLogs}
            auditLogs={auditLogs}
            loading={logsLoading}
            kind={logKind}
            onKindChange={setLogKind}
            companyId={logCompanyId}
            onCompanyChange={setLogCompanyId}
            sourceFilter={logSource}
            onSourceFilterChange={setLogSource}
            statusGroup={logStatusGroup}
            onStatusGroupChange={setLogStatusGroup}
            search={logSearch}
            onSearchChange={setLogSearch}
            onExportCsv={handleExportCsv}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
