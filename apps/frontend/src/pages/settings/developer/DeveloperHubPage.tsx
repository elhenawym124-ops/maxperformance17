import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  BuildingStorefrontIcon,
  ChartBarIcon,
  CircleStackIcon,
  CubeTransparentIcon,
  DocumentTextIcon,
  KeyIcon,
  ServerStackIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserApiKeysPanel } from "@/components/api-keys/UserApiKeysPanel";
import { getDirection } from "../../../i18n";
import { getDevStrings } from "./devI18n";
import { devFetch } from "./devApi";
import { PartnerEcosystemOverview } from "./devTypes";
import ApiKeysTab from "./ApiKeysTab";
import ApiDocsTab from "./ApiDocsTab";
import McpTab from "./McpTab";
import UsageTab from "./UsageTab";
import OAuthAppsTab from "./OAuthAppsTab";
import MetafieldsTab from "./MetafieldsTab";
import SandboxStoresPanel from "../../../components/developer/SandboxStoresPanel";

/**
 * Developer Hub - unified merchant & partner developer workbench hosting
 * API/Sandbox keys, OAuth 2.0 apps, docs, MCP, usage, and employee keys.
 */
const DeveloperHubPage: React.FC = () => {
  const { i18n } = useTranslation();
  const s = useMemo(() => getDevStrings(i18n.language), [i18n.language]);
  const [tab, setTab] = useState("keys");
  const [overview, setOverview] = useState<PartnerEcosystemOverview | null>(null);

  useEffect(() => {
    devFetch<{ overview: PartnerEcosystemOverview }>("/partner-overview")
      .then((res) => setOverview(res.overview || null))
      .catch(() => null);
  }, []);

  return (
    <div dir={getDirection()} className="w-full space-y-4">
      <header className="border-b border-border pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground text-balance">{s.hubTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground text-pretty">{s.hubSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            to="/partner"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 hover:bg-muted text-foreground"
          >
            <span>{i18n.language === "en" ? "Agent Partner Portal" : "بوابة شركاء الإيجنت"}</span>
            {overview?.agentPartner?.status && (
              <Badge variant="secondary" className="text-[10px]">
                {overview.agentPartner.status}
              </Badge>
            )}
          </Link>
          <Link
            to="/developer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 hover:bg-muted text-foreground"
          >
            <span>{i18n.language === "en" ? "Theme Studio" : "استوديو القوالب"}</span>
            {overview?.themeDeveloper?.status && (
              <Badge variant="secondary" className="text-[10px]">
                {overview.themeDeveloper.status}
              </Badge>
            )}
          </Link>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="w-full min-w-0">
        <TabsList className="mb-4 flex h-auto w-full max-w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="keys" className="shrink-0 gap-1.5 whitespace-nowrap">
            <KeyIcon className="h-4 w-4" />
            {s.tabs.keys}
          </TabsTrigger>
          <TabsTrigger value="oauth" className="shrink-0 gap-1.5 whitespace-nowrap">
            <CubeTransparentIcon className="h-4 w-4" />
            {i18n.language === "en" ? "OAuth Apps" : "تطبيقات OAuth"}
          </TabsTrigger>
          <TabsTrigger value="docs" className="shrink-0 gap-1.5 whitespace-nowrap">
            <DocumentTextIcon className="h-4 w-4" />
            {s.tabs.docs}
          </TabsTrigger>
          <TabsTrigger value="mcp" className="shrink-0 gap-1.5 whitespace-nowrap">
            <ServerStackIcon className="h-4 w-4" />
            {s.tabs.mcp}
          </TabsTrigger>
          <TabsTrigger value="usage" className="shrink-0 gap-1.5 whitespace-nowrap">
            <ChartBarIcon className="h-4 w-4" />
            {s.tabs.usage}
          </TabsTrigger>
          <TabsTrigger value="metafields" className="shrink-0 gap-1.5 whitespace-nowrap">
            <CircleStackIcon className="h-4 w-4" />
            {i18n.language === "en" ? "Metafields" : "حقول Metafields"}
          </TabsTrigger>
          <TabsTrigger value="sandbox" className="shrink-0 gap-1.5 whitespace-nowrap">
            <BuildingStorefrontIcon className="h-4 w-4" />
            {i18n.language === "en" ? "Dev Stores" : "متاجر التطوير Sandbox"}
          </TabsTrigger>
          <TabsTrigger value="employee-keys" className="shrink-0 gap-1.5 whitespace-nowrap">
            <UsersIcon className="h-4 w-4" />
            مفاتيح الموظفين
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keys">
          <ApiKeysTab />
        </TabsContent>
        <TabsContent value="oauth">
          <OAuthAppsTab />
        </TabsContent>
        <TabsContent value="docs">
          <ApiDocsTab />
        </TabsContent>
        <TabsContent value="mcp">
          <McpTab />
        </TabsContent>
        <TabsContent value="usage">
          <UsageTab />
        </TabsContent>
        <TabsContent value="metafields">
          <MetafieldsTab />
        </TabsContent>
        <TabsContent value="sandbox">
          <SandboxStoresPanel apiBase="/developer" lang={i18n.language} />
        </TabsContent>
        <TabsContent value="employee-keys">
          <UserApiKeysPanel mode="company" />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default DeveloperHubPage;
