import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, FileCode, Wrench, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getAgentToolLabel } from "@/lib/agentLabels";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfilesTab } from "./types";

interface AgentCapabilityStripProps {
  profile: AgentProfileResponse;
  onOpen: (section: AgentProfilesTab) => void;
}

const CHIP =
  "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border/70 bg-card px-2 py-1 text-[11.5px] font-medium text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground active:scale-[0.98]";

/** What the open agent is wired to: its tools and skills, one click from their settings. */
export const AgentCapabilityStrip: React.FC<AgentCapabilityStripProps> = ({ profile, onOpen }) => {
  const { t } = useTranslation();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const tools = profile.runtimeTools?.length ? profile.runtimeTools : (profile.allowedTools ?? []);
  const skills = profile.skills ?? [];

  return (
    <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/50 bg-card px-3 py-1.5 scrollbar-none">
      <Popover open={toolsOpen} onOpenChange={setToolsOpen}>
        <PopoverTrigger type="button" className={CHIP}>
          <Wrench className="size-3.5 stroke-[1.5] text-primary" />
          <span>{t("agentProfiles.tabs.tools", "الأدوات")}</span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{tools.length}</span>
          <ChevronDown className="size-3 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6} dir="rtl" className="w-72 p-2">
          {tools.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              {t("agentProfiles.tools.emptyTitle", "لا توجد أدوات مصرحة")}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto">
              {tools.map((tool) => (
                <li key={tool} className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground/85">
                  <FileCode className="size-3.5 shrink-0 stroke-[1.5] text-muted-foreground" />
                  <span className="min-w-0 truncate" title={tool} dir="auto">
                    {getAgentToolLabel(tool)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 border-t border-border/50 pt-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-full justify-start px-2 text-xs font-medium text-primary hover:text-primary"
              onClick={() => {
                setToolsOpen(false);
                onOpen("tools");
              }}
            >
              {t("agentProfiles.capability.allTools", "كل الأدوات والصلاحيات")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      <Popover open={skillsOpen} onOpenChange={setSkillsOpen}>
        <PopoverTrigger type="button" className={CHIP}>
          <Zap className="size-3.5 shrink-0 stroke-[1.5] text-primary" />
          <span>{t("agentProfiles.tabs.skills", "المهارات")}</span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{skills.length}</span>
          <ChevronDown className="size-3 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6} dir="rtl" className="w-72 p-2">
          {skills.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              {t("agentProfiles.skills.emptyTitle", "لا توجد مهارات مخصصة")}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto">
              {skills.map((skill) => (
                <li key={skill.id} className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground/85">
                  <Zap className="size-3.5 shrink-0 stroke-[1.5] text-muted-foreground" />
                  <span
                    className="min-w-0 truncate"
                    title={skill.description || undefined}
                    dir="auto"
                  >
                    {skill.displayName || skill.id}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 border-t border-border/50 pt-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-full justify-start px-2 text-xs font-medium text-primary hover:text-primary"
              onClick={() => {
                setSkillsOpen(false);
                onOpen("skills");
              }}
            >
              {t("agentProfiles.capability.allSkills", "كل المهارات")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};
