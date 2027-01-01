import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Bot, Check, MessageSquareText, UserRound } from "lucide-react";
import CommentService from "../../../services/commentService";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../../components/ui/dialog";
import { Textarea } from "../../../components/ui/textarea";

const METHODS = [
  { key: "manual", icon: UserRound, labelKey: "methodManual" },
  { key: "fixed", icon: MessageSquareText, labelKey: "methodFixed" },
  { key: "ai", icon: Bot, labelKey: "methodAi" },
];

function toLines(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.filter(Boolean).map(String);
    } catch {
      return [value];
    }
    return value ? [value] : [];
  }
  return [];
}

export default function PageReplySettings({ open, onOpenChange, pageId, pageName, companyId, settings, onSaved }) {
  const { t } = useTranslation();
  const [method, setMethod] = useState("manual");
  const [messages, setMessages] = useState("");
  const [messenger, setMessenger] = useState("");
  const [prompt, setPrompt] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const lines = useMemo(
    () =>
      messages
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    [messages],
  );

  useEffect(() => {
    if (!open) return;
    setError("");
    setMethod(settings?.responseMethod || "manual");
    setMessages(toLines(settings?.commentMessages).join("\n"));
    setMessenger(settings?.fixedMessengerMessage || "");
    setPrompt(settings?.aiPrompt || "");
  }, [open, settings]);

  const save = async () => {
    if (method === "fixed" && lines.length === 0) {
      setError(t("postsManagement.fixedRequired"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await CommentService.in(companyId).setPageResponseMethod(pageId, {
        responseMethod: method,
        delayReply: settings?.delayReply,
        ...(method === "fixed" ? { commentMessages: lines, fixedMessengerMessage: messenger.trim() } : {}),
        ...(method === "ai" ? { aiPrompt: prompt.trim() } : {}),
      });
      if (result && result.success === false) {
        throw new Error(result.error || t("postsManagement.settingsSaveFailed"));
      }
      toast.success(t("postsManagement.settingsSaved"));
      onSaved?.({
        ...(settings || {}),
        responseMethod: method,
        commentMessages: method === "fixed" ? JSON.stringify(lines) : settings?.commentMessages,
        fixedMessengerMessage: method === "fixed" ? messenger.trim() || null : settings?.fixedMessengerMessage,
        aiPrompt: method === "ai" ? prompt.trim() || null : settings?.aiPrompt,
      });
      onOpenChange(false);
    } catch (saveError) {
      const message = saveError.message || t("postsManagement.settingsSaveFailed");
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm">{t("postsManagement.replyMethodTitle")}</DialogTitle>
          {pageName ? <p className="truncate text-[11px] text-muted-foreground">{pageName}</p> : null}
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("postsManagement.replyMethod")}>
          {METHODS.map(({ key, icon: Icon, labelKey }) => {
            const active = method === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setMethod(key);
                  setError("");
                }}
                className={`flex min-h-11 items-center gap-2 rounded-lg border p-3 text-start transition-colors ${
                  active ? "border-petrol bg-petrol-tint" : "border-border/70 hover:bg-muted/60"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? "text-petrol" : "text-muted-foreground"}`} aria-hidden="true" />
                <span className={`min-w-0 flex-1 text-[12px] font-semibold ${active ? "text-petrol" : "text-foreground"}`}>
                  {t(`postsManagement.${labelKey}`)}
                </span>
                {active ? <Check className="h-3.5 w-3.5 shrink-0 text-petrol" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>

        {method === "fixed" ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="fixed-messages" className="block text-[11px] font-medium text-foreground">
                {t("postsManagement.fixedMessagesLabel")}
              </label>
              <Textarea
                id="fixed-messages"
                value={messages}
                onChange={(event) => setMessages(event.target.value)}
                rows={4}
                disabled={saving}
                placeholder={t("postsManagement.fixedMessagesPlaceholder")}
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="fixed-messenger-message" className="block text-[11px] font-medium text-foreground">
                {t("postsManagement.fixedMessengerLabel")}
              </label>
              <Textarea
                id="fixed-messenger-message"
                value={messenger}
                onChange={(event) => setMessenger(event.target.value)}
                rows={3}
                disabled={saving}
                className="text-xs"
              />
            </div>
          </div>
        ) : null}

        {method === "ai" ? (
          <div className="space-y-1.5">
            <label htmlFor="ai-prompt" className="block text-[11px] font-medium text-foreground">
              {t("postsManagement.aiPromptLabel")}
            </label>
            <Textarea
              id="ai-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={4}
              disabled={saving}
              placeholder={t("postsManagement.aiPromptPlaceholder")}
              className="text-xs"
            />
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" size="md" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("postsManagement.cancel")}
          </Button>
          <Button
            type="button"
            size="md"
            onClick={save}
            disabled={saving}
            className="bg-petrol text-on-petrol hover:bg-petrol-hover"
          >
            {saving ? t("postsManagement.saving") : t("postsManagement.saveSettings")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
