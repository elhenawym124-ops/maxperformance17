import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bot, ChevronDown, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  AGENT_CATEGORIES,
  AGENT_CATEGORY_ICONS,
  getAgentCategoryLabel,
  getAgentRoleLabel,
} from "@/lib/agentCategories";
import type { AgentItem } from "./types";

const TEAM_OPEN_KEY = "agentProfiles.teamOpen";

export const initialsOf = (name: string) => (name || "").trim().charAt(0).toUpperCase() || "أ";

export function groupByCategory(agents: AgentItem[]): [string, AgentItem[]][] {
  const groups = new Map<string, AgentItem[]>();
  for (const agent of agents) {
    const category = agent.category || "executive";
    groups.set(category, [...(groups.get(category) ?? []), agent]);
  }
  const order: string[] = AGENT_CATEGORIES.map((c) => c.id);
  return [...groups.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
}

export interface AgentTeamListProps {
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
}

const AgentRow: React.FC<{ agent: AgentItem; selected: boolean; onClick: () => void; expanded?: boolean }> = ({
  agent,
  selected,
  onClick,
  expanded,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={expanded}
    className={cn(
      "flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      selected ? "bg-muted text-foreground" : "text-foreground/75 hover:bg-muted/60 hover:text-foreground",
    )}
  >
    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-[11px] font-bold text-primary">
      {initialsOf(agent.name)}
    </span>
    <span className="min-w-0 flex-1">
      <span className={cn("block truncate text-[13px]", selected && "font-semibold")} dir="auto">
        {agent.name}
      </span>
      <span className="block truncate text-[10.5px] text-muted-foreground">
        {getAgentRoleLabel(agent.role)}
        {agent.status?.toUpperCase() !== "ACTIVE" && <span className="ms-1 font-semibold">· متوقف</span>}
      </span>
    </span>
  </button>
);

/** The agent team: folded to the open agent by default, unfolds to search + every agent by category. */
export const AgentTeamList: React.FC<AgentTeamListProps> = ({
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
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(TEAM_OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const grouped = useMemo(() => groupByCategory(filteredAgents), [filteredAgents]);
  const current = agents.find((agent) => agent.id === selectedId);
  // Nothing to fold down to: keep the list reachable.
  const expanded = open || !current;

  const addLabel = t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي");
  const searchPlaceholder = t("agentProfiles.sidebar.search", "بحث...");

  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(TEAM_OPEN_KEY, open ? "0" : "1");
    } catch {
      // storage unavailable — keep in-memory state only
    }
  };

  const listTab = (key: "active" | "archived", label: string) => (
    <button
      type="button"
      aria-pressed={agentsListTab === key}
      onClick={() => {
        if (agentsListTab === key) return;
        onTabChange(key);
        onSearchChange("");
      }}
      className={cn(
        "flex-1 cursor-pointer rounded-md py-1 text-center text-[11px] transition-colors",
        agentsListTab === key
          ? "bg-muted font-semibold text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );

  return (
    <section>
      <div className="flex h-8 items-center gap-1 ps-2.5">
        <button
          type="button"
          onClick={toggle}
          disabled={!current}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-start text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default"
        >
          <span className="truncate">{t("agentProfiles.sidebar.title", "فريق الايجنت")}</span>
          {!agentsLoading && <span className="font-mono text-[11px] tabular-nums">{agents.length}</span>}
          {current && (
            <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-180")} />
          )}
        </button>
        <button
          type="button"
          onClick={onOpenCreate}
          aria-label={addLabel}
          title={addLabel}
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
        >
          <Plus className="size-4" />
        </button>
      </div>

      {!expanded && current ? (
        <AgentRow agent={current} selected={false} onClick={toggle} expanded={false} />
      ) : (
        <div className="space-y-1">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 ps-8 text-xs"
            />
          </div>
          <div className="flex gap-1">
            {listTab("active", t("agentProfiles.sidebar.activeTab", "النشطين"))}
            {listTab("archived", t("agentProfiles.sidebar.archivedTab", "المؤرشفين"))}
          </div>

          {agentsLoading ? (
            [1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center gap-2.5 px-2.5 py-2">
                <div className="size-7 rounded-md bg-muted" />
                <div className="h-3 flex-1 rounded bg-muted" />
              </div>
            ))
          ) : filteredAgents.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-xs text-muted-foreground">
              {t("agentProfiles.sidebar.noResults", "لا توجد نتائج")}
            </p>
          ) : (
            grouped.map(([category, categoryAgents]) => {
              const CategoryIcon =
                AGENT_CATEGORY_ICONS[category as keyof typeof AGENT_CATEGORY_ICONS] || Bot;
              return (
                <div key={category}>
                  <div className="flex items-center gap-1.5 px-2.5 pb-1 pt-2 text-[10.5px] text-muted-foreground">
                    <CategoryIcon className="size-3 stroke-[1.5]" />
                    <span className="font-medium">{getAgentCategoryLabel(category)}</span>
                    <span className="font-mono tabular-nums">{categoryAgents.length}</span>
                  </div>
                  {categoryAgents.map((agent) => (
                    <AgentRow
                      key={agent.id}
                      agent={agent}
                      selected={agent.id === selectedId}
                      onClick={() => onSelectAgent(agent.id)}
                    />
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
