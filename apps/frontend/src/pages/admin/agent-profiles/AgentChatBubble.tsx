import { AlertTriangle, Info, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import AgentChatMessageBody from "./AgentChatMessageBody";

export type AgentChatRole = "user" | "agent" | "note" | "error";

export interface AgentChatMessage {
  id: string;
  role: AgentChatRole;
  text: string;
  /** ISO time of the turn, when the server has one. */
  at?: string | null;
}

interface AgentChatBubbleProps {
  message: AgentChatMessage;
  agentName: string;
  /** Screen-reader/label copy stays with the caller so it can be translated. */
  labels?: { you?: string; system?: string };
}

/** Times are telemetry: LTR clock, tabular figures, never Arabic-lettered. */
const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const FULL = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

const clockOf = (iso?: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : CLOCK.format(date);
};

const fullOf = (iso?: string | null): string => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : FULL.format(date);
};

const QUOTED = /«([^»]+)»/;

/** The approval gate mirrors its outcome into the thread as a note. */
function readSystemNote(text: string) {
  const isApproval = text.startsWith("[بوابة الموافقات]");
  const action = isApproval ? QUOTED.exec(text)?.[1]?.trim() : undefined;
  const failed = /فشل|رفض|لم يُنفَّذ/i.test(text);
  return { isApproval, action, failed };
}

const stamp = (iso?: string | null) => (
  <time
    dir="ltr"
    dateTime={iso ?? undefined}
    title={fullOf(iso)}
    className="shrink-0 font-mono text-[9.5px] leading-none tabular-nums text-muted-foreground/80"
  >
    {clockOf(iso)}
  </time>
);

const avatar = (label: string, tone: "agent" | "user") => (
  <span
    aria-hidden="true"
    className={cn(
      "mt-4 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
      tone === "agent"
        ? "bg-primary/10 text-primary ring-1 ring-primary/15"
        : "bg-muted text-muted-foreground ring-1 ring-border/70",
    )}
  >
    {tone === "user" ? "أ" : label.trim().charAt(0) || "و"}
  </span>
);

export default function AgentChatBubble({ message, agentName, labels }: AgentChatBubbleProps) {
  const { role, text, at } = message;

  if (role === "note" || role === "error") {
    const { isApproval, action, failed } = readSystemNote(text);
    const isError = role === "error";
    const Icon = isError ? AlertTriangle : isApproval ? ShieldCheck : Info;
    return (
      <div
        className={cn(
          "mx-auto flex w-full max-w-[880px] items-start gap-2 rounded-lg border px-2.5 py-2",
          isError
            ? "border-destructive/30 bg-destructive/10"
            : "border-border/70 bg-muted/30",
        )}
      >
        <Icon
          className={cn(
            "mt-0.5 size-3.5 shrink-0",
            isError ? "text-destructive" : failed ? "text-warning" : "text-muted-foreground",
          )}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "text-[10px] font-semibold",
                isError ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {labels?.system || "النظام"}
            </span>
            {isApproval && (
              <span
                className={cn(
                  "rounded px-1 py-px text-[9.5px] font-semibold",
                  failed
                    ? "bg-destructive/10 text-destructive"
                    : "bg-success/10 text-success",
                )}
              >
                بوابة الموافقات · {failed ? "لم تُنفَّذ" : "نُفِّذت"}
              </span>
            )}
            {action && (
              <bdi
                dir="auto"
                className={cn(
                  "rounded bg-card px-1 py-px text-[9.5px] text-muted-foreground ring-1 ring-border/60",
                  /^[\x20-\x7E]+$/.test(action) && "font-mono",
                )}
              >
                {action}
              </bdi>
            )}
            <span className="ms-auto">{stamp(at)}</span>
          </div>
          <div
            className={cn(
              "text-xs",
              isError ? "whitespace-pre-wrap text-destructive" : "text-foreground/85",
            )}
          >
            {isError ? text : <AgentChatMessageBody text={text} />}
          </div>
        </div>
      </div>
    );
  }

  const isUser = role === "user";
  const name = isUser ? labels?.you || "أنت" : agentName;

  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-[880px] items-start gap-1.5",
        isUser ? "justify-end" : "justify-start",
      )}
    >
      {!isUser && avatar(agentName, "agent")}
      <div
        className={cn(
          "flex min-w-0 flex-col",
          isUser ? "max-w-[75%] items-end" : "max-w-[80%] items-start",
        )}
      >
        <div className="mb-0.5 flex items-center gap-1.5 px-0.5">
          <span
            className={cn(
              "max-w-[220px] truncate text-[10px] font-semibold",
              isUser ? "text-muted-foreground" : "text-foreground/70",
            )}
            dir="auto"
            title={name}
          >
            {name}
          </span>
          {stamp(at)}
        </div>
        <div
          className={cn(
            "break-words rounded-xl px-3 py-2 text-[13px] leading-relaxed",
            isUser
              ? "bg-primary text-primary-foreground"
              : "border border-border/70 bg-muted/40 text-foreground",
          )}
        >
          {isUser ? (
            <span className="whitespace-pre-wrap">{text}</span>
          ) : (
            <AgentChatMessageBody text={text} />
          )}
        </div>
      </div>
      {isUser && avatar(labels?.you || "أنت", "user")}
    </div>
  );
}
