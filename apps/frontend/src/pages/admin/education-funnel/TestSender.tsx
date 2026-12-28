import { useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { getEventLabels } from "./labels";
import { sendTestNotification } from "./api";
import { BandHeader, BAND } from "./primitives";

const L = (isEn: boolean, ar: string, en: string) => (isEn ? en : ar);

export default function TestSender({
  isEn,
  onSent,
  onClose,
}: {
  isEn: boolean;
  onSent: () => void;
  onClose?: () => void;
}) {
  const labels = getEventLabels(isEn);
  const [phone, setPhone] = useState("");
  const [event, setEvent] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const submit = async () => {
    if (!phone.trim() || !event) return;
    setSending(true);
    setStatus("idle");
    setMessage("");
    try {
      const payload = await sendTestNotification(phone, event);
      if (payload.success) {
        setStatus("success");
        setMessage(L(isEn, "تم إرسال الإشعار التجريبي", "Test notification sent"));
        onSent();
      } else {
        setStatus("error");
        let reason = payload.error || L(isEn, "فشل إرسال الإشعار التجريبي", "Test notification failed");
        if (reason === "no_session" || payload.details?.reason === "no_session") {
          reason = L(
            isEn,
            "لا توجد جلسة واتساب متصلة للشركة - اربط حساب واتساب أولاً",
            "No active WhatsApp session - link a WhatsApp account first",
          );
        }
        setMessage(reason);
      }
    } catch {
      setStatus("error");
      setMessage(L(isEn, "تعذر الاتصال بالسيرفر", "Could not reach the server"));
    } finally {
      setSending(false);
    }
  };

  const needsWhatsApp = /واتساب|WhatsApp|جلسة|session/i.test(message);

  return (
    <div className={cn(BAND, "bg-muted/20")}>
      <BandHeader
        title={L(isEn, "إرسال تجريبي", "Test send")}
        className="bg-card"
        trailing={
          onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label={L(isEn, "إغلاق", "Close")}
              title={L(isEn, "إغلاق", "Close")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:px-4">
        <select
          value={event}
          onChange={(e) => setEvent(e.target.value)}
          aria-label={L(isEn, "نوع الإشعار", "Notification type")}
          className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:h-9"
        >
          <option value="">{L(isEn, "نوع الإشعار...", "Notification type...")}</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="01XXXXXXXXX"
          inputMode="tel"
          dir="ltr"
          aria-label={L(isEn, "رقم الهاتف", "Phone number")}
          className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 font-mono text-xs tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:h-9"
        />
        <button
          type="button"
          onClick={submit}
          disabled={sending || !phone.trim() || !event}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-[transform,opacity] hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 sm:h-9"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {sending ? L(isEn, "جارٍ الإرسال...", "Sending...") : L(isEn, "إرسال", "Send")}
        </button>
      </div>
      {status !== "idle" ? (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-3 text-[11px] sm:px-4">
          {status === "success" ? (
            <span className="inline-flex items-center gap-1.5 text-success">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {message}
            </span>
          ) : (
            <>
              <span className="inline-flex items-start gap-1.5 text-destructive">
                <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {message}
              </span>
              {needsWhatsApp ? (
                <a
                  href="/whatsapp"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-2"
                >
                  {L(isEn, "ربط واتساب", "Connect WhatsApp")}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
