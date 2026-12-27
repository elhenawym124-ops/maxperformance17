import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  X,
  ExternalLink,
  Play,
  Zap,
  Eye,
  FileText,
  Wrench,
  Users,
  ShieldAlert,
  ChevronDown,
  Loader2,
  Check,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { aiHubPaths } from "../../../config/superAdminAiSections";
import {
  SkillDefinition,
  AgentDefinition,
  ToolDefinition,
  getSkillMeta,
  VERTICAL_CONFIG,
  getErrorMessage,
} from "./types";

interface SkillInspectorDrawerProps {
  skill: SkillDefinition | null;
  open: boolean;
  onClose: () => void;
  agents: AgentDefinition[];
  toolsMap: Map<string, ToolDefinition>;
  onAgentToggled: (agentId: string, enabled: boolean) => Promise<void>;
  companyId?: string;
  appActive?: boolean;
}

const toolsCountLabel = (n: number) =>
  n === 1 ? "أداة واحدة" : n === 2 ? "أداتان" : `${n} أدوات`;

// Lightweight inline markdown renderer (bold + inline code)
const parseInlineMarkdown = (text: string): React.ReactNode[] => {
  const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-bold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={index}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.75rem] text-primary"
          dir="ltr"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
};

const renderMarkdownInstructions = (text: string) => {
  if (!text) {
    return (
      <div className="py-6 text-center text-xs text-muted-foreground">
        لا توجد تعليمات مفصّلة لهذه المهارة.
      </div>
    );
  }

  const lines = text.split("\n");
  const renderedElements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeContent: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      if (inCodeBlock) {
        inCodeBlock = false;
        renderedElements.push(
          <div
            key={`code-${i}`}
            className="my-3 overflow-auto rounded-lg border border-border/70 bg-muted/60 p-3 font-mono text-xs text-muted-foreground"
            dir="ltr"
          >
            <pre className="whitespace-pre-wrap">{codeContent.join("\n")}</pre>
          </div>
        );
        codeContent = [];
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeContent.push(line);
      continue;
    }

    if (line.startsWith("# ")) {
      renderedElements.push(
        <h3 key={`h1-${i}`} className="mb-2 mt-4 border-b border-border/60 pb-1.5 text-sm font-bold text-foreground">
          {parseInlineMarkdown(line.substring(2))}
        </h3>
      );
      continue;
    }

    if (line.startsWith("## ")) {
      renderedElements.push(
        <h4 key={`h2-${i}`} className="mb-1.5 mt-3.5 text-xs font-semibold text-foreground">
          {parseInlineMarkdown(line.substring(3))}
        </h4>
      );
      continue;
    }

    if (line.startsWith("### ")) {
      renderedElements.push(
        <h5 key={`h3-${i}`} className="mb-1 mt-2.5 text-xs font-semibold text-foreground/90">
          {parseInlineMarkdown(line.substring(4))}
        </h5>
      );
      continue;
    }

    if (line.startsWith("> ")) {
      renderedElements.push(
        <blockquote
          key={`bq-${i}`}
          className="my-2 rounded-e-md border-s-2 border-primary/60 bg-primary/5 px-3 py-2 text-xs text-muted-foreground"
        >
          {parseInlineMarkdown(line.substring(2))}
        </blockquote>
      );
      continue;
    }

    if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      renderedElements.push(
        <ul key={`ul-${i}`} className="my-1 list-disc ps-4 text-xs leading-relaxed text-muted-foreground">
          <li>{parseInlineMarkdown(line.trim().substring(2))}</li>
        </ul>
      );
      continue;
    }

    if (line.trim() === "") continue;

    renderedElements.push(
      <p key={`p-${i}`} className="mb-2 text-xs leading-relaxed text-muted-foreground">
        {parseInlineMarkdown(line)}
      </p>
    );
  }

  return <div className="space-y-1">{renderedElements}</div>;
};

export const SkillInspectorDrawer: React.FC<SkillInspectorDrawerProps> = ({
  skill,
  open,
  onClose,
  agents,
  toolsMap,
  onAgentToggled,
  companyId,
  appActive = true,
}) => {
  const navigate = useNavigate();
  const paths = aiHubPaths(useLocation().pathname);
  const [activeTab, setActiveTab] = useState<"overview" | "tools" | "agents">("overview");
  const [togglingAgentId, setTogglingAgentId] = useState<string | null>(null);

  if (!skill) return null;

  const meta = getSkillMeta(skill);
  const verticalCfg = VERTICAL_CONFIG[meta.vertical] || VERTICAL_CONFIG.other;
  const isSupervised = skill.requiresHumanApproval || meta.isApprovalRequired;
  const allowedTools = skill.allowedTools || [];
  const equippedCount = agents.filter((a) => (a.allowedSkills || []).includes(skill.id)).length;

  const handleToggleAgent = async (agent: AgentDefinition) => {
    const isCurrentlyAllowed = (agent.allowedSkills || []).includes(skill.id);
    setTogglingAgentId(agent.id);
    try {
      await onAgentToggled(agent.id, !isCurrentlyAllowed);
      toast.success(
        !isCurrentlyAllowed
          ? `تم تفعيل المهارة لـ "${agent.name}"`
          : `تم إيقاف المهارة عن "${agent.name}"`
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "حدث خطأ أثناء تعديل حالة الوكيل"));
    } finally {
      setTogglingAgentId(null);
    }
  };

  const tabs: { key: typeof activeTab; label: string; icon: React.ReactNode }[] = [
    { key: "overview", label: "نظرة عامة", icon: <FileText className="size-3.5" /> },
    { key: "tools", label: `الأدوات (${allowedTools.length})`, icon: <Wrench className="size-3.5" /> },
    { key: "agents", label: `الوكلاء (${agents.length})`, icon: <Users className="size-3.5" /> },
  ];

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        side="left"
        className="flex w-full flex-col border-border/80 bg-background p-0 shadow-xl data-[side=left]:w-full sm:data-[side=left]:max-w-lg"
        dir="rtl"
      >
        <SheetHeader className="border-b border-border/60 bg-card p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="text-base font-bold text-foreground sm:text-lg">
                  {meta.titleAr}
                </SheetTitle>
                {isSupervised && (
                  <Badge
                    variant="outline"
                    className="gap-1 border-warning/30 bg-warning/10 text-[10px] font-medium text-warning"
                  >
                    <ShieldAlert className="size-2.5" />
                    تحتاج موافقة
                  </Badge>
                )}
                {skill.appSlug && !appActive && (
                  <Badge
                    variant="outline"
                    className="gap-1 border-warning/30 bg-warning/10 text-[10px] font-medium text-warning"
                  >
                    يتطلب تفعيل التطبيق
                  </Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-muted-foreground">
                <span>{verticalCfg.labelAr}</span>
                {allowedTools.length > 0 && <span>· {toolsCountLabel(allowedTools.length)}</span>}
                {equippedCount > 0 && (
                  <span className="text-success">· مفعّلة لدى {equippedCount}</span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground/70">
                <span>المعرّف:</span>
                <code dir="ltr" className="truncate font-mono text-[10px] text-muted-foreground">
                  {skill.id}
                </code>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="إغلاق"
              className="cursor-pointer rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </Button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => navigate(`${paths.hub}/skills/${skill.id}`, { state: { skill, companyId } })}
              className="h-8 cursor-pointer gap-1 rounded-lg text-xs font-semibold"
            >
              <ExternalLink className="size-3.5" />
              <span>التفاصيل الكاملة</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(paths.tryAgent)}
              className="h-8 cursor-pointer gap-1 rounded-lg border-border/70 text-xs"
            >
              <Play className="size-3.5" />
              <span>تجربة في المحادثة</span>
            </Button>
          </div>

          <div className="mt-3 flex gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] transition-colors sm:gap-1.5 sm:text-xs",
                  activeTab === tab.key
                    ? "bg-card font-semibold text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="hidden sm:inline-flex">{tab.icon}</span>
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            ))}
          </div>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {activeTab === "overview" && (
            <>
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                <h4 className="mb-0.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Zap className="size-3.5 text-primary" />
                  متى تُستخدم؟
                </h4>
                <p className="text-xs leading-relaxed text-muted-foreground">{meta.triggerAr}</p>
              </div>

              <div>
                <h4 className="mb-1 text-xs font-semibold text-foreground">وصف المهارة</h4>
                <p className="text-xs leading-relaxed text-muted-foreground">{meta.descAr}</p>
              </div>

              <details className="group rounded-lg border border-border/70 bg-card">
                <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-1.5">
                    <FileText className="size-3.5 text-muted-foreground" />
                    تعليمات التشغيل
                  </span>
                  <ChevronDown className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="border-t border-border/60 px-3 py-2.5">
                  {renderMarkdownInstructions(skill.skillMd || "")}
                </div>
              </details>
            </>
          )}

          {activeTab === "tools" && (
            <div className="space-y-2">
              {allowedTools.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
                  هذه المهارة لا تستدعي أدوات خارجية.
                </div>
              ) : (
                allowedTools.map((tName) => {
                  const toolDef = toolsMap.get(tName);
                  const isWrite = toolDef?.sideEffects === "write";
                  const reqApproval = toolDef?.requiresApproval;

                  return (
                    <div
                      key={tName}
                      className="flex flex-col gap-1 rounded-lg border border-border/70 bg-card p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-md",
                              isWrite ? "bg-warning/10 text-warning" : "bg-primary/10 text-primary"
                            )}
                          >
                            {isWrite ? <Zap className="size-3" /> : <Eye className="size-3" />}
                          </span>
                          <span className="truncate font-mono text-[11px] font-medium text-foreground" dir="ltr">
                            {tName}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <span
                            className={cn(
                              "rounded px-1.5 py-px text-[10px]",
                              isWrite
                                ? "bg-warning/10 text-warning"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {isWrite ? "تنفيذ" : "قراءة"}
                          </span>
                          {reqApproval && (
                            <span className="rounded bg-destructive/10 px-1.5 py-px text-[10px] text-destructive">
                              موافقة
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        {toolDef?.description || "أداة مدمجة في مسار الوكلاء."}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "agents" && (
            <div className="space-y-2">
              {agents.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border/80 p-6 text-center">
                  <p className="text-xs text-muted-foreground">لا يوجد وكلاء بعد.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("/admin/agent-profiles")}
                    className="h-8 cursor-pointer gap-1 rounded-lg text-xs"
                  >
                    <Users className="size-3.5" />
                    <span>إدارة الوكلاء</span>
                  </Button>
                </div>
              ) : (
                agents.map((agent) => {
                  const isEquipped = (agent.allowedSkills || []).includes(skill.id);
                  const isBusy = togglingAgentId === agent.id;

                  return (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-card p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                          {agent.name.charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">{agent.name}</p>
                          <p className="truncate text-[10px] text-muted-foreground">{agent.role}</p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={isEquipped ? "outline" : "default"}
                        disabled={isBusy || !appActive}
                        onClick={() => handleToggleAgent(agent)}
                        title={!appActive ? "فعّل التطبيق أولاً من متجر التطبيقات" : undefined}
                        className={cn(
                          "h-7 shrink-0 cursor-pointer gap-1 rounded-lg text-xs",
                          isEquipped && "border-success/30 text-success"
                        )}
                      >
                        {isBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : isEquipped ? (
                          <>
                            <Check className="size-3" />
                            <span>مفعّلة</span>
                          </>
                        ) : (
                          <span>تفعيل</span>
                        )}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
