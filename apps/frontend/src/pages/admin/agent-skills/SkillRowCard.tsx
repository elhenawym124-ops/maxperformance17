import React, { useState } from "react";
import { ChevronLeft, Layers, ShieldAlert, Sparkles, Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  SkillDefinition,
  AgentDefinition,
  getSkillMeta,
  VERTICAL_CONFIG,
} from "./types";

interface SkillRowCardProps {
  skill: SkillDefinition;
  equippedAgents: AgentDefinition[];
  showVertical?: boolean;
  canToggle?: boolean;
  appActive?: boolean;
  onInspect: (skill: SkillDefinition) => void;
  onToggle: (skill: SkillDefinition, enabled: boolean) => Promise<void>;
}

const agentsCountLabel = (n: number) =>
  n === 1 ? "وكيل واحد" : n === 2 ? "وكيلين" : n <= 10 ? `${n} وكلاء` : `${n} وكيلاً`;

const toolsCountLabel = (n: number) =>
  n === 1 ? "أداة واحدة" : n === 2 ? "أداتان" : `${n} أدوات`;

export const SkillRowCard: React.FC<SkillRowCardProps> = ({
  skill,
  equippedAgents,
  showVertical = true,
  canToggle = true,
  appActive = true,
  onInspect,
  onToggle,
}) => {
  const meta = getSkillMeta(skill);
  const verticalCfg = VERTICAL_CONFIG[meta.vertical] || VERTICAL_CONFIG.other;
  const isSupervised = skill.requiresHumanApproval || meta.isApprovalRequired;
  const isEquipped = equippedAgents.length > 0 && appActive;
  const allowedTools = skill.allowedTools || [];
  const [toggling, setToggling] = useState(false);
  const toggleDisabled = toggling || !canToggle || !appActive;

  const handleSwitchChange = async (checked: boolean) => {
    if (toggleDisabled) return;
    setToggling(true);
    try {
      await onToggle(skill, checked);
    } finally {
      setToggling(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onInspect(skill);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-skill-row={skill.id}
      onClick={() => onInspect(skill)}
      onKeyDown={handleKeyDown}
      className="group flex cursor-pointer items-center gap-3 px-3 py-2.5 text-start transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none sm:px-4"
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg border",
          isEquipped
            ? "border-success/25 bg-success/10 text-success"
            : "border-border/60 bg-muted/40 text-muted-foreground"
        )}
      >
        {isEquipped ? <Layers className="size-3.5" /> : <Sparkles className="size-3.5" />}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-semibold leading-snug text-foreground sm:text-sm">
            {meta.titleAr}
          </span>
          {isSupervised && (
            <span className="inline-flex items-center gap-1 rounded border border-warning/30 bg-warning/10 px-1.5 py-px text-[10px] font-medium text-warning">
              <ShieldAlert className="size-2.5" />
              تحتاج موافقة
            </span>
          )}
          {skill.appSlug && (
            <span
              className={cn(
                "inline-flex items-center rounded border px-1.5 py-px text-[10px] font-medium",
                appActive
                  ? "border-border/60 bg-muted/40 text-muted-foreground"
                  : "border-warning/30 bg-warning/10 text-warning"
              )}
              title={skill.appSlug}
            >
              {appActive ? "من تطبيق مفعّل" : "يتطلب تفعيل التطبيق"}
            </span>
          )}
        </div>

        <p className="mt-0.5 truncate text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
          {meta.triggerAr}
        </p>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground sm:text-[11.5px]">
          {showVertical && <span>{verticalCfg.labelAr}</span>}
          {allowedTools.length > 0 && (
            <>
              {showVertical && (
                <span className="hidden sm:inline" aria-hidden="true">
                  ·
                </span>
              )}
              <span>{toolsCountLabel(allowedTools.length)}</span>
            </>
          )}
          {isEquipped && (
            <>
              {(showVertical || allowedTools.length > 0) && (
                <span className="hidden sm:inline" aria-hidden="true">
                  ·
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-success">
                مفعّلة لدى {agentsCountLabel(equippedAgents.length)}
              </span>
            </>
          )}
        </div>
      </div>

      <div
        className="flex shrink-0 items-center gap-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {toggling && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
        <Switch
          checked={isEquipped}
          disabled={toggleDisabled}
          onCheckedChange={handleSwitchChange}
          aria-label={
            !canToggle
              ? "أضف وكيلاً أولاً لتفعيل المهارات"
              : !appActive
                ? "فعّل التطبيق أولاً من متجر التطبيقات"
                : `${isEquipped ? "إيقاف" : "تفعيل"} مهارة ${meta.titleAr}`
          }
          title={
            !canToggle
              ? "أنشئ وكيلاً أولاً من صفحة الوكلاء"
              : !appActive
                ? "المهارة تابعة لتطبيق غير مفعّل — فعّله من متجر التطبيقات أولاً"
                : isEquipped
                  ? "مفعّلة — اضغط للإيقاف"
                  : "غير مفعّلة — اضغط للتفعيل"
          }
        />
        <ChevronLeft
          className="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-muted-foreground"
          aria-hidden="true"
        />
      </div>
    </div>
  );
};
