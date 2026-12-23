import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AGENT_SECTIONS, GENERAL_SECTION, type AgentSection } from "./agentSections";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfilesTab } from "./types";

interface AgentSettingsPanelProps {
  agentName: string;
  profile: AgentProfileResponse;
  section: AgentProfilesTab;
  onSectionChange: (section: AgentProfilesTab) => void;
  onClose: () => void;
  children: React.ReactNode;
}

/** The side sheet over the chat: platform settings, then every section of the open agent. */
export const AgentSettingsPanel: React.FC<AgentSettingsPanelProps> = ({
  agentName,
  profile,
  section,
  onSectionChange,
  onClose,
  children,
}) => {
  const { t } = useTranslation();
  const title = t("agentProfiles.settings.title", "الإعدادات");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chip = (item: AgentSection) => {
    const active = section === item.key;
    const Icon = item.icon;
    const count = item.count?.(profile);

    return (
      <button
        key={item.key}
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => onSectionChange(item.key)}
        className={cn(
          "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors active:scale-[0.98]",
          active ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}
      >
        <Icon className={cn("size-3.5 shrink-0 stroke-[1.5]", active ? "text-primary" : "text-muted-foreground")} />
        {t(item.labelKey, item.fallback)}
        {typeof count === "number" && (
          <span className="font-mono text-[11px] font-normal tabular-nums text-muted-foreground">{count}</span>
        )}
      </button>
    );
  };

  return (
    <div
      role="dialog"
      aria-label={title}
      className="ap-settings-sheet absolute inset-y-0 end-0 z-30 flex w-full flex-col border-s border-border/70 bg-card shadow-xl"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 px-3 sm:px-4">
        <h2 className="min-w-0 truncate text-sm text-foreground">
          <span className="font-semibold">{title}</span>
          <span aria-hidden="true" className="mx-1.5 text-muted-foreground">·</span>
          <span className="text-muted-foreground" dir="auto">
            {agentName}
          </span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("agentProfiles.settings.close", "إغلاق الإعدادات")}
          title={t("agentProfiles.settings.close", "إغلاق الإعدادات")}
          className="ms-auto grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
        >
          <X className="size-4" />
        </button>
      </div>

      <nav
        aria-label={t("agentProfiles.settings.sections", "أقسام الإعدادات")}
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/70 px-3 py-2 scrollbar-none sm:flex-wrap sm:gap-0.5 sm:overflow-visible"
      >
        {chip(GENERAL_SECTION)}
        <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
        {AGENT_SECTIONS.map(chip)}
      </nav>

      <div
        key={`${profile.agent.id}:${section}`}
        className="ap-panel-body min-h-0 flex-1 overflow-y-auto p-3 sm:p-5"
      >
        {children}
      </div>
    </div>
  );
};
