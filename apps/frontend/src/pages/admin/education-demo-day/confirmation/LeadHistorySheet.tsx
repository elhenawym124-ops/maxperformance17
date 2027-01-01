import { useCallback, useEffect, useState } from "react";
import { Phone, UserRound } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "../../../../components/ui/sheet";
import { Skeleton } from "../../../../components/ui/skeleton";
import { fetchLeadHistory } from "./api";
import type { AssignmentEntry, CallLogEntry, LeadHistoryResponse, QueueItem } from "./types";
import { callResultLabel, errorMessage } from "./format";
import { formatCairoDateTime } from "./time";
import { ruleNameLabel, strategyLabel } from "../distribution-settings/labels";

interface LeadHistorySheetProps {
  lead: QueueItem | null;
  open: boolean;
  isEn: boolean;
  onClose: () => void;
}

interface TimelineEntry {
  id: string;
  at: number;
  atIso: string | null;
  kind: "call" | "assign";
  call?: CallLogEntry;
  assignment?: AssignmentEntry;
}

function channelLabel(channel: string | null, isEn: boolean): string {
  const key = String(channel || "").toUpperCase();
  if (key === "WHATSAPP") return isEn ? "WhatsApp" : "واتساب";
  if (key === "TELEPHONY" || key === "PHONE") return isEn ? "Phone" : "هاتف";
  return channel || "—";
}

/** Who moved the lead and why, without the codes the server stores. */
function assignmentDetail(assignment: AssignmentEntry, isEn: boolean): string {
  const words = [assignment.assignedBy, assignment.strategy, assignment.ruleName, assignment.reason]
    .filter((value): value is string => Boolean(value))
    .map((value) => ruleNameLabel(strategyLabel(value, isEn), isEn))
    .filter((value) => !/^[A-Za-z]+(_[A-Za-z]+)+$|^(AUTO|MANUAL|BULK)$/.test(value));
  return Array.from(new Set(words)).join(" · ");
}

function buildTimeline(history: LeadHistoryResponse): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  for (const log of history.callLogs || []) {
    const at = log.createdAt ? new Date(log.createdAt).getTime() : 0;
    entries.push({
      id: `call-${log.id}`,
      at: Number.isFinite(at) ? at : 0,
      atIso: log.createdAt,
      kind: "call",
      call: log,
    });
  }
  for (const assignment of history.assignments || []) {
    const at = assignment.assignedAt ? new Date(assignment.assignedAt).getTime() : 0;
    entries.push({
      id: `assign-${assignment.id}`,
      at: Number.isFinite(at) ? at : 0,
      atIso: assignment.assignedAt,
      kind: "assign",
      assignment,
    });
  }
  return entries.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
}

export function LeadHistorySheet({ lead, open, isEn, onClose }: LeadHistorySheetProps) {
  const [history, setHistory] = useState<LeadHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const load = useCallback(async (current: QueueItem, isAlive: () => boolean) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchLeadHistory(current.kind, current.id);
      if (!isAlive()) return;
      setHistory(result);
    } catch (err) {
      if (!isAlive()) return;
      setError(errorMessage(err, isEn ? "Could not load the history" : "فشل جلب سجل الحجز"));
    } finally {
      if (isAlive()) setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    if (!open || !lead) return;
    let alive = true;
    setHistory(null);
    void load(lead, () => alive);
    return () => {
      alive = false;
    };
  }, [open, lead, load, reloadTick]);

  const timeline = history ? buildTimeline(history) : [];

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-[92vw] gap-0 border-border/70 bg-card p-0 sm:max-w-md"
      >
        <SheetHeader className="border-b border-border/70 p-4">
          <SheetTitle className="text-base font-semibold text-foreground">
            {isEn ? "Contact history" : "سجل التواصل"}
          </SheetTitle>
          {lead ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{lead.studentName}</span>
              <span dir="ltr" className="font-mono tabular-nums">
                {lead.phone}
              </span>
            </div>
          ) : null}
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : error ? (
            <div className="flex flex-col gap-2">
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
              <button
                type="button"
                onClick={() => setReloadTick((value) => value + 1)}
                className="inline-flex h-8 w-fit items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {isEn ? "Retry" : "إعادة المحاولة"}
              </button>
            </div>
          ) : timeline.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {isEn ? "No history yet" : "لا يوجد سجل بعد"}
            </p>
          ) : (
            <ol className="flex flex-col">
              {timeline.map((entry) => (
                <li key={entry.id} className="flex gap-3 border-b border-border/70 py-3 first:pt-0 last:border-b-0">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-border/70 bg-muted/40 text-muted-foreground">
                    {entry.kind === "call" ? (
                      <Phone className="size-3.5" aria-hidden="true" />
                    ) : (
                      <UserRound className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {entry.kind === "call" && entry.call
                          ? `${callResultLabel(entry.call.result, isEn)} · ${channelLabel(entry.call.channel, isEn)}`
                          : entry.kind === "assign" && entry.assignment
                            ? isEn
                              ? `Owner: ${entry.assignment.toUserName || "—"}`
                              : `المسؤول: ${entry.assignment.toUserName || "—"}`
                            : ""}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {formatCairoDateTime(entry.atIso, isEn)}
                      </span>
                    </div>
                    {entry.kind === "call" && entry.call ? (
                      <>
                        {entry.call.userName ? (
                          <span className="text-[11px] text-muted-foreground">{entry.call.userName}</span>
                        ) : null}
                        {entry.call.notes ? (
                          <span className="whitespace-pre-wrap break-words text-xs text-foreground">{entry.call.notes}</span>
                        ) : null}
                        {entry.call.nextCallbackAt ? (
                          <span className="text-[11px] text-muted-foreground">
                            {isEn ? "Callback: " : "معاودة: "}
                            {formatCairoDateTime(entry.call.nextCallbackAt, isEn)}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                    {entry.kind === "assign" && entry.assignment ? (
                      <span className="text-[11px] text-muted-foreground">
                        {assignmentDetail(entry.assignment, isEn)}
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
