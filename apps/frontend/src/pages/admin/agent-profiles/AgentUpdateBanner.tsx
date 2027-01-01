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
 * Shows what the agent is missing from its template and adds it in one click.
 * Channels, added tools and edited instructions stay as the company left them.
 */
export const AgentUpdateBanner: React.FC<AgentUpdateBannerProps> = ({
  agentId,
  update,
  onUpdated,
}) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);

  // One phrase per entity: "أدوات +4 · −3" reads; "أدوات +4 · أدوات −3" stutters.
  const delta = (added: number, removed: number) =>
    [added ? `+${added}` : null, removed ? `−${removed}` : null].filter(Boolean).join(" · ");

  const parts: string[] = [];
  const toolsDelta = delta(update.addedTools?.length ?? 0, update.removedTools?.length ?? 0);
  if (toolsDelta) {
    parts.push(t("agentProfiles.update.toolsDelta", "أدوات {{delta}}", { delta: toolsDelta }));
  }
  const skillsDelta = delta(update.addedSkills?.length ?? 0, 0);
  if (skillsDelta) {
    parts.push(t("agentProfiles.update.skillsDelta", "مهارات {{delta}}", { delta: skillsDelta }));
  }
  if (update.outdatedTexts?.length) {
    parts.push(t("agentProfiles.update.newTexts", "تعليمات أحدث"));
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
    <div className="flex flex-wrap items-center gap-2 px-3 py-1 lg:px-4 border-b border-border/70 bg-primary/5 shrink-0">
      <ArrowUpCircle className="size-3.5 text-primary shrink-0 stroke-[1.5]" />
      <p className="text-xs text-foreground">
        {t("agentProfiles.update.title", "تحديث متاح للقالب")}
      </p>
      {confirming ? (
        <p className="text-xs font-medium text-foreground">
          {t(
            "agentProfiles.update.confirmWarning",
            "قنواتك وتعديلاتك مش هتتغير.",
          )}
        </p>
      ) : (
        parts.length > 0 && (
          <p className="text-xs text-muted-foreground tabular-nums">
            {parts.join(" · ")}
          </p>
        )
      )}

      <div className="flex items-center gap-1.5 ms-auto shrink-0">
        {confirming ? (
          <>
            <Button size="sm" className="h-7 text-xs" onClick={handleUpdate} disabled={loading}>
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
              className="h-7 text-xs"
              onClick={() => setConfirming(false)}
              disabled={loading}
            >
              <X className="size-3.5" />
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="h-7 text-xs text-primary hover:text-primary" onClick={() => setConfirming(true)}>
            {t("agentProfiles.update.action", "تحديث")}
          </Button>
        )}
      </div>
    </div>
  );
};
