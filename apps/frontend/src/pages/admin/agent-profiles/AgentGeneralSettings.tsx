import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  GitFork,
  LayoutGrid,
  PhoneForwarded,
  Plus,
  Store,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgentItem } from "./types";
import { AgentUpdatesList } from "./AgentUpdatesList";

interface AgentGeneralSettingsProps {
  /** Active team: archived agents keep the template they were archived with. */
  agents: AgentItem[];
  onCreateAgent: () => void;
}

const ROW =
  "flex h-10 w-full cursor-pointer items-center gap-2.5 px-3 text-start text-[13px] text-foreground transition-colors hover:bg-muted/50 active:scale-[0.995]";

/** Main settings: everything that is not owned by a single agent. */
export const AgentGeneralSettings: React.FC<AgentGeneralSettingsProps> = ({ agents, onCreateAgent }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const links: Array<{ icon: LucideIcon; label: string; to: string }> = [
    { icon: Wrench, label: t("agentProfiles.settings.tools", "صلاحيات الأدوات"), to: "/admin/ai-hub?tab=tools" },
    { icon: Zap, label: t("agentProfiles.settings.skills", "المهارات"), to: "/admin/ai-hub?tab=skills" },
    { icon: GitFork, label: t("agentProfiles.header.routing", "توزيع القنوات"), to: "/admin/ai-hub?tab=routing" },
    { icon: LayoutGrid, label: t("agentProfiles.settings.coverage", "تغطية القدرات"), to: "/admin/ai-hub?tab=coverage" },
    { icon: PhoneForwarded, label: t("agentProfiles.settings.handover", "التصعيد والمتابعة"), to: "/admin/ai-hub?tab=handover" },
    { icon: Wallet, label: t("agentProfiles.settings.credits", "رصيد الذكاء الاصطناعي"), to: "/admin/ai-credits" },
    { icon: Store, label: t("agentProfiles.page.marketplace", "سوق الوكلاء"), to: "/marketplace/agents" },
  ];

  const heading = (text: string) => (
    <h3 className="mb-2 px-1 text-xs font-semibold text-muted-foreground">{text}</h3>
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <section>
        {heading(t("agentProfiles.settings.updates", "تحديثات الوكلاء"))}
        <AgentUpdatesList agents={agents} />
      </section>

      <section>
        {heading(t("agentProfiles.settings.platform", "المنصة"))}
        <div className="divide-y divide-border/50 overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
          {links.map(({ icon: Icon, label, to }) => (
            <button key={to} type="button" onClick={() => navigate(to)} className={ROW}>
              <Icon className="size-4 shrink-0 stroke-[1.5] text-primary" />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <ChevronLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={onCreateAgent}
            className={cn(ROW, "text-primary hover:text-primary hover:bg-primary/5")}
          >
            <Plus className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
