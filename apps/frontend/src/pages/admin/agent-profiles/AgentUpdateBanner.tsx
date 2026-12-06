import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowUpCircle, Loader2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sandboxApi } from "../ai-agent-sandbox/services/sandboxApi";
import type { AgentProfileResponse } from "../ai-agent-sandbox/services/sandboxApi";

interface AgentUpdateBannerProps {
  agentId: string;
  update: NonNullable<AgentProfileResponse["update"]>;
  onUpdated: () => void;
}

/**
 * Shows the template↔instance drift and reconciles the agent in one click.
 * Reconcile copies template tools/skills/channels/guardrails/version and
 * clears instance persona edits (the template persona takes over).
 */
export const AgentUpdateBanner: React.FC<AgentUpdateBannerProps> = ({
  agentId,
  update,
  onUpdated,
}) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);

  const parts: string[] = [];
  if (update.addedTools.length) {
    parts.push(
      t("agentProfiles.update.addedTools", "أدوات +{{count}}", {
        count: update.addedTools.length,
      }),
    );
  }
  if (update.removedTools.length) {
    parts.push(
      t("agentProfiles.update.removedTools", "أدوات −{{count}}", {
        count: update.removedTools.length,
      }),
    );
  }
  if (update.addedSkills.length) {
    parts.push(
      t("agentProfiles.update.addedSkills", "مهارات +{{count}}", {
        count: update.addedSkills.length,
      }),
    );
  }
  if (update.removedSkills.length) {
    parts.push(
      t("agentProfiles.update.removedSkills", "مهارات −{{count}}", {
        count: update.removedSkills.length,
      }),
    );
  }

  const handleUpdate = async () => {
    setLoading(true);
    try {
      await sandboxApi.reconcileAgent(agentId);
      toast.success(t("agentProfiles.update.success", "تم تحديث الإيجنت لآخر نسخة القالب"));
      onUpdated();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("agentProfiles.update.failed", "فشل التحديث"),
      );
    } finally {
      setLoading(false);
      setConfirming(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 sm:px-4 lg:px-6 py-2.5 border-b border-primary/20 bg-primary/5 shrink-0">
      <ArrowUpCircle className="size-4 text-primary shrink-0 stroke-[1.5]" />
      <p className="text-xs font-semibold text-foreground">
        {t("agentProfiles.update.title", "تحديث متاح للقالب {{version}}", {
          version: update.templateVersion || "",
        })}
      </p>
      {confirming ? (
        <p className="text-xs font-medium text-warning">
          {t(
            "agentProfiles.update.confirmWarning",
            "هيتم استبدال الأدوات والمهارات والقنوات بنسخة القالب، وأي تعديل على الهوية هيرجع لأصل القالب.",
          )}
        </p>
      ) : (
        parts.length > 0 && (
          <p className="text-xs text-muted-foreground font-mono tabular-nums">
            {parts.join(" · ")}
          </p>
        )
      )}

      <div className="flex items-center gap-1.5 ms-auto shrink-0">
        {confirming ? (
          <>
            <Button size="sm" className="h-8 text-xs" onClick={handleUpdate} disabled={loading}>
              {loading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              <span>{t("agentProfiles.update.confirm", "تأكيد التحديث")}</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => setConfirming(false)}
              disabled={loading}
            >
              <X className="size-3.5" />
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setConfirming(true)}>
            {t("agentProfiles.update.action", "تحديث")}
          </Button>
        )}
      </div>
    </div>
  );
};
