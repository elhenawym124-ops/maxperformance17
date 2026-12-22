import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface CopyChatLinkButtonProps {
  agentId: string;
  chatId: string | null;
}

export const CopyChatLinkButton: React.FC<CopyChatLinkButtonProps> = ({ agentId, chatId }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const label = t("agentProfiles.header.copyChatLink", "نسخ رابط المحادثة");

  const copy = async () => {
    if (!chatId) return;
    const url = new URL(window.location.href);
    url.searchParams.set("agent", agentId);
    url.searchParams.set("tab", "chat");
    url.searchParams.set("chat", chatId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      toast.success(t("agentProfiles.header.chatLinkCopied", "تم نسخ رابط المحادثة"));
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t("agentProfiles.header.copyFailed", "تعذر النسخ"));
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
      onClick={copy}
      disabled={!chatId}
      aria-label={label}
      title={label}
    >
      {copied ? <Check className="size-3.5 text-primary" /> : <Link2 className="size-3.5" />}
    </Button>
  );
};
