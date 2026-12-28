import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, ExternalLink, Eye, EyeOff, Loader2, Lock, RefreshCw, Send, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useOptionalAuth } from "../../hooks/useAuthSimple";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

interface TelegramSetupStatus {
  linked: boolean;
  telegramId: string | null;
  username: string | null;
  hasBot: boolean;
  botUsername: string | null;
  botName: string | null;
  botRunning?: boolean;
  channelStatus?: "connected" | "pending_owner_start" | "disconnected";
}

interface TelegramSecureSetupCardProps {
  onClose: () => void;
  securityBlockedMessage?: boolean;
}

export const TelegramSecureSetupCard: React.FC<TelegramSecureSetupCardProps> = ({
  onClose,
  securityBlockedMessage = false,
}) => {
  const auth = useOptionalAuth();
  const isOwner = String(auth?.user?.role || "").toUpperCase() === "OWNER";

  const [status, setStatus] = useState<TelegramSetupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [botToken, setBotToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [label, setLabel] = useState("Official Bot");
  const [error, setError] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<{ url: string; manualCommand?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl("agent/telegram-link"), {
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(String(data.error || "تعذر فحص حالة تليجرام"));
      }
      setStatus({
        linked: Boolean(data.linked),
        telegramId: data.telegramId || null,
        username: data.username || null,
        hasBot: Boolean(data.hasBot),
        botUsername: data.botUsername || null,
        botName: data.botName || null,
        botRunning: Boolean(data.botRunning),
        channelStatus: data.channelStatus,
      });
      if (data.linked) setPendingLink(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر فحص حالة تليجرام");
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || submitting) return;
    if (!botToken.trim() && !status?.hasBot) {
      setError("أدخل توكن البوت من @BotFather.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl("agent/telegram-link/setup-bot"), {
        method: "POST",
        headers: {
          ...tokenManager.createAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(botToken.trim() ? { botToken: botToken.trim() } : {}),
          label: label.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(String(data.error || "فشل التحقق من توكن البوت"));
      }
      // Clear secret from component state immediately
      setBotToken("");
      setShowToken(false);
      setStatus({
        linked: Boolean(data.linked),
        telegramId: data.telegramId || null,
        username: data.username || null,
        hasBot: Boolean(data.hasBot),
        botUsername: data.botUsername || null,
        botName: data.botName || null,
        botRunning: Boolean(data.botRunning),
        channelStatus: data.channelStatus,
      });
      if (data.url) {
        setPendingLink({ url: data.url, manualCommand: data.manualCommand });
      }
      toast.success(data.linked ? "قناة تليجرام متصلة ومفعّلة" : "تم حفظ التوكن مشفراً والتحقق من البوت");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إكمال الربط");
    } finally {
      setSubmitting(false);
    }
  };

  const copyManual = async () => {
    if (!pendingLink?.manualCommand) return;
    try {
      await navigator.clipboard.writeText(pendingLink.manualCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusBadge = status?.linked
    ? { label: "متصل ومفعّل", cls: "border-success/30 bg-success/10 text-success" }
    : status?.hasBot
      ? { label: "بانتظار Start في البوت", cls: "border-warning/40 bg-warning/10 text-warning" }
      : { label: "غير مربوط", cls: "border-border bg-muted text-muted-foreground" };

  return (
    <div dir="rtl" className="rounded-xl border border-primary/30 bg-card p-3 text-foreground shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
            <Lock className="size-3.5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="text-xs font-bold">ربط قناة تليجرام بأمان (مشفر للمالك فقط)</h4>
              {!loading && isOwner && (
                <Badge variant="outline" className={statusBadge.cls}>
                  {statusBadge.label}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              التوكن يُرسل مشفراً ومخفياً ولا يظهر أبداً في نص أو سجل المحادثة.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق نموذج تليجرام الآمن"
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {securityBlockedMessage && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-[11px] text-warning">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>تم حجب لصق التوكن كنص عادي في الشات لحمايتك — استخدم الحقل الآمن أدناه فقط.</span>
        </div>
      )}

      {!isOwner ? (
        <div className="mt-2.5 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          إعداد بوت تليجرام وإدخال توكن BotFather متاح <strong className="text-foreground">لمالك الشركة (OWNER) فقط</strong> من حسابه.
        </div>
      ) : loading ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>جاري فحص حالة قناة تليجرام…</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-2.5 space-y-2">
          {status?.hasBot && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-1.5">
                {status.linked ? (
                  <CheckCircle2 className="size-3.5 text-success" />
                ) : (
                  <Send className="size-3.5 text-primary" />
                )}
                <span>
                  البوت الحالي:{" "}
                  <bdi dir="ltr" className="font-mono font-semibold">
                    {status.botUsername ? `@${status.botUsername}` : status.botName || "Bot"}
                  </bdi>
                </span>
                {status.linked && (
                  <span className="text-muted-foreground">
                    · حساب المالك:{" "}
                    <bdi dir="ltr" className="font-mono">
                      {status.username ? `@${status.username}` : status.telegramId}
                    </bdi>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <RefreshCw className="size-3" />
                تحديث الحالة
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px]">
            <div className="relative">
              <Input
                type={showToken ? "text" : "password"}
                autoComplete="off"
                dir="ltr"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder={status?.hasBot ? "أدخل توكن جديد للتحديث (اختياري)" : "توكن البوت من @BotFather (مخفي ومشفر)"}
                aria-label="توكن بوت تليجرام"
                className="h-9 pe-9 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? "إخفاء التوكن" : "إظهار التوكن مؤقتاً"}
                className="absolute inset-y-0 end-2 flex items-center text-muted-foreground hover:text-foreground"
              >
                {showToken ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
            <Input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="اسم البوت"
              aria-label="اسم بوت تليجرام"
              className="h-9 text-xs"
              maxLength={80}
            />
          </div>

          {error && (
            <p role="alert" className="text-[11.5px] font-medium text-destructive">
              {error}
            </p>
          )}

          {pendingLink && !status?.linked && (
            <div className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-2.5 text-xs">
              <p className="font-semibold">الخطوة الأخيرة: افتح البوت واضغط Start لتأكيد ملكيتك:</p>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={pendingLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
                >
                  فتح البوت في تليجرام
                  <ExternalLink className="size-3.5" />
                </a>
                {pendingLink.manualCommand && (
                  <button
                    type="button"
                    onClick={() => void copyManual()}
                    className="inline-flex items-center gap-1 rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] hover:bg-muted"
                  >
                    <Copy className="size-3" />
                    {copied ? "تم النسخ" : pendingLink.manualCommand}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="submit" size="sm" disabled={submitting} className="h-8 gap-1.5 text-xs">
              {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Lock className="size-3.5" />}
              {status?.hasBot && !botToken.trim() ? "إنشاء رابط Start للمالك" : "تحقق وحفظ التوكن مشفراً"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

export default TelegramSecureSetupCard;
