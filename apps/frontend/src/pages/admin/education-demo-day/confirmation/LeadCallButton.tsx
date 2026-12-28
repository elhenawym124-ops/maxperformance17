import { useState } from "react";
import { Loader2, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { telephonyClientService } from "../../../../services/telephonyService";
import type { QueueItem } from "./types";
import { errorMessage, telHref } from "./format";

interface LeadCallButtonProps {
  item: QueueItem;
  isEn: boolean;
  busy?: boolean;
  stacked?: boolean;
  onCallStarted: (lead: QueueItem, sessionId: string) => void;
}

export function LeadCallButton({ item, isEn, busy = false, stacked = false, onCallStarted }: LeadCallButtonProps) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = busy || starting;

  const handleCall = async () => {
    if (disabled) return;
    setStarting(true);
    setError(null);
    try {
      const orderId = `${item.kind === "DEMO_REQUEST" ? "DEMO_REQ" : "DEMO_ATT"}:${item.id}`;
      const result = await telephonyClientService.initiateCall(orderId);
      if (!result?.sessionId) {
        throw new Error(isEn ? "Could not start the call" : "تعذر بدء المكالمة");
      }
      onCallStarted(item, result.sessionId);
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not start the call" : "تعذر بدء المكالمة"));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleCall}
        disabled={disabled}
        aria-label={isEn ? `Call ${item.studentName}` : `اتصال بـ ${item.studentName}`}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          stacked ? "min-h-10 w-full" : "h-8"
        }`}
      >
        {starting ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Phone className="size-3.5" aria-hidden="true" />
        )}
        <span>{isEn ? "Call" : "اتصال"}</span>
      </button>

      <Dialog
        open={error !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setError(null);
        }}
      >
        <DialogContent className="rounded-xl border border-border/70 bg-card p-4 text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">
              {isEn ? "Could not start the call" : "تعذر بدء المكالمة"}
            </DialogTitle>
          </DialogHeader>
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {item.phone ? (
              <a
                href={telHref(item.phone)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Phone className="size-3.5" aria-hidden="true" />
                <span dir="ltr" className="font-mono tabular-nums">
                  {item.phone}
                </span>
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setError(null)}
              className="inline-flex min-h-9 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isEn ? "Close" : "إغلاق"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
