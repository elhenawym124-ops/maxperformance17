import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Copy, ExternalLink, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

interface TelegramLinkStatus {
  linked: boolean;
  telegramId: string | null;
  username: string | null;
  hasBot: boolean;
  botUsername: string | null;
  botName: string | null;
}

const request = async (method = "GET") => {
  const response = await fetch(buildApiUrl("agent/telegram-link"), {
    method,
    headers: tokenManager.createAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || "تعذر الاتصال، جرّب تاني.");
  }
  return data;
};

/** One button: Telegram opens the company bot with a one-time link code; tapping Start proves ownership. */
const ConnectTelegramPage: React.FC = () => {
  const [status, setStatus] = useState<TelegramLinkStatus | null>(null);
  const [pendingLink, setPendingLink] = useState<{ url: string; manualCommand?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const refresh = useCallback(
    () =>
      request()
        .then((data) => {
          setStatus({
            linked: Boolean(data.linked),
            telegramId: data.telegramId || null,
            username: data.username || null,
            hasBot: Boolean(data.hasBot),
            botUsername: data.botUsername || null,
            botName: data.botName || null,
          });
          if (data.linked) setPendingLink(null);
          setProblem("");
        })
        .catch((error: Error) => setProblem(error.message))
        .finally(() => setLoading(false)),
    [],
  );

  // Coming back from Telegram shows the linked status immediately.
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      const data = await request("POST");
      setPendingLink({ url: data.url, manualCommand: data.manualCommand });
      window.open(data.url, "_blank", "noopener,noreferrer");
    });

  const disconnect = () =>
    run(async () => {
      await request("DELETE");
      setPendingLink(null);
      setStatus((prev) => (prev ? { ...prev, linked: false, telegramId: null, username: null } : prev));
    });

  const copyCommand = async () => {
    if (!pendingLink?.manualCommand) return;
    try {
      await navigator.clipboard.writeText(pendingLink.manualCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-12 text-center">
      {loading ? (
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      ) : (
        <>
          {status?.linked ? (
            <CheckCircle2 className="size-10 text-success" />
          ) : (
            <Send className="size-10 text-primary" />
          )}

          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-foreground">
              {status?.linked ? "حسابك على تليجرام مربوط" : "تحدث مع مساعدك الذكي ومدير الوكالة على تليجرام"}
            </h1>
            {status?.linked ? (
              <p dir="ltr" className="font-mono text-sm tabular-nums text-muted-foreground">
                {status.username ? `@${status.username}` : `ID: ${status.telegramId}`}
                {status.botUsername ? ` ↔ @${status.botUsername}` : ""}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                افتح بوت شركتك على تليجرام واضغط Start لتأكيد ملكيتك. الردود وتقارير كل شركاتك تظهر لك وحدك.
              </p>
            )}
          </div>

          {!status?.hasBot && !status?.linked && (
            <div className="w-full rounded-xl border border-warning/30 bg-warning/10 p-3.5 text-xs text-foreground">
              <p className="font-semibold">لا يوجد بوت تليجرام مربوط بالشركة بعد.</p>
              <p className="mt-1 text-muted-foreground">
                أضف توكن البوت من <span dir="ltr">@BotFather</span> في إعدادات تليجرام أولاً، ثم ارجع هنا للربط بضغطة زر.
              </p>
              <Link
                to="/settings/telegram"
                className="mt-2.5 inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
              >
                فتح إعدادات تليجرام
                <ExternalLink className="size-3.5" />
              </Link>
            </div>
          )}

          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}

          {pendingLink && !status?.linked && (
            <div className="w-full space-y-2 rounded-xl border border-border bg-muted/40 p-3.5 text-xs">
              <p className="font-semibold text-foreground">
                اضغط Start داخل تليجرام لإتمام الربط (صالح لمدة 15 دقيقة):
              </p>
              <a
                href={pendingLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
              >
                فتح البوت في تليجرام
                <ExternalLink className="size-3.5" />
              </a>
              {pendingLink.manualCommand && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
                  <span className="truncate font-mono text-[11px]">{pendingLink.manualCommand}</span>
                  <button
                    type="button"
                    onClick={() => void copyCommand()}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    <Copy className="size-3" />
                    {copied ? "تم النسخ" : "نسخ"}
                  </button>
                </div>
              )}
            </div>
          )}

          {status?.linked ? (
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => void disconnect()}>
              فصل حساب تليجرام
            </Button>
          ) : (
            <Button
              className="h-11 w-full"
              disabled={busy || status?.hasBot === false}
              onClick={() => void connect()}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              ربط تليجرام
            </Button>
          )}
        </>
      )}
    </div>
  );
};

export default ConnectTelegramPage;
