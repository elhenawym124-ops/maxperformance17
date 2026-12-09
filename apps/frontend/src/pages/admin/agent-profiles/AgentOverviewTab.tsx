import React from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Fingerprint,
  Brain,
  Wrench,
  BookOpen,
  Shield,
  MessagesSquare,
  PhoneForwarded,
  PenLine,
  ChevronLeft,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AgentProfilesTab } from "./types";
import { type AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";
import { getAgentRoleLabel } from "@/lib/agentCategories";
import {
  formatAgentModel,
  formatEscalationTarget,
  getAgentChannelLabel,
} from "@/lib/agentLabels";
import { AgentActivityStrip } from "./AgentActivityStrip";

interface AgentOverviewTabProps {
  profile: AgentProfileResponse;
  onNavigate: (tab: AgentProfilesTab) => void;
  /** Opens the identity tab straight into edit mode (rows that are edited, not just read). */
  onEdit?: () => void;
}

const REASONING_LABELS: Record<string, string> = {
  none: "فوري",
  minimal: "تدقيق خاطف",
  low: "تفكير خفيف",
  medium: "تفكير متزن",
  high: "استدلال عميق",
  xhigh: "استدلال فائق",
  max: "أقصى استدلال",
};

const TONE_LABELS: Record<string, string> = {
  friendly: "ودود",
  formal: "رسمي",
  concise: "مختصر",
  detailed: "مفصل",
};

export default function AgentOverviewTab({ profile, onNavigate, onEdit }: AgentOverviewTabProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const config = (profile.agent.config || {}) as Record<string, string>;
  const channels = profile.agent.channels || [];
  const toolCount = profile.allowedTools?.length ?? 0;
  const skillCount = profile.skills?.length ?? 0;
  const approvalCount =
    profile.skills?.filter((s) => s.requiresHumanApproval).length ?? 0;
  const guardrails = (profile.guardrails || {}) as Record<string, unknown>;

  const boundaries: string[] = [];
  if (guardrails["requireExplicitConfirmation"]) {
    boundaries.push(t("agentProfiles.overview.boundaryConfirm", "موافقة قبل القرارات الحساسة"));
  }
  if (guardrails["requireDraftOrders"]) {
    boundaries.push(t("agentProfiles.overview.boundaryDrafts", "الطلبات مسودات قبل الاعتماد"));
  }
  if (config["soul_boundaries"]) {
    boundaries.push(String(config["soul_boundaries"]));
  }

  const model = formatAgentModel(profile.agent.model || profile.modelPolicy?.default || null);
  const reasoning = REASONING_LABELS[config["reasoning_effort"] || "none"] || null;
  const tone = TONE_LABELS[config["soul_tone"] || "friendly"] || null;

  // Each chip states the current truth: the label must switch with the state,
  // otherwise a ready agent reads as an empty one.
  const readiness: { ok: boolean; text: string }[] = [
    {
      ok: toolCount > 0,
      text:
        toolCount > 0
          ? t("agentProfiles.overview.readyToolsOn", "{{count}} أداة جاهزة", { count: toolCount })
          : t("agentProfiles.overview.readyToolsOff", "بدون أدوات"),
    },
    {
      ok: skillCount > 0,
      text:
        skillCount > 0
          ? t("agentProfiles.overview.readySkillsOn", "{{count}} مهارة جاهزة", { count: skillCount })
          : t("agentProfiles.overview.readySkillsOff", "بدون مهارات"),
    },
    {
      ok: channels.length > 0,
      text:
        channels.length > 0
          ? t("agentProfiles.overview.readyChannelsOn", "{{count}} قناة مربوطة", { count: channels.length })
          : t("agentProfiles.overview.readyChannelsOff", "بدون قنوات"),
    },
  ];

  const rows: {
    key: string;
    icon: React.ReactNode;
    label: string;
    value: React.ReactNode;
    tab: AgentProfilesTab | "channels";
    /** Row opens the tab in edit mode instead of just navigating. */
    edit?: boolean;
    /** Value is a sentence, not a value: let it breathe over two lines. */
    multiline?: boolean;
  }[] = [
    {
      key: "identity",
      icon: <Fingerprint className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.identity", "الهوية"),
      value: [profile.agent.name, tone, getAgentRoleLabel(profile.agent.role)]
        .filter(Boolean)
        .join(" · "),
      tab: "settings",
      edit: true,
    },
    {
      key: "mind",
      icon: <Brain className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.mind", "العقل"),
      value: [model, reasoning].filter(Boolean).join(" · ") || "—",
      tab: "settings",
      edit: true,
    },
    {
      key: "capabilities",
      icon: <Wrench className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.capabilities", "القدرات"),
      value: (
        <span className="tabular-nums">
          {t("agentProfiles.overview.capabilitiesValue", "{{tools}} أداة · {{skills}} مهارة", {
            tools: toolCount,
            skills: skillCount,
          })}
          {approvalCount > 0
            ? ` · ${t("agentProfiles.overview.withApproval", "{{count}} بموافقة", { count: approvalCount })}`
            : ""}
        </span>
      ),
      tab: "tools",
    },
    {
      key: "knowledge",
      icon: <BookOpen className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.knowledge", "المعرفة"),
      value: profile.files["AGENTS.md"]
        ? t("agentProfiles.overview.knowledgeOn", "قواعد التشغيل والتعلّم مفعّلة")
        : t("agentProfiles.overview.knowledgeOff", "بلا قواعد تشغيل"),
      tab: "guardrails",
    },
    {
      key: "boundaries",
      icon: <Shield className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.boundaries", "الحدود"),
      value:
        boundaries.length > 0
          ? boundaries.slice(0, 2).join(" · ")
          : t("agentProfiles.overview.boundariesDefault", "ضوابط القالب"),
      tab: "guardrails",
      multiline: true,
    },
    {
      key: "channels",
      icon: <MessagesSquare className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.channels", "القنوات"),
      value:
        channels.length > 0
          ? channels.map((ch) => getAgentChannelLabel(ch)).join(" · ")
          : t("agentProfiles.overview.noChannels", "لم تُربط قنوات"),
      tab: "channels",
    },
    {
      key: "escalation",
      icon: <PhoneForwarded className="size-4 stroke-[1.5]" />,
      label: t("agentProfiles.overview.escalation", "التصعيد"),
      value: config["soul_escalation"]
        ? formatEscalationTarget(String(config["soul_escalation"]))
        : t("agentProfiles.overview.escalationDefault", "لإشعار فريق المتجر"),
      tab: "settings",
      edit: true,
    },
  ];

  /* One cell for every viewport: label on top, value under it, action inline.
     The grid supplies the columns, so the same 12px type never has to stretch
     across half a metre of white with the action parked at the far edge. */
  const renderCell = (row: (typeof rows)[number]) => (
    <div key={row.key} className="bg-card px-4 py-3">
      <div className="flex items-center gap-1.5">
        <span className="text-primary shrink-0">{row.icon}</span>
        <span className="text-[10.5px] font-semibold text-muted-foreground">
          {row.label}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span
          className="min-w-0 text-xs text-muted-foreground line-clamp-2"
          title={typeof row.value === "string" ? row.value : undefined}
        >
          {row.value}
        </span>
        {row.tab === "channels" ? (
          <button
            type="button"
            onClick={() => navigate("/admin/ai-hub?tab=routing")}
            className="text-xs font-semibold text-primary hover:underline shrink-0"
          >
            {t("agentProfiles.overview.manage", "إدارة")}
          </button>
        ) : row.edit ? (
          <button
            type="button"
            onClick={() => (onEdit ? onEdit() : onNavigate(row.tab as AgentProfilesTab))}
            className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline shrink-0"
          >
            <PenLine className="size-3" />
            {t("agentProfiles.overview.edit", "تعديل")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate(row.tab as AgentProfilesTab)}
            className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline shrink-0"
          >
            {t("agentProfiles.overview.open", "فتح")}
            <ChevronLeft className="size-3" />
          </button>
        )}
      </div>
    </div>
  );

  const readinessChips = (
    <>
      {readiness.map((item) => (
        <span
          key={item.text}
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border",
            item.ok
              ? "border-border/40 bg-muted/40 text-muted-foreground"
              : "border-warning/30 bg-warning/10 text-warning",
          )}
        >
          {item.ok ? (
            <CheckCircle2 className="size-3.5 stroke-[1.5]" />
          ) : (
            <AlertTriangle className="size-3.5 stroke-[1.5]" />
          )}
          {item.text}
        </span>
      ))}
    </>
  );

  return (
    /* A spec grid, not a stretched table: one column on phones, two on laptops,
       three on wide monitors — so every fact uses the width it is given and the
       page reads dense at 390 as well as at 1920. */
    <div>
      <AgentActivityStrip agentId={profile.agent.id} />

      <h3 className="px-3 sm:px-0 text-sm font-bold text-foreground mb-2">
        {t("agentProfiles.overview.anatomyTitle", "بنية الإيجنت")}
      </h3>
      <div className="rounded-xl border border-border/60 bg-card shadow-sm overflow-hidden">
        <div className="grid gap-px bg-border/40 xl:grid-cols-2 2xl:grid-cols-3">
          {rows.map((row) => renderCell(row))}
          {/* Fillers keep the last row's empty cells on the card surface, not on
              the divider colour. 7 facts: 1 spare cell in two columns, 2 in three. */}
          <div className="hidden xl:block bg-card 2xl:hidden" />
          <div className="hidden 2xl:block bg-card" />
          <div className="hidden 2xl:block bg-card" />
        </div>
        <div className="border-t border-border/40 px-4 py-2.5">
          <p className="mb-1.5 text-[10.5px] font-semibold text-muted-foreground">
            {t("agentProfiles.overview.readinessTitle", "الجاهزية")}
          </p>
          <div className="flex flex-wrap gap-1.5">{readinessChips}</div>
        </div>
      </div>
    </div>
  );
}
