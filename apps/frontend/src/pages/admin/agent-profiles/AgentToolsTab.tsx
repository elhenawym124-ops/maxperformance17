import React, { useCallback, useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Wrench,
  Search,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  FileCode,
  Layers,
  Unlock,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { getAgentToolDescription, getAgentToolLabel } from "@/lib/agentLabels";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";

interface AgentToolsTabProps {
  allowedTools: string[];
  agentId: string;
  agentName: string;
  companyId?: string;
  onRefresh?: () => void;
  /** "open" = write tools run without asking; "required" is the default. */
  approvalMode?: string;
  onSetApprovalMode?: (mode: "required" | "open") => void;
  approvalSaving?: boolean;
}

interface ToolMeta {
  name: string;
  description?: string;
  sideEffects?: "read" | "write";
  group?: string;
}

/** Mirrors the server gate: these stay behind approval even in open mode. */
const ALWAYS_APPROVAL_TOOLS = new Set([
  "order_refund",
  "payment_execute",
  "order_cancel",
  "manage_agent_skill",
  "update_agent_identity",
  "update_agent_instructions",
  "update_agent_capabilities",
  "record_learned_rule",
]);

const canonicalTool = (name: string) => name.replace(/\./g, "_");

const KNOWN_GROUP_LABELS: Record<string, string> = {
  order: "طلبات ومبيعات",
  product: "كتالوج المنتجات",
  inventory: "المخزون والمستودعات",
  customer: "بيانات العملاء",
  shipping: "الشحن والتوصيل",
  facebook: "فيسبوك وانستجرام",
  whatsapp: "واتساب ماسنجر",
  governance: "الحوكمة والرقابة",
  system: "النظام والبيئة",
  mcp: "بروتوكول MCP",
};

export default function AgentToolsTab({
  allowedTools,
  agentName,
  companyId,
  approvalMode = "required",
  onSetApprovalMode,
  approvalSaving = false,
}: AgentToolsTabProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isOpenMode = String(approvalMode || "").toLowerCase() === "open";

  const [toolMetadata, setToolMetadata] = useState<Map<string, ToolMeta>>(new Map());
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "read" | "write" | "approval">("all");

  /** A write tool needs the merchant only when the policy says so. */
  const needsApproval = useCallback(
    (item: { name: string; sideEffects: "read" | "write" }): boolean => {
      if (item.sideEffects !== "write") return false;
      if (!isOpenMode) return true;
      return ALWAYS_APPROVAL_TOOLS.has(canonicalTool(item.name));
    },
    [isOpenMode],
  );

  /* ── Load tools metadata ── */
  useEffect(() => {
    let cancelled = false;
    async function loadMeta() {
      try {
        const queryParam = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
        const res = await fetch(buildApiUrl(`agent/tools${queryParam}`), {
          headers: {
            ...tokenManager.createAuthHeaders(),
            "Content-Type": "application/json",
          },
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && data.success && Array.isArray(data.tools)) {
          const map = new Map<string, ToolMeta>();
          for (const item of data.tools) {
            map.set(item.name, {
              name: item.name,
              description: item.description,
              sideEffects: item.sideEffects,
              group: item.group,
            });
          }
          setToolMetadata(map);
        }
      } catch {
        // Fallback to local heuristic metadata
      }
    }
    loadMeta();
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  /* ── Enriched tool list with sideEffects calculation ── */
  const enrichedTools = useMemo(() => {
    return allowedTools.map((toolName) => {
      const meta = toolMetadata.get(toolName);
      const isWriteHeuristic =
        toolName.includes("create") ||
        toolName.includes("update") ||
        toolName.includes("delete") ||
        toolName.includes("send") ||
        toolName.includes("reply") ||
        toolName.includes("draft") ||
        toolName.includes("cancel") ||
        toolName.includes("refund") ||
        toolName.includes("post") ||
        toolName.includes("set") ||
        toolName.includes("remove") ||
        toolName.includes("assign");

      const sideEffects: "read" | "write" = meta?.sideEffects || (isWriteHeuristic ? "write" : "read");

      // Extract group prefix if not in metadata (e.g. "order.status" -> "order")
      const group = meta?.group || (toolName.includes(".") ? toolName.split(".")[0] : undefined);

      return {
        name: toolName,
        label: getAgentToolLabel(toolName),
        description: getAgentToolDescription(toolName) || meta?.description || undefined,
        sideEffects,
        group,
      };
    });
  }, [allowedTools, toolMetadata]);

  /* ── Stats ── */
  const readToolsCount = useMemo(
    () => enrichedTools.filter((tItem) => tItem.sideEffects === "read").length,
    [enrichedTools]
  );
  const writeToolsCount = useMemo(
    () => enrichedTools.filter((tItem) => tItem.sideEffects === "write").length,
    [enrichedTools]
  );

  /* ── Filtered tools ── */
  const filteredTools = useMemo(() => {
    let list = enrichedTools;
    if (typeFilter === "read") {
      list = list.filter((tItem) => tItem.sideEffects === "read");
    } else if (typeFilter === "write") {
      list = list.filter((tItem) => tItem.sideEffects === "write");
    } else if (typeFilter === "approval") {
      list = list.filter((tItem) => needsApproval(tItem));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (tItem) =>
          tItem.name.toLowerCase().includes(q) ||
          tItem.label.toLowerCase().includes(q) ||
          tItem.description?.toLowerCase().includes(q) ||
          tItem.group?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [enrichedTools, typeFilter, searchQuery, needsApproval]);

  return (
    <div className="max-w-4xl space-y-4 sm:space-y-5">
      {/* ── Execution policy: who approves write tools ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          {isOpenMode ? (
            <Unlock className="size-3.5 text-warning" />
          ) : (
            <ShieldCheck className="size-3.5 text-primary" />
          )}
          {t("agentProfiles.tools.execution", "التنفيذ")}
        </span>
        <div className="flex items-center rounded-lg border border-border/40 bg-muted/50 p-0.5">
          <button
            type="button"
            aria-pressed={!isOpenMode}
            disabled={approvalSaving}
            onClick={() => onSetApprovalMode?.("required")}
            className={cn(
              "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-60",
              !isOpenMode
                ? "bg-card text-primary font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("agentProfiles.tools.modeRequired", "موافقة قبل التنفيذ")}
          </button>
          <button
            type="button"
            aria-pressed={isOpenMode}
            disabled={approvalSaving}
            onClick={() => onSetApprovalMode?.("open")}
            title={
              t(
                "agentProfiles.tools.modeOpenHint",
                "أدوات الكتابة تتنفذ فورًا — ما عدا الدفع والاسترجاع والإلغاء وتعديل الوكيل",
              ) || undefined
            }
            className={cn(
              "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-60",
              isOpenMode
                ? "bg-warning/15 text-warning font-semibold shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("agentProfiles.tools.modeOpen", "مفتوح")}
          </button>
        </div>
      </div>
      {/* ── Summary Stats Banner (Compact on Mobile) ── */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-xl border border-border/70 bg-card p-2 sm:p-3.5 flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-start gap-1 sm:gap-3">
          <div className="size-7 sm:size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Wrench className="size-3.5 sm:size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{t("agentProfiles.tools.totalAllowed", "إجمالي الأدوات")}</p>
            <p className="text-base sm:text-xl font-black text-foreground">{allowedTools.length}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-2 sm:p-3.5 flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-start gap-1 sm:gap-3">
          <div className="size-7 sm:size-10 rounded-lg bg-primary/10 text-primary dark:text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-3.5 sm:size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{t("agentProfiles.tools.readTools", "أدوات قراءة")}</p>
            <p className="text-base sm:text-xl font-black text-primary dark:text-primary">{readToolsCount}</p>
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-2 sm:p-3.5 flex flex-col sm:flex-row items-center sm:items-center text-center sm:text-start gap-1 sm:gap-3">
          <div className="size-7 sm:size-10 rounded-lg bg-warning/10 text-warning dark:text-warning flex items-center justify-center shrink-0">
            <ShieldAlert className="size-3.5 sm:size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-muted-foreground truncate">{t("agentProfiles.tools.writeTools", "أدوات تنفيذ")}</p>
            <p className="text-base sm:text-xl font-black text-warning dark:text-warning">{writeToolsCount}</p>
          </div>
        </div>
      </div>

      {/* ── Filter Bar & Actions ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-full sm:max-w-md">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground/50 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("agentProfiles.tools.searchPlaceholder", "بحث في اسم الأداة أو الوصف...")}
              className="h-9 sm:h-8 pe-8 text-base sm:text-xs bg-card"
            />
          </div>

          <div className="flex items-center bg-muted/50 p-0.5 rounded-lg border border-border/40 shrink-0 justify-center">
            <button
              onClick={() => setTypeFilter("all")}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 min-h-[34px] sm:min-h-[28px] text-xs rounded-md font-medium transition-all text-center",
                typeFilter === "all"
                  ? "bg-card text-foreground shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("common.all", "الكل")}
            </button>
            <button
              onClick={() => setTypeFilter("read")}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 min-h-[34px] sm:min-h-[28px] text-xs rounded-md font-medium transition-all text-center",
                typeFilter === "read"
                  ? "bg-card text-primary dark:text-primary shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("agentProfiles.tools.filterRead", "قراءة")}
            </button>
            <button
              onClick={() => setTypeFilter("write")}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 min-h-[34px] sm:min-h-[28px] text-xs rounded-md font-medium transition-all text-center",
                typeFilter === "write"
                  ? "bg-card text-warning dark:text-warning shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("agentProfiles.tools.filterWrite", "تنفيذ")}
            </button>
            <button
              onClick={() => setTypeFilter("approval")}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 min-h-[34px] sm:min-h-[28px] text-xs rounded-md font-medium transition-all text-center",
                typeFilter === "approval"
                  ? "bg-card text-warning dark:text-warning shadow-sm font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("agentProfiles.tools.filterApproval", "بموافقة")}
            </button>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("/admin/ai-hub?tab=tools")}
          className="h-9 sm:h-8 text-xs gap-1.5 bg-card w-full sm:w-auto justify-center"
        >
          <SlidersHorizontal className="size-3 text-primary" />
          <span>{t("agentProfiles.tools.manageTools", "إدارة صلاحيات الأدوات")}</span>
          <ExternalLink className="size-3 opacity-60 ms-0.5" />
        </Button>
      </div>

      {/* ── Tools Cards Grid / Empty State ── */}
      {filteredTools.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
          {filteredTools.map((tItem) => {
            const isWrite = tItem.sideEffects === "write";
            const groupName = tItem.group
              ? KNOWN_GROUP_LABELS[tItem.group.toLowerCase()] || tItem.group
              : null;

            return (
              <div
                key={tItem.name}
                className={cn(
                  "p-3 sm:p-3.5 rounded-xl border bg-card transition-all duration-150 flex flex-col justify-between gap-2 sm:gap-2.5",
                  isWrite
                    ? "border-warning/20 hover:border-warning/40"
                    : "border-border/70 hover:border-primary/40"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileCode className="size-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate text-xs font-bold text-foreground" title={tItem.name}>
                        {tItem.label}
                      </span>
                    </div>

                    {isWrite ? (
                      needsApproval(tItem) ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-warning dark:text-warning bg-warning/10 border border-warning/20 px-2 py-0.5 rounded-full shrink-0">
                          <ShieldAlert className="size-2.5" />
                          {t("agentProfiles.tools.needsApproval", "بموافقة")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-success bg-success/10 border border-success/20 px-2 py-0.5 rounded-full shrink-0">
                          <Zap className="size-2.5" />
                          {t("agentProfiles.tools.autoExecute", "تنفيذ فوري")}
                        </span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary dark:text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-full shrink-0">
                        <ShieldCheck className="size-2.5" />
                        {t("agentProfiles.tools.sideEffectRead", "قراءة واستعلام")}
                      </span>
                    )}
                  </div>

                  {tItem.description ? (
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {tItem.description}
                    </p>
                  ) : null}
                </div>

                {groupName && (
                  <div className="pt-2 border-t border-border/40 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Layers className="size-3 opacity-60" />
                    <span>{groupName}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : allowedTools.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/50 p-8 text-center space-y-3">
          <div className="size-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Wrench className="size-6" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h4 className="text-sm font-bold text-foreground">
              {t("agentProfiles.tools.emptyTitle", "لا توجد أدوات مصرحة")}
            </h4>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t(
                "agentProfiles.tools.emptyDesc",
                `لم يتم منح أي صلاحيات أدوات لـ ${agentName} حتى الآن. يمكنك تزويده بصلاحيات من لوحة الأدوات.`
              )}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => navigate("/admin/ai-hub?tab=tools")}
            className="h-8 text-xs gap-1.5"
          >
            <Wrench className="size-3" />
            {t("agentProfiles.tools.assignTools", "تخصيص أدوات للوكيل")}
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          {t("agentProfiles.tools.noMatch", "لا توجد أدوات مطابقة لبحثك.")}
        </div>
      )}
    </div>
  );
}
