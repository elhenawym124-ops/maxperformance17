import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bot, Check, ChevronDown, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AGENT_CATEGORY_ICONS, getAgentCategoryLabel, getAgentRoleLabel } from "@/lib/agentCategories";
import type { AgentItem } from "./types";
import { groupByCategory, initialsOf } from "./AgentTeamList";

interface AgentSwitcherProps {
  agents: AgentItem[];
  selectedId: string | null;
  /** Mirrors the identity form while it is being edited. */
  name: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  /** "inline" is the compact composer-footer trigger; the menu is identical. */
  variant?: "header" | "inline";
}

/** Shaped like a model picker: the open agent sits in the header, the team is one dropdown away. */
export const AgentSwitcher: React.FC<AgentSwitcherProps> = ({
  agents,
  selectedId,
  name,
  onSelect,
  onCreate,
  variant = "header",
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inline = variant === "inline";

  const q = query.trim().toLowerCase();
  const grouped = useMemo(() => {
    const list = q
      ? agents.filter(
          (agent) => agent.name.toLowerCase().includes(q) || (agent.role || "").toLowerCase().includes(q),
        )
      : agents;
    return groupByCategory(list);
  }, [agents, q]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (id: string) => {
    close();
    if (id !== selectedId) onSelect(id);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        setOpen(next);
      }}
    >
      <PopoverTrigger
        type="button"
        title={t("agentProfiles.switcher.open", "تبديل الوكيل")}
        className={cn(
          "flex min-w-0 cursor-pointer items-center rounded-lg transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          inline
            ? "max-w-[220px] gap-1.5 rounded-md px-1.5 py-0.5 text-xs"
            : "max-w-[260px] gap-2 px-1.5 py-1 text-start",
          open ? "bg-muted" : "hover:bg-muted/60",
          inline && !open && "text-muted-foreground hover:text-foreground",
        )}
      >
        {inline ? (
          <Bot className="size-3.5 shrink-0 stroke-[1.5]" />
        ) : (
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-[11px] font-bold text-primary">
            {initialsOf(name)}
          </span>
        )}
        <span
          className={cn("min-w-0 truncate", inline ? "text-xs font-medium" : "text-sm font-semibold text-foreground")}
          dir="auto"
        >
          {name}
        </span>
        <ChevronDown
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={6} dir="rtl" className="w-80 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("agentProfiles.switcher.search", "ابحث عن وكيل...")}
            aria-label={t("agentProfiles.switcher.search", "ابحث عن وكيل...")}
            className="h-8 ps-8 text-xs"
          />
        </div>

        <div className="mt-1.5 max-h-80 overflow-y-auto">
          {grouped.length === 0 ? (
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
                  {categoryAgents.map((agent) => {
                    const selected = agent.id === selectedId;
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        aria-current={selected ? "true" : undefined}
                        onClick={() => pick(agent.id)}
                        className={cn(
                          "flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-start transition-colors active:scale-[0.98]",
                          selected ? "bg-muted" : "hover:bg-muted/60",
                        )}
                      >
                        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-[11px] font-bold text-primary">
                          {initialsOf(agent.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn("block truncate text-[13px] text-foreground", selected && "font-semibold")}
                            dir="auto"
                          >
                            {agent.name}
                          </span>
                          <span className="block truncate text-[10.5px] text-muted-foreground">
                            {getAgentRoleLabel(agent.role)}
                          </span>
                        </span>
                        <Check
                          className={cn("size-3.5 shrink-0 text-primary", !selected && "invisible")}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-1.5 border-t border-border/50 pt-1.5">
          <button
            type="button"
            onClick={() => {
              close();
              onCreate();
            }}
            className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-primary transition-colors hover:bg-muted active:scale-[0.98]"
          >
            <Plus className="size-3.5" />
            {t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
