import React, { useState } from "react";
import { toast } from "sonner";
import { Bot, Eye, Send, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCompanyApi } from "../../../contexts/RecordCompany";
import { whatsappAIService } from "../../../services/whatsappAI";

interface AiDecisionMeta {
  allow?: boolean;
  shouldSend?: boolean;
  mode?: "LIVE" | "SHADOW";
  action?: string;
  reasonCode?: string;
  reasonLabelAr?: string;
  evaluatedAt?: string;
}

interface ShadowSuggestionMeta {
  replyText?: string;
  customerMessage?: string;
  createdAt?: string;
}

interface AiDecisionTraceBannerProps {
  conversationId?: string | null;
  metadata?: unknown;
}

function parseMeta(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export const AiDecisionTraceBanner: React.FC<AiDecisionTraceBannerProps> = ({
  conversationId,
  metadata,
}) => {
  const api = useCompanyApi();
  const [sending, setSending] = useState(false);
  const [dismissedShadow, setDismissedShadow] = useState(false);

  const meta = parseMeta(metadata);
  const lastDecision = meta.lastAiDecision as AiDecisionMeta | undefined;
  const shadow = !dismissedShadow
    ? (meta.shadowSuggestion as ShadowSuggestionMeta | undefined)
    : undefined;

  const hasShadow = Boolean(shadow?.replyText && conversationId);
  const hasBlockedTrace = Boolean(
    lastDecision && lastDecision.allow === false && lastDecision.reasonLabelAr,
  );

  if (!hasShadow && !hasBlockedTrace) return null;

  const handleSendShadow = async () => {
    if (!conversationId || !shadow?.replyText) return;
    try {
      setSending(true);
      await whatsappAIService.sendShadowReply(conversationId, shadow.replyText, api);
      setDismissedShadow(true);
      toast.success("تم إرسال الرد المقترح للعميل بنجاح");
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "فشل إرسال الرد المقترح");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-1.5 border-b border-border/60 bg-muted/30 px-3 py-2 text-xs">
      {hasBlockedTrace && lastDecision && (
        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
          <ShieldAlert className="size-3.5 shrink-0" />
          <span className="truncate font-medium">
            {lastDecision.reasonLabelAr}
          </span>
        </div>
      )}

      {hasShadow && shadow?.replyText && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300">
              <Eye className="size-3.5 shrink-0" />
              <span>رد مقترح من الأيجنت (وضع المراقبة Shadow Mode)</span>
            </div>
            <p className="line-clamp-2 text-foreground/90">{shadow.replyText}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="default"
            disabled={sending}
            onClick={() => void handleSendShadow()}
            className="h-7 gap-1.5 text-xs"
          >
            {sending ? (
              <Bot className="size-3.5 animate-pulse" />
            ) : (
              <Send className="size-3.5" />
            )}
            أرسل الرد المقترح
          </Button>
        </div>
      )}
    </div>
  );
};
