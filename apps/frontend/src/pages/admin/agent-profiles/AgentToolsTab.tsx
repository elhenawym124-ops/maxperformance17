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
  ChevronDown,
  Unlock,
  Zap,
  type LucideIcon,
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

interface AgentToolItem {
  name: string;
  label: string;
  description?: string;
  sideEffects: "read" | "write";
  group?: string;
}

type ToolState = "read" | "approval" | "auto";

type TypeFilter = "all" | "read" | "write" | "approval";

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

/** The registry also reports verbs as groups ("get", "list", "bridge"): those are no group at all. */
const UNGROUPED = "other";

/** Domain groups in display order; every other key falls into the last bucket. */
const KNOWN_GROUP_LABELS: Record<string, string> = {
  order: "طلبات ومبيعات",
  orders: "طلبات ومبيعات",
  product: "كتالوج المنتجات",
  products: "كتالوج المنتجات",
  inventory: "المخزون والمستودعات",
  customer: "بيانات العملاء",
  customers: "بيانات العملاء",
  shipping: "الشحن والتوصيل",
  shipment: "الشحن والتوصيل",
  courier: "المندوبون والتوصيل",
  return: "المرتجعات",
  returns: "المرتجعات",
  coupon: "الكوبونات والعروض",
  offers: "الكوبونات والعروض",
  sales: "المبيعات والتقارير",
  payment: "المدفوعات",
  invoice: "الفواتير",
  facebook: "فيسبوك وانستجرام",
  tiktok: "تيك توك",
  pixel: "بيكسل فيسبوك",
  content: "المحتوى والنشر",
  competitor: "المنافسون",
  landing: "صفحات الهبوط",
  conversion: "التحويلات",
  loyalty: "الولاء والنقاط",
  affiliate: "الأفليت",
  affiliates: "الأفليت",
  reviews: "التقييمات",
  review: "التقييمات",
  whatsapp: "واتساب ماسنجر",
  support: "الدعم",
  handoff: "التحويل بين الوكلاء",
  webhook: "Webhooks",
  webhooks: "Webhooks",
  web: "الويب والمواقع",
  audit: "السجل والمراجعة",
  hr: "الفريق والموارد البشرية",
  employee: "الفريق والموارد البشرية",
  team: "الفريق",
  tasks: "المهام",
  agency: "وكالة التسويق",
  booking: "الحجوزات",
  hotel: "الفنادق",
  education: "التعليم والأكاديميات",
  medical: "العيادات والطبي",
  smart_seller: "البائع الذكي",
  store: "المتجر",
  analytics: "التحليلات",
  admin: "الإدارة",
  knowledge_base: "قاعدة المعرفة",
  agent: "إدارة الوكلاء",
  governance: "الحوكمة والرقابة",
  system: "النظام والبيئة",
  mcp: "بروتوكول MCP",
};

const GROUP_ORDER = Object.keys(KNOWN_GROUP_LABELS);

/** Groups may be dotted ("agent.assign"); unknown keys are not groups. */
const groupKeyOf = (tItem: AgentToolItem) => {
  const key = (String(tItem.group || "").toLowerCase().split(".")[0] ?? "");
  return Object.prototype.hasOwnProperty.call(KNOWN_GROUP_LABELS, key) ? key : UNGROUPED;
};

const groupLabel = (key: string) => KNOWN_GROUP_LABELS[key];

/** Catalogue order first, ungrouped tools last. */
const groupRank = (key: string) => (key === UNGROUPED ? GROUP_ORDER.length : GROUP_ORDER.indexOf(key));

/** A header above a single tool says no more than a meta label on its row. */
const MIN_GROUP_SIZE = 2;

/** Quiet by default; only the states that need the merchant's attention carry colour. */
const STATE_META: Record<ToolState, { icon: LucideIcon; labelKey: string; fallback: string; className: string }> = {
  read: {
    icon: ShieldCheck,
    labelKey: "agentProfiles.tools.sideEffectRead",
    fallback: "قراءة واستعلام",
    className: "border-border/70 text-muted-foreground",
  },
  approval: {
    icon: ShieldAlert,
    labelKey: "agentProfiles.tools.needsApproval",
    fallback: "بموافقة",
    className: "border-warning/30 bg-warning/10 text-warning",
  },
  auto: {
    icon: Zap,
    labelKey: "agentProfiles.tools.autoExecute",
    fallback: "تنفيذ فوري",
    className: "border-success/30 bg-success/10 text-success",
  },
};

const SEGMENT =
  "cursor-pointer rounded-md px-3 py-1.5 min-h-[34px] text-xs font-medium transition-colors active:scale-[0.98] disabled:cursor-default disabled:opacity-60 sm:min-h-[28px] sm:px-2.5 sm:py-1";

const SEGMENT_TRACK = "flex items-center rounded-lg border border-border/40 bg-muted/50 p-0.5";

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
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  /** A write tool needs the merchant only when the policy says so. */
  const needsApproval = useCallback(
    (item: { name: string; sideEffects: "read" | "write" }): boolean => {
      if (item.sideEffects !== "write") return false;
      if (!isOpenMode) return true;
      return ALWAYS_APPROVAL_TOOLS.has(canonicalTool(item.name));
    },
    [isOpenMode],
  );

  const otherGroupLabel = t("agentProfiles.tools.otherGroup", "أدوات أخرى");
  const labelOfGroup = useCallback((key: string) => groupLabel(key) ?? otherGroupLabel, [otherGroupLabel]);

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
          tItem.group?.toLowerCase().includes(q) ||
          labelOfGroup(groupKeyOf(tItem)).toLowerCase().includes(q),
      );
    }
    return list;
  }, [enrichedTools, typeFilter, searchQuery, needsApproval, labelOfGroup]);

  /* ── One number per filter replaces the old stat cards ── */
  const counts = useMemo(
    () => ({
      all: enrichedTools.length,
      read: enrichedTools.filter((tItem) => tItem.sideEffects === "read").length,
      write: enrichedTools.filter((tItem) => tItem.sideEffects === "write").length,
      approval: enrichedTools.filter((tItem) => needsApproval(tItem)).length,
    }),
    [enrichedTools, needsApproval],
  );

  /* ── Grouped list: full domains get a section, lone tools stay in one flat run ── */
  const groupedTools = useMemo(() => {
    const buckets = new Map<string, AgentToolItem[]>();
    for (const tItem of filteredTools) {
      const key = groupKeyOf(tItem);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(tItem);
      else buckets.set(key, [tItem]);
    }
    const sections: Array<[string, AgentToolItem[]]> = [];
    const singles: AgentToolItem[] = [];
    for (const [key, items] of [...buckets.entries()].sort(([a], [b]) => groupRank(a) - groupRank(b))) {
      if (items.length >= MIN_GROUP_SIZE) sections.push([key, items]);
      else singles.push(...items);
    }
    return { sections, singles };
  }, [filteredTools]);

  /* A search or a filter always shows every match, whatever was folded away. */
  const forceOpen = Boolean(searchQuery.trim()) || typeFilter !== "all";
  const toggleGroup = (key: string) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const filterTab = (value: TypeFilter, label: string, count: number, activeClass: string) => (
    <button
      type="button"
      aria-pressed={typeFilter === value}
      onClick={() => setTypeFilter(value)}
      className={cn(
        "flex flex-1 items-center justify-center gap-1.5",
        SEGMENT,
        typeFilter === value
          ? cn("bg-card font-semibold shadow-sm", activeClass)
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <span className="font-mono text-[11px] font-normal tabular-nums opacity-80">{count}</span>
    </button>
  );

  /** `group` is only passed on the flat run, where no section header names the domain. */
  const toolRow = (tItem: AgentToolItem, group?: string) => {
    const state: ToolState = tItem.sideEffects !== "write" ? "read" : needsApproval(tItem) ? "approval" : "auto";
    const StateIcon = STATE_META[state].icon;

    return (
      <li key={tItem.name} className="px-3 py-2.5 transition-colors hover:bg-muted/40 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[13px] font-semibold text-foreground" title={tItem.name}>
            {tItem.label}
          </span>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
              STATE_META[state].className,
            )}
          >
            <StateIcon className="size-3" />
            {t(STATE_META[state].labelKey, STATE_META[state].fallback)}
          </span>
        </div>
        {(tItem.description || group) && (
          <div className="mt-0.5 flex items-baseline gap-3">
            {/* `dir="auto"`: an English line keeps its own head and clips at its end, yet still hugs the column edge. */}
            {tItem.description && (
              <p
                dir="auto"
                className="min-w-0 truncate text-xs leading-relaxed text-muted-foreground rtl:text-right ltr:text-left"
                title={tItem.description}
              >
                {tItem.description}
              </p>
            )}
            {group && <span className="ms-auto shrink-0 text-[11px] text-muted-foreground">{group}</span>}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 sm:gap-4">
      {/* ── Header + toolbar in one strip ── */}
      <div className="rounded-xl border border-border/70 bg-card shadow-xs">
        {/* Execution policy: who approves write tools */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5 p-3 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:me-auto">
            <Wrench className="size-4 shrink-0 stroke-[1.5] text-primary" />
            <h3 className="text-sm font-semibold text-foreground">{t("agentProfiles.tools.title", "الأدوات")}</h3>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{allowedTools.length}</span>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/admin/ai-hub?tab=tools")}
            className="ms-auto h-9 gap-1.5 text-xs sm:order-last sm:ms-0 sm:h-8"
          >
            <SlidersHorizontal className="size-3 text-primary" />
            <span>{t("agentProfiles.tools.manageTools", "إدارة صلاحيات الأدوات")}</span>
            <ExternalLink className="size-3 opacity-60 ms-0.5" />
          </Button>

          <div className="flex basis-full items-center gap-2 sm:basis-auto">
            {isOpenMode ? (
              <Unlock className="size-3.5 shrink-0 text-warning" />
            ) : (
              <ShieldCheck className="size-3.5 shrink-0 text-primary" />
            )}
            <span className="shrink-0 text-xs font-semibold text-foreground">
              {t("agentProfiles.tools.execution", "التنفيذ")}
            </span>
            <div className={SEGMENT_TRACK}>
              <button
                type="button"
                aria-pressed={!isOpenMode}
                disabled={approvalSaving}
                onClick={() => onSetApprovalMode?.("required")}
                className={cn(
                  SEGMENT,
                  !isOpenMode
                    ? "bg-card font-semibold text-primary shadow-sm"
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
                title={t(
                  "agentProfiles.tools.modeOpenHint",
                  "أدوات الكتابة تتنفذ فورًا، ما عدا الدفع والاسترجاع والإلغاء وتعديل الوكيل",
                )}
                className={cn(
                  SEGMENT,
                  isOpenMode
                    ? "bg-warning/15 font-semibold text-warning shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("agentProfiles.tools.modeOpen", "مفتوح")}
              </button>
            </div>
          </div>
        </div>

        {/* Search + filters */}
        <div className="flex flex-col gap-2 border-t border-border/50 p-3 sm:flex-row sm:items-center sm:px-4 sm:py-2.5">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/50 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("agentProfiles.tools.searchPlaceholder", "بحث في اسم الأداة أو الوصف...")}
              aria-label={t("agentProfiles.tools.search", "بحث")}
              className="h-9 pe-8 text-base sm:h-8 sm:text-xs"
            />
          </div>

          <div className={SEGMENT_TRACK}>
            {filterTab("all", t("common.all", "الكل"), counts.all, "text-foreground")}
            {filterTab("read", t("agentProfiles.tools.filterRead", "قراءة"), counts.read, "text-foreground")}
            {filterTab("write", t("agentProfiles.tools.filterWrite", "تنفيذ"), counts.write, "text-warning")}
            {filterTab("approval", t("agentProfiles.tools.filterApproval", "بموافقة"), counts.approval, "text-warning")}
          </div>
        </div>
      </div>

      {/* ── Tools list / Empty state ── */}
      {filteredTools.length > 0 ? (
        <div className="divide-y divide-border/50 overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
          {groupedTools.sections.map(([key, items]) => {
            const open = forceOpen || !collapsedGroups.has(key);
            const showHeader = groupedTools.sections.length > 1 || key !== UNGROUPED;

            return (
              <section key={key}>
                {showHeader && (
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleGroup(key)}
                    className="flex w-full cursor-pointer items-center gap-2 bg-muted/50 px-3 py-2 text-start transition-colors hover:bg-muted/80 active:scale-[0.995] sm:px-4"
                  >
                    <ChevronDown
                      className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{labelOfGroup(key)}</span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{items.length}</span>
                  </button>
                )}
                {open && <ul className="divide-y divide-border/40 border-t border-border/50 first:border-t-0">{items.map((tItem) => toolRow(tItem))}</ul>}
              </section>
            );
          })}
          {groupedTools.singles.length > 0 && (
            <ul className="divide-y divide-border/40">
              {groupedTools.singles.map((tItem) => toolRow(tItem, labelOfGroup(groupKeyOf(tItem))))}
            </ul>
          )}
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
                `لم يتم منح أي صلاحيات أدوات لـ ${agentName} حتى الآن. يمكنك تزويده بصلاحيات من لوحة الأدوات.`,
              )}
            </p>
          </div>
          <Button size="sm" onClick={() => navigate("/admin/ai-hub?tab=tools")} className="h-8 text-xs gap-1.5">
            <Wrench className="size-3" />
            {t("agentProfiles.tools.assignTools", "تخصيص أدوات للوكيل")}
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-border/70 bg-card p-6 text-center text-xs text-muted-foreground shadow-xs">
          {t("agentProfiles.tools.noMatch", "لا توجد أدوات مطابقة لبحثك.")}
        </div>
      )}
    </div>
  );
}
