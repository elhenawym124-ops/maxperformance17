import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  Shield,
  Zap,
  Wrench,
  BookOpen,
  Play,
  ChevronDown,
  Check,
  MessageSquare,
  MessagesSquare,
  History,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { AgentProfilesTab } from "./types";
import { type AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";

interface AgentProfilesTabsBarProps {
  activeTab: AgentProfilesTab;
  onSelectTab: (tab: AgentProfilesTab) => void;
  profile: AgentProfileResponse | null;
}

export const AgentProfilesTabsBar: React.FC<AgentProfilesTabsBarProps> = ({
  activeTab,
  onSelectTab,
  profile,
}) => {
  const { t } = useTranslation();
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const tabs: {
    key: AgentProfilesTab;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }[] = [
    {
      key: "overview",
      label: t("agentProfiles.tabs.overview", "نظرة عامة"),
      icon: <LayoutDashboard className="size-4" />,
    },
    {
      key: "chat",
      label: t("agentProfiles.tabs.chat", "محادثة الوكيل"),
      icon: <MessageSquare className="size-4 text-primary" />,
    },
    {
      key: "settings",
      label: t("agentProfiles.tabs.identity", "الهوية والعقل"),
      icon: <Shield className="size-4" />,
    },
    {
      key: "tools",
      label: t("agentProfiles.tabs.tools", "الأدوات"),
      count: profile?.allowedTools?.length ?? 0,
      icon: <Wrench className="size-4 text-primary" />,
    },
    {
      key: "channels",
      label: t("agentProfiles.tabs.channels", "القنوات"),
      count: profile?.agent?.channels?.length ?? 0,
      icon: <MessagesSquare className="size-4" />,
    },
    {
      key: "skills",
      label: t("agentProfiles.tabs.skills", "المهارات"),
      count: profile?.skills?.length ?? 0,
      icon: <Zap className="size-4 text-primary" />,
    },
    {
      key: "guardrails",
      label: t("agentProfiles.tabs.guardrails", "المعرفة والقواعد"),
      icon: <BookOpen className="size-4" />,
    },
    {
      key: "automation",
      label: t("agentProfiles.tabs.automation", "التشغيل التلقائي"),
      icon: <Play className="size-4 text-success" />,
    },
    {
      key: "history",
      label: t("agentProfiles.tabs.history", "سجل التغييرات"),
      icon: <History className="size-4" />,
    },
  ];

  const current = tabs.find((tab) => tab.key === activeTab) ?? tabs[0];

  // Keep the active tab visible when the strip is narrow enough to scroll.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [activeTab]);

  return (
    <>
      {/* ── < xl: one compact selector — every destination reachable, nothing clipped ── */}
      <div className="xl:hidden shrink-0 border-b border-border/70 bg-card px-2 sm:px-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-11 w-full items-center justify-between gap-2 text-start transition-transform active:scale-[0.99]"
              aria-label={t("agentProfiles.tabs.select", "اختر قسم الوكيل")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-primary">{current.icon}</span>
                <span className="truncate text-sm font-semibold text-foreground">
                  {current.label}
                </span>
                {typeof current.count === "number" && (
                  <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums text-primary">
                    {current.count}
                  </span>
                )}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60" dir="rtl">
            {tabs.map(({ key, label, count, icon }) => (
              <DropdownMenuItem
                key={key}
                onClick={() => onSelectTab(key)}
                className={cn(
                  "gap-2 py-2.5 text-xs",
                  activeTab === key && "bg-primary/10 font-semibold text-primary",
                )}
              >
                <span className="shrink-0">{icon}</span>
                <span className="flex-1">{label}</span>
                {typeof count === "number" && (
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                    {count}
                  </span>
                )}
                {activeTab === key && <Check className="size-3.5 shrink-0" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── >= xl: full tab strip. Labels only until 2xl so eight tabs still fit a laptop ── */}
      <div className="relative hidden shrink-0 border-b border-border/70 bg-card xl:block">
        <div className="no-scrollbar flex items-center gap-0.5 overflow-x-auto px-3 2xl:px-5">
          {tabs.map(({ key, label, count, icon }) => (
            <button
              key={key}
              ref={activeTab === key ? activeRef : undefined}
              onClick={() => onSelectTab(key)}
              className={cn(
                "flex min-h-[40px] items-center gap-1 whitespace-nowrap border-b-2 px-2 py-2 text-[11.5px] font-medium transition-colors active:scale-[0.98] 2xl:gap-2 2xl:px-4 2xl:text-[13px]",
                activeTab === key
                  ? "border-primary font-semibold text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="hidden min-[1700px]:inline-flex">{icon}</span>
              <span>{label}</span>
              {typeof count === "number" && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10.5px] font-mono font-medium tabular-nums",
                    activeTab === key
                      ? "bg-primary/15 font-bold text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
        {/* Fade only where the strip can actually scroll past the edge. */}
        <div className="pointer-events-none absolute inset-y-0 end-0 w-8 bg-gradient-to-r from-card to-transparent" />
      </div>
    </>
  );
};
