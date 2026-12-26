import {
  BookOpen,
  History,
  LayoutDashboard,
  MessageSquare,
  MessagesSquare,
  Play,
  Settings2,
  Shield,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfilesTab } from "./types";

export interface AgentSection {
  key: AgentProfilesTab;
  labelKey: string;
  fallback: string;
  icon: LucideIcon;
  count?: (profile: AgentProfileResponse) => number;
}

/** Platform-wide settings: links into the AI hub and every agent's pending template updates. */
export const GENERAL_SECTION: AgentSection = {
  key: "general",
  labelKey: "agentProfiles.tabs.general",
  fallback: "عام",
  icon: Settings2,
};

/** The open agent's sections, in the order the settings sheet lists them. */
export const AGENT_SECTIONS: AgentSection[] = [
  { key: "overview", labelKey: "agentProfiles.tabs.overview", fallback: "نظرة عامة", icon: LayoutDashboard },
  { key: "settings", labelKey: "agentProfiles.tabs.identity", fallback: "الهوية والعقل", icon: Shield },
  { key: "channels", labelKey: "agentProfiles.tabs.channels", fallback: "القنوات", icon: MessagesSquare },
  {
    key: "tools",
    labelKey: "agentProfiles.tabs.tools",
    fallback: "الأدوات",
    icon: Wrench,
    count: (profile) => (profile.runtimeTools?.length ? profile.runtimeTools : profile.allowedTools)?.length ?? 0,
  },
  {
    key: "skills",
    labelKey: "agentProfiles.tabs.skills",
    fallback: "المهارات",
    icon: Zap,
    count: (profile) => profile.skills?.length ?? 0,
  },
  { key: "guardrails", labelKey: "agentProfiles.tabs.guardrails", fallback: "قواعد الرد", icon: BookOpen },
  { key: "automation", labelKey: "agentProfiles.tabs.automation", fallback: "التشغيل التلقائي", icon: Play },
  { key: "history", labelKey: "agentProfiles.tabs.history", fallback: "سجل التغييرات", icon: History },
];

/** Reached through "new chat" and the conversation list, so the settings never list it. */
const CHAT_SECTION: AgentSection = {
  key: "chat",
  labelKey: "agentProfiles.tabs.chat",
  fallback: "محادثة الوكيل",
  icon: MessageSquare,
};

export const findAgentSection = (key: AgentProfilesTab): AgentSection =>
  [GENERAL_SECTION, ...AGENT_SECTIONS].find((section) => section.key === key) ?? CHAT_SECTION;
