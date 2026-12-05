import React from "react";
import { useTranslation } from "react-i18next";
import { Bot, Plus, Search, PanelRightClose, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AgentItem, AgentProfilesTab } from "./types";
import {
  AGENT_CATEGORIES,
  AGENT_CATEGORY_ICONS,
  getAgentCategoryLabel,
  getAgentRoleLabel,
} from "@/lib/agentCategories";

const initialsOf = (name: string) => (name || "").trim().charAt(0).toUpperCase() || "أ";

interface AgentProfilesSidebarProps {
  isDrawer?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  agents: AgentItem[];
  filteredAgents: AgentItem[];
  agentsLoading: boolean;
  selectedId: string | null;
  onSelectAgent: (id: string) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  agentsListTab: "active" | "archived";
  onTabChange: (tab: "active" | "archived") => void;
  onOpenCreate: () => void;
  setTab: (tab: AgentProfilesTab) => void;
  onCloseDrawer?: () => void;
}

export const AgentProfilesSidebar: React.FC<AgentProfilesSidebarProps> = ({
  isDrawer = false,
  collapsed = false,
  onToggleCollapsed,
  agents,
  filteredAgents,
  agentsLoading,
  selectedId,
  onSelectAgent,
  searchQuery,
  onSearchChange,
  agentsListTab,
  onTabChange,
  onOpenCreate,
  setTab,
  onCloseDrawer,
}) => {
  const { t } = useTranslation();
  const isCollapsed = collapsed && !isDrawer;

  /* ── Group agents by category (manifest order) ── */
  const grouped = React.useMemo(() => {
    const groups = new Map<string, AgentItem[]>();
    for (const agent of filteredAgents) {
      const cat = agent.category || "executive";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(agent);
    }
    const order: string[] = AGENT_CATEGORIES.map((c) => c.id);
    return [...groups.entries()].sort(
      (a, b) => order.indexOf(a[0]) - order.indexOf(b[0]),
    );
  }, [filteredAgents]);

  const iconBtn =
    "flex items-center justify-center size-7 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-primary active:scale-95";

  if (isCollapsed) {
    return (
      <aside className="h-full w-14 shrink-0 flex flex-col overflow-hidden bg-card border-e border-border/70">
        <div className="py-3 border-b border-border/50 flex flex-col items-center gap-1">
          {onToggleCollapsed && (
            <button onClick={onToggleCollapsed} className={iconBtn} title={t("agentProfiles.sidebar.expand", "توسيع القائمة")}>
              <PanelRightOpen className="size-4" />
            </button>
          )}
          <button onClick={onOpenCreate} className={iconBtn} title={t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}>
            <Plus className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto py-2 flex flex-col items-center gap-1">
          {grouped.map(([category, catAgents]) => {
            const CategoryIcon =
              AGENT_CATEGORY_ICONS[category as keyof typeof AGENT_CATEGORY_ICONS] || Bot;
            return (
              <React.Fragment key={category}>
                <CategoryIcon
                  className="size-3 text-muted-foreground/60 stroke-[1.5] mt-1.5"
                  aria-label={getAgentCategoryLabel(category)}
                />
                {catAgents.map((agent) => {
                  const isCurrentSelected = selectedId === agent.id;
                  return (
                    <button
                      key={agent.id}
                      onClick={() => onSelectAgent(agent.id)}
                      title={`${agent.name} · ${getAgentRoleLabel(agent.role)}`}
                      className={cn(
                        "flex size-9 items-center justify-center rounded-lg border text-xs font-bold transition-colors active:scale-95",
                        isCurrentSelected
                          ? "bg-primary/10 border-primary/30 text-primary"
                          : "border-transparent text-foreground/70 hover:bg-muted/50",
                      )}
                    >
                      {initialsOf(agent.name)}
                    </button>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={cn(
        "h-full flex flex-col overflow-hidden bg-card",
        isDrawer
          ? "w-full"
          : "w-64 shrink-0 border-e border-border/70",
      )}
    >
      <div className="px-4 py-3 border-b border-border/50 flex items-center justify-between gap-1">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="size-4 text-primary shrink-0" />
          <h2 className="text-sm font-bold text-foreground/90 truncate">
            {t("agentProfiles.sidebar.title", "فريق الايجنت")}
          </h2>
          {!agentsLoading && (
            <Badge variant="secondary" className="text-xs font-mono tabular-nums shrink-0">
              {agents.length}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {!isDrawer && onToggleCollapsed && (
            <button
              onClick={onToggleCollapsed}
              className={iconBtn}
              title={t("agentProfiles.sidebar.collapse", "طي القائمة")}
            >
              <PanelRightClose className="size-4" />
            </button>
          )}
          <button
            onClick={onOpenCreate}
            className={iconBtn}
            title={t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}
          >
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      <div className="px-3 py-2">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/60 pointer-events-none" />
          <Input
            placeholder={t("agentProfiles.sidebar.search", "بحث...")}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-8 ps-8 text-xs"
          />
        </div>
      </div>

      <div className="px-3 pb-2 flex gap-1 border-b border-border/20">
        <button
          onClick={() => {
            if (agentsListTab !== "active") {
              onTabChange("active");
              onSearchChange("");
            }
          }}
          className={cn(
            "flex-1 py-1 text-center text-[11px] font-semibold rounded-md transition-all",
            agentsListTab === "active"
              ? "bg-primary/10 text-primary font-bold"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          {t("agentProfiles.sidebar.activeTab", "النشطين")}
        </button>
        <button
          onClick={() => {
            if (agentsListTab !== "archived") {
              onTabChange("archived");
              onSearchChange("");
            }
          }}
          className={cn(
            "flex-1 py-1 text-center text-[11px] font-semibold rounded-md transition-all",
            agentsListTab === "archived"
              ? "bg-primary/10 text-primary font-bold"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
          )}
        >
          {t("agentProfiles.sidebar.archivedTab", "المؤرشفين")}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {agentsLoading ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex items-center gap-2.5 px-3 py-2.5 animate-pulse"
              >
                <div className="size-8 rounded-lg bg-muted" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3 w-3/4 rounded bg-muted" />
                  <div className="h-2 w-1/2 rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredAgents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-muted-foreground/60">
            <Search className="size-6 text-muted-foreground/30" />
            <span>
              {t("agentProfiles.sidebar.noResults", "لا توجد نتائج")}
            </span>
          </div>
        ) : (
          grouped.map(([category, catAgents]) => {
            const CategoryIcon =
              AGENT_CATEGORY_ICONS[category as keyof typeof AGENT_CATEGORY_ICONS] ||
              Bot;
            return (
              <div key={category} className="space-y-1">
                <div className="flex items-center gap-1.5 px-2 pt-2.5 pb-1">
                  <CategoryIcon className="size-3 text-muted-foreground/70 stroke-[1.5]" />
                  <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground/80">
                    {getAgentCategoryLabel(category)}
                  </span>
                  <span className="text-[10px] text-muted-foreground/50 font-mono tabular-nums">
                    {catAgents.length}
                  </span>
                </div>
                {catAgents.map((agent) => {
                  const isAgentActive = agent.status?.toUpperCase() === "ACTIVE";
                  const isCurrentSelected = selectedId === agent.id;
                  return (
                    <button
                      key={agent.id}
                      onClick={() => {
                        onSelectAgent(agent.id);
                        setTab("overview");
                        if (onCloseDrawer) onCloseDrawer();
                      }}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-lg text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isCurrentSelected
                          ? "bg-primary/10 border border-primary/20 text-primary font-semibold"
                          : "hover:bg-muted/50 border border-transparent text-foreground/80",
                      )}
                    >
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-primary/10 text-primary text-xs font-bold">
                        {initialsOf(agent.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs truncate font-medium">{agent.name}</p>
                          <span
                            className={cn(
                              "inline-block size-2 rounded-full shrink-0",
                              isAgentActive
                                ? "bg-success"
                                : "bg-muted-foreground/30",
                            )}
                            title={isAgentActive ? "نشط" : "متوقف"}
                          />
                        </div>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {getAgentRoleLabel(agent.role)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
