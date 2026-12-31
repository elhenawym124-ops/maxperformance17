import React, { useEffect, useRef, useState } from "react";
import { Brain, CalendarClock, ChevronDown, Coins, CopyPlus, FileCode2, Loader2, Power, Radio, ShieldAlert, ShieldCheck, SlidersHorizontal, Trash2, Wrench, Zap } from "lucide-react";
import { toast } from "sonner";
import type { AgentGuardrailRule, AgentInstructions, AgentPauseState, AgentRecord, AiCreditsSummary, ChannelReplyMap, CompanyOption, CopyAgentPreview, TrustPolicyItem } from "@shared/contract";
import { AgentFace } from "@/components/agents/AgentFace";
import type { Mood } from "@/components/agents/AgentFace";
import { FULL_PERMISSIONS_TOOL, TrustPolicyDialog } from "@/components/approvals/TrustPolicyDialog";
import { Dialog } from "@/components/shell/Dialog";
import { SkillsHubDialog } from "@/components/skills/SkillsHubDialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { taskLabel, timetableAr } from "@/components/schedules/timetable";
import { scheduleKey, useSchedules } from "@/components/schedules/useSchedules";
import { formatAgentModel, getAgentChannelLabel, getAgentToolLabel } from "@/lib/agentLabels";
import { bridge } from "@/lib/desktopTransport";
import { cn } from "@/lib/cn";
import { AgentPowerDialog } from "./AgentPowerDialog";
import { AgentToolsDialog } from "./AgentToolsDialog";
import { plainLine, relativeAr } from "./relativeTime";

const NO_FILES: AgentInstructions = { SOUL: "", AGENTS: "", TOOLS: "", PERSONA: "" };

export interface AgentPanelProps {
  agent: AgentRecord;
  name: string;
  job: string;
  mood: Mood;
  companies?: CompanyOption[];
  currentCompanyId?: string;
  onAgentSkillsUpdated?: (agentId: string, nextSkills: string[]) => void;
  onAgentUpdated?: (agentId: string, patch: Partial<AgentRecord>) => void;
  /** The agent's own conversations. */
  children: React.ReactNode;
  onOpenSchedules: () => void;
}

const FILE_TABS: Array<{ key: keyof AgentInstructions; file: "SOUL.md" | "AGENTS.md" | "TOOLS.md" | "PERSONA.md"; label: string }> = [
  { key: "SOUL", file: "SOUL.md", label: "الهوية (SOUL)" },
  { key: "PERSONA", file: "PERSONA.md", label: "المتجر (PERSONA)" },
  { key: "AGENTS", file: "AGENTS.md", label: "التنسيق (AGENTS)" },
  { key: "TOOLS", file: "TOOLS.md", label: "الأدوات (TOOLS)" },
];

const EFFORT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "adaptive", label: "ذكي تلقائي (Adaptive)" },
  { value: "none", label: "فوري (بدون تفكير — 0 توكن)" },
  { value: "minimal", label: "تدقيق خاطف (~1K توكن)" },
  { value: "low", label: "تفكير سريع وموجز (~2K توكن)" },
  { value: "medium", label: "تفكير متزن (~4K توكن)" },
  { value: "high", label: "استدلال عميق (~8K توكن)" },
  { value: "xhigh", label: "استدلال فائق (~16K توكن)" },
  { value: "max", label: "أقصى استدلال منطقي (~32K+ توكن)" },
];

function parseBoolOpt(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const low = val.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(low)) return true;
    if (["false", "0", "no", "off"].includes(low)) return false;
  }
  return fallback;
}

function resolveEffortOpt(
  cfg: Record<string, unknown>,
  policy: Record<string, unknown> | null | undefined,
  channel: "customer" | "manager",
): string {
  const splitKey = channel === "customer" ? "customer_reasoning_effort" : "manager_reasoning_effort";
  for (const src of [cfg, policy ?? {}]) {
    const raw = src[splitKey] ?? src.reasoning_effort ?? src.thinking;
    if (typeof raw === "string" && raw.trim()) {
      const low = raw.trim().toLowerCase();
      if (low === "adaptive") return "adaptive";
      if (low === "fast" || low === "off" || low === "disabled") return "none";
      if (low === "balanced") return "low";
      if (low === "deep") return "high";
      if (EFFORT_OPTIONS.some((o) => o.value === low)) return low;
    }
  }
  return channel === "customer" ? "low" : "medium";
}

const Section: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <section aria-label={title} className="border-t border-border/70 px-4 py-3">
    <div className="flex h-7 items-center">
      <h3 className="flex-1 text-[13px] font-medium text-muted-foreground">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);

/** What it can use, folded to a count. Names that have no Arabic label yet are left out of the list. */
const Ability: React.FC<{ icon: React.ReactNode; label: string; names: string[] }> = ({ icon, label, names }) => {
  const [open, setOpen] = useState(false);
  const readable = [...new Set(names.filter((name) => /[\u0600-\u06FF]/.test(name)))];
  if (!names.length) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        disabled={!readable.length}
        className="flex h-8 w-full items-center gap-2.5 rounded-md text-start text-sm text-foreground cursor-pointer disabled:cursor-default [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
      >
        {icon}
        <span className="flex-1">{label}</span>
        <span className="font-mono text-[13px] tabular-nums text-muted-foreground">{names.length}</span>
        {readable.length > 0 && <ChevronDown className={cn("transition-transform", open && "rotate-180")} />}
      </button>
      {open && (
        <ul className="space-y-1 pb-2 ps-[26px] text-[13px] leading-snug text-muted-foreground">
          {readable.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** The open agent beside its conversation: live channel control, guardrails, files, skills hub, copy and schedules. */
export const AgentPanel: React.FC<AgentPanelProps> = ({
  agent,
  name,
  job,
  mood,
  companies = [],
  currentCompanyId,
  onAgentSkillsUpdated,
  onAgentUpdated,
  children,
  onOpenSchedules,
}) => {
  const { schedules, saving, setEnabled } = useSchedules();
  const tasks = (schedules ?? []).filter((item) => item.agentId === agent.id);

  // Live control state (best-effort; degrades cleanly when permissions or endpoints are absent)
  const [pause, setPause] = useState<AgentPauseState | null>(null);
  const [pauseBusy, setPauseBusy] = useState(false);
  const [channels, setChannels] = useState<ChannelReplyMap>({});
  const [channelsBusy, setChannelsBusy] = useState(false);
  const [credits, setCredits] = useState<AiCreditsSummary | null>(null);
  const [guardrails, setGuardrails] = useState<AgentGuardrailRule[]>([]);
  const [guardrailsOpen, setGuardrailsOpen] = useState(false);
  const [fullPermPolicy, setFullPermPolicy] = useState<TrustPolicyItem | null | undefined>(undefined);
  const [fullPermBusy, setFullPermBusy] = useState(false);
  const [fullPermDialogOpen, setFullPermDialogOpen] = useState(false);

  // Modals: Skills Hub, Power/Model, Tools Editor, Instruction files editor, Copy to another company
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesLoading, setFilesLoading] = useState(false);
  /** The draft belongs to this agent. Nothing can be saved before its files are here. */
  const [filesOf, setFilesOf] = useState<string | null>(null);
  const filesRequest = useRef(0);
  const [filesSaving, setFilesSaving] = useState(false);
  const [activeFileTab, setActiveFileTab] = useState<keyof AgentInstructions>("SOUL");
  const [filesDraft, setFilesDraft] = useState<AgentInstructions>(NO_FILES);

  // Runtime AI & performance settings dialog (thinking levels, parallel tools, vision, promise guard)
  const [aiCfgOpen, setAiCfgOpen] = useState(false);
  const [aiCfgLoading, setAiCfgLoading] = useState(false);
  const [aiCfgSaving, setAiCfgSaving] = useState(false);
  const [aiCfgReady, setAiCfgReady] = useState(false);
  const [baseConfig, setBaseConfig] = useState<Record<string, unknown>>({});
  const [customerEffort, setCustomerEffort] = useState("low");
  const [managerEffort, setManagerEffort] = useState("medium");
  const [parallelTools, setParallelTools] = useState(true);
  const [toolLoadingMode, setToolLoadingMode] = useState("auto");
  const [visualMatchVision, setVisualMatchVision] = useState(true);
  const [autoFlagUnbacked, setAutoFlagUnbacked] = useState(true);
  const [tokenBudget, setTokenBudget] = useState("");
  const aiCfgRequest = useRef(0);

  const [copyOpen, setCopyOpen] = useState(false);
  const [targetCompanyId, setTargetCompanyId] = useState("");
  const [copyName, setCopyName] = useState(agent.name);
  const [copyPreview, setCopyPreview] = useState<CopyAgentPreview | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);

  const otherCompanies = companies.filter((c) => c.id !== currentCompanyId);

  useEffect(() => {
    let alive = true;
    const api = bridge();
    if (!api.control || !api.agents) return;
    void Promise.allSettled([
      api.control.getPause?.(),
      api.control.getChannels?.(),
      api.control.getCredits?.(),
      api.agents.listGuardrails?.(agent.id),
      api.control.listAutomatic?.(),
    ]).then(([pRes, chRes, crRes, gRes, autoRes]) => {
      if (!alive) return;
      if (pRes.status === "fulfilled" && pRes.value?.success) {
        setPause({ paused: pRes.value.paused, pauseReason: pRes.value.pauseReason });
      }
      if (chRes.status === "fulfilled" && chRes.value?.success) {
        setChannels(chRes.value.channels);
      }
      if (crRes.status === "fulfilled" && crRes.value?.success) {
        setCredits(crRes.value.credits);
      }
      if (gRes.status === "fulfilled" && gRes.value?.success) {
        setGuardrails(gRes.value.rules);
      }
      if (autoRes.status === "fulfilled" && autoRes.value?.success) {
        const activeWildcard =
          autoRes.value.policies.find((p) => !p.elsewhere && p.enabled && p.tool === FULL_PERMISSIONS_TOOL && p.agentId === agent.id) ??
          autoRes.value.policies.find((p) => !p.elsewhere && p.enabled && p.tool === FULL_PERMISSIONS_TOOL && !p.agentId) ??
          null;
        setFullPermPolicy(activeWildcard);
      }
    });
    return () => {
      alive = false;
    };
  }, [agent.id]);

  const toggleFullPermissions = async (nextEnabled: boolean) => {
    if (nextEnabled) {
      setFullPermDialogOpen(true);
      return;
    }
    if (!fullPermPolicy) return;
    setFullPermBusy(true);
    try {
      const res = await bridge().control.toggleTrustPolicy(fullPermPolicy.id, false);
      if (!res.success) {
        toast.error(res.error || "تعذر إيقاف كامل الصلاحيات");
        return;
      }
      setFullPermPolicy(null);
      toast.success("تم إيقاف كامل الصلاحيات — سيعود الوكيل لطلب موافقتك");
    } finally {
      setFullPermBusy(false);
    }
  };

  const togglePause = async (nextPaused: boolean) => {
    setPauseBusy(true);
    try {
      const res = await bridge().control.setPause(nextPaused, nextPaused ? "إيقاف طارئ من Agent Studio" : undefined);
      if (!res.success) {
        toast.error(res.error || "تعذر تغيير حالة الإيقاف");
        return;
      }
      setPause({ paused: res.paused, pauseReason: res.pauseReason });
      toast.success(res.paused ? "تم إيقاف الرد الآلي مؤقتًا على كل القنوات" : "تم استئناف عمل الوكلاء على القنوات");
    } finally {
      setPauseBusy(false);
    }
  };

  const toggleChannel = async (channelKey: string, enabled: boolean) => {
    const next = { ...channels, [channelKey]: enabled };
    setChannelsBusy(true);
    try {
      const res = await bridge().control.setChannels(next);
      if (!res.success) {
        toast.error(res.error || "تعذر تحديث القناة");
        return;
      }
      setChannels(res.channels);
      toast.success(`${enabled ? "تم تشغيل" : "تم إيقاف"} الرد الآلي على ${getAgentChannelLabel(channelKey)}`);
    } finally {
      setChannelsBusy(false);
    }
  };

  const toggleRule = async (rule: AgentGuardrailRule, enabled: boolean) => {
    const res = await bridge().agents.toggleGuardrail(agent.id, rule.id, enabled);
    if (!res.success) {
      toast.error(res.error || "تعذر تحديث القاعدة");
      return;
    }
    setGuardrails((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled } : r)));
  };

  const deleteRule = async (rule: AgentGuardrailRule) => {
    const res = await bridge().agents.deleteGuardrail(agent.id, rule.id);
    if (!res.success) {
      toast.error(res.error || "تعذر حذف القاعدة");
      return;
    }
    setGuardrails((prev) => prev.filter((r) => r.id !== rule.id));
    toast.success("تم حذف القاعدة");
  };

  const openAiSettings = () => {
    const request = ++aiCfgRequest.current;
    setAiCfgOpen(true);
    setAiCfgLoading(true);
    setAiCfgReady(false);
    const loader = bridge().agents.runtimeConfig;
    if (!loader) {
      setAiCfgLoading(false);
      setBaseConfig({});
      setCustomerEffort("low");
      setManagerEffort("medium");
      setParallelTools(true);
      setToolLoadingMode("auto");
      setVisualMatchVision(true);
      setAutoFlagUnbacked(true);
      setTokenBudget("");
      setAiCfgReady(true);
      return;
    }
    void loader(agent.id)
      .then((res) => {
        if (request !== aiCfgRequest.current) return;
        setAiCfgLoading(false);
        if (!res.success) return;
        const cfg = res.config || {};
        const policy = res.modelPolicy || null;
        setBaseConfig(cfg);
        setCustomerEffort(resolveEffortOpt(cfg, policy, "customer"));
        setManagerEffort(resolveEffortOpt(cfg, policy, "manager"));
        setParallelTools(parseBoolOpt(cfg.parallel_tool_calls ?? policy?.parallel_tool_calls, true));
        setToolLoadingMode(String(cfg.tool_loading_mode || policy?.tool_loading_mode || "auto"));
        setVisualMatchVision(parseBoolOpt(cfg.visual_match_vision ?? policy?.visual_match_vision, true));
        setAutoFlagUnbacked(parseBoolOpt(cfg.auto_flag_unbacked_promise ?? policy?.auto_flag_unbacked_promise, true));
        const budgetRaw = cfg.token_budget ?? policy?.token_budget;
        setTokenBudget(budgetRaw ? String(budgetRaw) : "");
        setAiCfgReady(true);
      })
      .catch(() => {
        if (request !== aiCfgRequest.current) return;
        setAiCfgLoading(false);
      });
  };

  const saveAiSettings = async () => {
    if (!aiCfgReady) return;
    setAiCfgSaving(true);
    try {
      const nextConfig: Record<string, unknown> = {
        ...baseConfig,
        customer_reasoning_effort: customerEffort,
        manager_reasoning_effort: managerEffort,
        parallel_tool_calls: parallelTools,
        tool_loading_mode: toolLoadingMode,
        visual_match_vision: visualMatchVision,
        auto_flag_unbacked_promise: autoFlagUnbacked,
      };
      const parsedBudget = tokenBudget.trim() ? Number(tokenBudget.trim()) : null;
      if (parsedBudget && Number.isFinite(parsedBudget) && parsedBudget >= 4000) {
        nextConfig.token_budget = Math.round(parsedBudget);
      } else {
        delete nextConfig.token_budget;
      }
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        config: nextConfig,
      });
      if (!res.success) {
        toast.error(res.error || "تعذر حفظ إعدادات الذكاء والأداء");
        return;
      }
      setBaseConfig(nextConfig);
      toast.success("تم حفظ إعدادات الذكاء والأداء");
      setAiCfgOpen(false);
    } finally {
      setAiCfgSaving(false);
    }
  };

  const openFilesEditor = () => {
    const request = ++filesRequest.current;
    setFilesOpen(true);
    setFilesLoading(true);
    setFilesOf(null);
    setFilesDraft(NO_FILES);
    void bridge()
      .agents.instructions(agent.id)
      .then((res) => {
        if (request !== filesRequest.current) return;
        setFilesLoading(false);
        if (!res.success) return;
        setFilesDraft(res.files);
        setFilesOf(agent.id);
      });
  };

  const filesReady = filesOf === agent.id;

  const saveFiles = async () => {
    if (!filesReady) return;
    setFilesSaving(true);
    try {
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        allowedTools: agent.allowedTools ?? [],
        allowedSkills: agent.skills ?? [],
        files: {
          "SOUL.md": filesDraft.SOUL,
          "AGENTS.md": filesDraft.AGENTS,
          "TOOLS.md": filesDraft.TOOLS,
          "PERSONA.md": filesDraft.PERSONA,
        },
      });
      if (!res.success) {
        toast.error(res.error || "تعذر حفظ التعليمات");
        return;
      }
      toast.success("تم حفظ تعليمات الوكيل");
      setFilesOpen(false);
    } finally {
      setFilesSaving(false);
    }
  };

  useEffect(() => {
    if (!copyOpen || !targetCompanyId) {
      setCopyPreview(null);
      return;
    }
    let alive = true;
    void bridge()
      .agents.previewCopy(agent.id, targetCompanyId)
      .then((res) => {
        if (!alive) return;
        if (res.success) {
          setCopyPreview(res.preview);
          if (res.preview.agentName) setCopyName(res.preview.agentName);
        } else {
          setCopyPreview(null);
          toast.error(res.error || "تعذر معاينة النسخ لهذه الشركة");
        }
      });
    return () => {
      alive = false;
    };
  }, [agent.id, copyOpen, targetCompanyId]);

  const runCopy = async () => {
    if (!targetCompanyId) return;
    setCopyBusy(true);
    try {
      const res = await bridge().agents.copyToCompany(agent.id, targetCompanyId, copyName);
      if (!res.success) {
        toast.error(res.error || "تعذر نسخ الوكيل");
        return;
      }
      toast.success("تم نسخ الوكيل إلى الشركة المختارة بنجاح");
      setCopyOpen(false);
    } finally {
      setCopyBusy(false);
    }
  };

  const modelLabel = formatAgentModel(agent.model);
  const channelEntries = Object.entries(channels);

  return (
    <aside aria-label={`عن ${name}`} className="flex w-[300px] shrink-0 flex-col overflow-y-auto border-s border-border/70 bg-surface-subtle max-[1180px]:hidden">
      <div className="flex items-center gap-3.5 px-4 py-5">
        <AgentFace agent={agent} size={52} mood={mood} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold leading-tight text-foreground">{name}</h2>
          <p className="truncate text-sm text-muted-foreground">{job}</p>
          {modelLabel && (
            <button
              type="button"
              onClick={openAiSettings}
              title="تعديل إعدادات الذكاء ومستوى التفكير"
              className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-muted-foreground transition-colors hover:text-petrol cursor-pointer"
              dir="ltr"
            >
              <span className="truncate">{modelLabel}</span>
              <SlidersHorizontal className="size-3 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Credits & Kill Switch */}
      {(pause !== null || credits !== null || fullPermPolicy !== undefined) && (
        <Section title="التحكم والرصيد">
          <div className="space-y-2 pt-1">
            {fullPermPolicy !== undefined && (
              <div
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
                  fullPermPolicy
                    ? fullPermPolicy.allowAllTools
                      ? "border-destructive/40 bg-destructive/5"
                      : "border-petrol/40 bg-petrol-tint"
                    : "border-border/70 bg-card",
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ShieldCheck className={cn("size-4 shrink-0", fullPermPolicy ? (fullPermPolicy.allowAllTools ? "text-destructive" : "text-petrol") : "text-muted-foreground")} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">كامل الصلاحيات</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {fullPermPolicy
                        ? fullPermPolicy.allowAllTools
                          ? "مفعّل بلا استثناء"
                          : fullPermPolicy.dailyAmountLimit
                            ? `تشغيلي كامل (حتى ${fullPermPolicy.dailyAmountLimit.toLocaleString("en-US")} ج.م/يوم)`
                            : "صلاحيات تشغيلية كاملة"
                        : "يطلب موافقتك قبل التنفيذ"}
                    </p>
                  </div>
                </div>
                <Switch
                  ariaLabel={fullPermPolicy ? `إيقاف كامل الصلاحيات لـ ${name}` : `تفعيل كامل الصلاحيات لـ ${name}`}
                  checked={Boolean(fullPermPolicy)}
                  disabled={fullPermBusy}
                  onCheckedChange={(checked) => void toggleFullPermissions(checked)}
                />
              </div>
            )}

            {pause !== null && (
              <div className={cn("flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2", pause.paused ? "border-destructive/40 bg-destructive/5" : "border-border/70 bg-card")}>
                <div className="flex min-w-0 items-center gap-2">
                  <Power className={cn("size-4 shrink-0", pause.paused ? "text-destructive" : "text-petrol")} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">{pause.paused ? "الرد الآلي متوقف" : "الرد الآلي نشط"}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{pause.paused ? "إيقاف طارئ على القنوات" : "يرد على العملاء حسب الإعدادات"}</p>
                  </div>
                </div>
                <Switch
                  ariaLabel={pause.paused ? "استئناف الرد الآلي" : "إيقاف الرد الآلي طارئًا"}
                  checked={!pause.paused}
                  disabled={pauseBusy}
                  onCheckedChange={(active) => void togglePause(!active)}
                />
              </div>
            )}

            {channelEntries.length > 0 && (
              <div className="space-y-1 pt-0.5">
                {channelEntries.map(([key, enabled]) => (
                  <div key={key} className="flex items-center justify-between gap-2 px-1 py-0.5 text-[13px]">
                    <span className="flex items-center gap-1.5 text-foreground/90">
                      <Radio className={cn("size-3.5", enabled ? "text-petrol" : "text-muted-foreground")} />
                      {getAgentChannelLabel(key)}
                    </span>
                    <Switch
                      ariaLabel={`${enabled ? "إيقاف" : "تشغيل"} قناة ${getAgentChannelLabel(key)}`}
                      checked={enabled}
                      disabled={channelsBusy}
                      onCheckedChange={(checked) => void toggleChannel(key, checked)}
                    />
                  </div>
                ))}
              </div>
            )}

            {credits !== null && (
              <div className={cn("flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[12px]", credits.lowBalance ? "border-persimmon/40 bg-persimmon-tint text-persimmon-ink" : "border-border/70 bg-card text-muted-foreground")}>
                <span className="flex items-center gap-1.5">
                  <Coins className="size-3.5 shrink-0" />
                  رصيد الذكاء الاصطناعي
                </span>
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {credits.balance.toLocaleString("en-US")} {credits.currency}
                </span>
              </div>
            )}
          </div>
        </Section>
      )}

      <Section title="المحادثات">{children}</Section>

      {tasks.length > 0 && (
        <Section
          title="المهام المجدولة"
          action={
            <button type="button" onClick={onOpenSchedules} className="text-[13px] text-petrol cursor-pointer hover:text-petrol-hover">
              عرض الكل
            </button>
          }
        >
          <ul>
            {tasks.map((item) => (
              <li key={scheduleKey(item)} className="flex items-center gap-2.5 py-1.5">
                <CalendarClock className={cn("size-4 shrink-0", item.enabled ? "text-petrol" : "text-muted-foreground")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm leading-snug", item.enabled ? "text-foreground" : "text-muted-foreground")}>{plainLine(item.instruction ?? "") || taskLabel(item.taskType)}</span>
                  <span className="block truncate text-[13px] leading-snug text-muted-foreground">
                    {timetableAr(item)}
                    {item.enabled && item.nextRunAt && `، ${relativeAr(item.nextRunAt)}`}
                  </span>
                </span>
                <Switch
                  ariaLabel={`${item.enabled ? "إيقاف" : "تشغيل"} ${taskLabel(item.taskType)}`}
                  checked={item.enabled}
                  disabled={saving.includes(scheduleKey(item))}
                  onCheckedChange={(enabled) => void setEnabled(item, enabled)}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="التدريب والإمكانات"
        action={
          <button type="button" onClick={() => setSkillsOpen(true)} className="text-[13px] text-petrol cursor-pointer hover:text-petrol-hover">
            مكتبة المهارات
          </button>
        }
      >
        <div className="space-y-1">
          <Ability icon={<Wrench />} label="الأدوات" names={(agent.allowedTools ?? []).map(getAgentToolLabel)} />
          <Ability icon={<Zap />} label="المهارات" names={agent.skills ?? []} />

          {guardrails.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setGuardrailsOpen((v) => !v)}
                aria-expanded={guardrailsOpen}
                className="flex h-8 w-full items-center gap-2.5 rounded-md text-start text-sm text-foreground cursor-pointer [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
              >
                <ShieldAlert />
                <span className="flex-1">القواعد المتعلَّمة</span>
                <span className="font-mono text-[13px] tabular-nums text-muted-foreground">{guardrails.length}</span>
                <ChevronDown className={cn("transition-transform", guardrailsOpen && "rotate-180")} />
              </button>
              {guardrailsOpen && (
                <ul className="space-y-1.5 pb-2 pt-1">
                  {guardrails.map((rule) => (
                    <li key={rule.id} className="flex items-start gap-2 rounded-lg border border-border/60 bg-card p-2">
                      <div className="min-w-0 flex-1">
                        {rule.title && <p className="truncate text-[12px] font-semibold text-foreground">{rule.title}</p>}
                        <p className="line-clamp-2 text-[12px] text-muted-foreground">{rule.rule || rule.instruction}</p>
                      </div>
                      <Switch
                        ariaLabel={`تبديل القاعدة ${rule.title || rule.id}`}
                        checked={rule.enabled}
                        onCheckedChange={(checked) => void toggleRule(rule, checked)}
                      />
                      <button
                        type="button"
                        onClick={() => void deleteRule(rule)}
                        aria-label="حذف القاعدة"
                        className="mt-0.5 text-muted-foreground hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5 pt-2">
            <Button size="sm" variant="outline" className="w-full justify-start" onClick={() => setPowerOpen(true)}>
              <Brain className="size-4" />
              النموذج ومستوى التفكير
            </Button>
            <Button size="sm" variant="outline" className="w-full justify-start" onClick={openAiSettings}>
              <SlidersHorizontal className="size-4" />
              إعدادات الذكاء والتفكير
            </Button>
            <Button size="sm" variant="outline" className="w-full justify-start" onClick={() => setToolsOpen(true)}>
              <Wrench className="size-4" />
              تعديل الأدوات
            </Button>
            <Button size="sm" variant="outline" className="w-full justify-start" onClick={openFilesEditor}>
              <FileCode2 className="size-4" />
              تعديل ملفات التعليمات
            </Button>
            {otherCompanies.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  setTargetCompanyId(otherCompanies[0]?.id ?? "");
                  setCopyName(agent.name);
                  setCopyOpen(true);
                }}
              >
                <CopyPlus className="size-4" />
                نسخ الوكيل لشركة أخرى
              </Button>
            )}
          </div>
        </div>
      </Section>

      {/* Full Permissions Dialog */}
      <TrustPolicyDialog
        open={fullPermDialogOpen}
        onClose={() => setFullPermDialogOpen(false)}
        tool={FULL_PERMISSIONS_TOOL}
        label="كامل الصلاحيات"
        agentId={agent.id}
        agentName={name}
        initialMode="full_permissions"
        onSaved={(created) => {
          if (created) setFullPermPolicy(created);
        }}
      />

      {/* Skills Hub v1 */}
      <SkillsHubDialog
        open={skillsOpen}
        onClose={() => setSkillsOpen(false)}
        agent={agent}
        agentName={name}
        onSkillsUpdated={(nextSkills) => onAgentSkillsUpdated?.(agent.id, nextSkills)}
      />

      {/* Model & Reasoning Effort Dialog */}
      <AgentPowerDialog
        open={powerOpen}
        onClose={() => setPowerOpen(false)}
        agent={agent}
        agentName={name}
        onSaved={(patch) => onAgentUpdated?.(agent.id, patch)}
      />

      {/* Tool Capabilities Picker Dialog */}
      <AgentToolsDialog
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        agent={agent}
        agentName={name}
        onToolsUpdated={(nextTools) => onAgentUpdated?.(agent.id, { allowedTools: nextTools })}
      />

      {/* Runtime AI & Performance Settings Dialog */}
      <Dialog open={aiCfgOpen} onClose={() => setAiCfgOpen(false)} title={`إعدادات الذكاء والأداء — ${name}`} className="max-w-lg">
        <div className="space-y-3.5 p-4">
          {aiCfgLoading ? (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ تحميل إعدادات الوكيل…
            </p>
          ) : !aiCfgReady ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
              تعذر تحميل إعدادات الوكيل
              <Button size="md" variant="outline" onClick={openAiSettings}>
                إعادة المحاولة
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="desktop-customer-effort" className="mb-1 block text-[12px] font-medium text-foreground">
                    تفكير قنوات العملاء
                  </label>
                  <select
                    id="desktop-customer-effort"
                    value={customerEffort}
                    onChange={(e) => setCustomerEffort(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                  >
                    {EFFORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="desktop-manager-effort" className="mb-1 block text-[12px] font-medium text-foreground">
                    تفكير شات المدير
                  </label>
                  <select
                    id="desktop-manager-effort"
                    value={managerEffort}
                    onChange={(e) => setManagerEffort(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                  >
                    {EFFORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="desktop-tool-mode" className="mb-1 block text-[12px] font-medium text-foreground">
                    وضع تحميل الأدوات
                  </label>
                  <select
                    id="desktop-tool-mode"
                    value={toolLoadingMode}
                    onChange={(e) => setToolLoadingMode(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                  >
                    <option value="auto">تلقائي (on-demand فوق 30 أداة)</option>
                    <option value="on_demand">عند الطلب دائماً (أدق وأوفر)</option>
                    <option value="eager">تحميل كل الأدوات دفعة واحدة</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="desktop-token-budget" className="mb-1 block text-[12px] font-medium text-foreground">
                    ميزانية السياق (اختياري)
                  </label>
                  <input
                    id="desktop-token-budget"
                    type="number"
                    min={4000}
                    step={4000}
                    value={tokenBudget}
                    onChange={(e) => setTokenBudget(e.target.value)}
                    placeholder="تلقائي (120000 لـ DeepSeek Flash)"
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-[13px] text-foreground focus:border-petrol focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border/70 bg-surface-subtle p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">أدوات متوازية (Parallel Tools)</p>
                    <p className="text-[11px] text-muted-foreground">ينفذ أكثر من أداة في نفس اللفة لتقليل زمن الرد</p>
                  </div>
                  <Switch ariaLabel="تفعيل الأدوات المتوازية" checked={parallelTools} onCheckedChange={setParallelTools} />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-2">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">المقارنة البصرية للصور (Vision)</p>
                    <p className="text-[11px] text-muted-foreground">يرفق صور المنتجات المرشحة ليقارنها الموديل بصرياً</p>
                  </div>
                  <Switch ariaLabel="تفعيل المقارنة البصرية للصور" checked={visualMatchVision} onCheckedChange={setVisualMatchVision} />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-2">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">حماية الوعود البشرية</p>
                    <p className="text-[11px] text-muted-foreground">تنبيه تلقائي لو وعد الوكيل بمتابعة بشرية بدون تصعيد</p>
                  </div>
                  <Switch ariaLabel="تفعيل حماية الوعود البشرية" checked={autoFlagUnbacked} onCheckedChange={setAutoFlagUnbacked} />
                </div>
              </div>
            </>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button size="md" variant="ghost" onClick={() => setAiCfgOpen(false)}>
              إلغاء
            </Button>
            <Button size="md" disabled={!aiCfgReady || aiCfgSaving} onClick={() => void saveAiSettings()}>
              {aiCfgSaving ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Instruction files editor */}
      <Dialog open={filesOpen} onClose={() => setFilesOpen(false)} title={`ملفات تعليمات ${name}`} className="max-w-2xl">
        <div className="space-y-3 p-4">
          <div role="tablist" className="flex flex-wrap gap-1 border-b border-border/70 pb-2">
            {FILE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeFileTab === tab.key}
                onClick={() => setActiveFileTab(tab.key)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[13px] transition-colors cursor-pointer",
                  activeFileTab === tab.key ? "bg-petrol-tint font-medium text-petrol" : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {filesLoading ? (
            <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              جارٍ تحميل الملفات…
            </p>
          ) : !filesReady ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
              تعذر تحميل ملفات التعليمات
              <Button size="md" variant="outline" onClick={openFilesEditor}>
                إعادة المحاولة
              </Button>
            </div>
          ) : (
            <textarea
              value={filesDraft[activeFileTab]}
              onChange={(e) => setFilesDraft((prev) => ({ ...prev, [activeFileTab]: e.target.value }))}
              rows={12}
              dir="auto"
              className="w-full rounded-lg border border-border/70 bg-surface p-3 font-mono text-[13px] leading-relaxed text-foreground focus:border-petrol focus:outline-none"
            />
          )}
          <div className="flex items-center justify-end gap-2">
            <Button size="md" variant="ghost" onClick={() => setFilesOpen(false)}>
              إلغاء
            </Button>
            <Button size="md" disabled={!filesReady || filesSaving} onClick={() => void saveFiles()}>
              {filesSaving ? "جارٍ الحفظ…" : "حفظ التعليمات"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Copy agent to another company */}
      <Dialog open={copyOpen} onClose={() => setCopyOpen(false)} title={`نسخ «${name}» لشركة أخرى`} className="max-w-md">
        <div className="space-y-3 p-4">
          <div>
            <label className="mb-1 block text-[13px] font-medium text-foreground">الشركة المستهدفة</label>
            <select
              value={targetCompanyId}
              onChange={(e) => setTargetCompanyId(e.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-sm text-foreground focus:border-petrol focus:outline-none"
            >
              {otherCompanies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[13px] font-medium text-foreground">اسم الوكيل في الشركة الجديدة</label>
            <input
              type="text"
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground focus:border-petrol focus:outline-none"
            />
          </div>
          {copyPreview && (
            <div className="rounded-lg border border-border/70 bg-surface-subtle p-3 text-[13px] space-y-1">
              {typeof copyPreview.monthlyPrice === "number" && (
                <p className="text-foreground">التكلفة الشهرية المقدّرة: {copyPreview.monthlyPrice} ج.م</p>
              )}
              {copyPreview.warnings?.map((w, i) => (
                <p key={i} className="text-persimmon-ink">{w}</p>
              ))}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button size="md" variant="ghost" onClick={() => setCopyOpen(false)}>
              إلغاء
            </Button>
            <Button size="md" disabled={!targetCompanyId || copyBusy} onClick={() => void runCopy()}>
              {copyBusy ? "جارٍ النسخ…" : "تأكيد النسخ"}
            </Button>
          </div>
        </div>
      </Dialog>
    </aside>
  );
};
