import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { History, Loader2, RefreshCw, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { tryApiFetch } from "./types";

interface AgentHistoryTabProps {
  agentId: string;
}

interface ChangelogChange {
  field: string;
  before?: string;
  after?: string;
  truncated?: boolean;
  added?: string[];
  removed?: string[];
}

interface ChangelogEntry {
  id: string;
  action: string;
  description: string;
  severity?: string;
  success?: boolean;
  createdAt?: string;
  actor?: { id?: string | null; name?: string | null; email?: string | null };
  source?: string | null;
  changes?: ChangelogChange[];
}

const FIELD_LABELS: Record<string, string> = {
  "SOUL.md": "الهوية",
  "AGENTS.md": "قواعد التنسيق",
  "TOOLS.md": "تعليمات الأدوات",
  "PERSONA.md": "تعليمات المتجر",
  name: "الاسم",
  description: "الوصف",
  icon: "الأيقونة",
  model: "الموديل",
  allowedSkills: "المهارات",
  allowedTools: "الأدوات",
  allowedChannels: "قنوات الرد",
  "config.soul_tone": "نبرة الرد",
  "config.reasoning_effort": "مستوى التفكير",
};

const SOURCE_LABELS: Record<string, string> = {
  "agent-profile": "صفحة الوكيل",
  ui: "الواجهة",
  agent: "الوكيل نفسه",
  system: "النظام",
  reconcile: "مزامنة القالب",
};

const formatWhen = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
};

function ChangesBlock({ changes }: { changes: ChangelogChange[] }) {
  return (
    <div className="mt-2 space-y-1.5">
      {changes.map((change, index) => {
        const label = FIELD_LABELS[change.field] || change.field;
        const hasLists =
          (change.added && change.added.length > 0) ||
          (change.removed && change.removed.length > 0);

        return (
          <div
            key={`${change.field}-${index}`}
            className="rounded-lg border border-border/60 bg-muted/20 p-2 text-[11px]"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-foreground">{label}</span>
              {change.truncated && (
                <Badge variant="outline" className="h-4 px-1 text-[9px]">
                  مختصر
                </Badge>
              )}
            </div>

            {hasLists ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {(change.added || []).map((item) => (
                  <span
                    key={`add-${item}`}
                    className="rounded bg-success/10 px-1.5 py-0.5 font-mono text-success"
                  >
                    + {item}
                  </span>
                ))}
                {(change.removed || []).map((item) => (
                  <span
                    key={`rem-${item}`}
                    className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-destructive"
                  >
                    − {item}
                  </span>
                ))}
              </div>
            ) : (
              <div className="mt-1 space-y-1">
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground">
                  {change.before || "—"}
                </p>
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-foreground/90">
                  {change.after || "—"}
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function AgentHistoryTab({ agentId }: AgentHistoryTabProps) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await tryApiFetch<{ success: boolean; entries: ChangelogEntry[] }>(
      `agent/agents/${agentId}/changelog?take=50`,
    );
    setEntries(Array.isArray(data?.entries) ? data.entries : []);
    setLoading(false);
  }, [agentId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-4xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            t("agentProfiles.history.count", "{{count}} تغيير مسجّل", {
              count: entries.length,
            })
          )}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 bg-card text-xs"
          onClick={load}
          disabled={loading}
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          {t("common.refresh", "تحديث")}
        </Button>
      </div>

      {!loading && entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/50 p-8 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <History className="size-5" />
          </span>
          <p className="mt-2.5 text-sm font-semibold text-foreground">
            {t("agentProfiles.history.emptyTitle", "لا توجد تغييرات مسجّلة بعد")}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="divide-y divide-border/60">
            {entries.map((entry) => {
              const expanded = expandedId === entry.id;
              const changes = Array.isArray(entry.changes) ? entry.changes : [];
              const actorName =
                entry.actor?.name ||
                entry.actor?.email ||
                t("agentProfiles.history.systemActor", "النظام");

              return (
                <div key={entry.id} className="p-3 sm:p-4">
                  <button
                    type="button"
                    className="flex w-full items-start gap-2.5 text-start"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    disabled={changes.length === 0}
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <User className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {entry.description}
                        </span>
                        {changes.length > 0 && (
                          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                            {changes.length}
                          </Badge>
                        )}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{actorName}</span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">{formatWhen(entry.createdAt)}</span>
                        {entry.source && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{SOURCE_LABELS[entry.source] || entry.source}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>

                  {expanded && changes.length > 0 && <ChangesBlock changes={changes} />}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
