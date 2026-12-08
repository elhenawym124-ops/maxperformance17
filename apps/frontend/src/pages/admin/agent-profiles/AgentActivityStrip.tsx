import React, { useEffect, useState } from "react";
import { sandboxApi, type AgentActivity } from "../ai-agent-sandbox/services/sandboxApi";

const RELATIVE = new Intl.RelativeTimeFormat("ar", { numeric: "auto" });

const relativeAr = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const month = 30 * day;

  if (diff < hour) return RELATIVE.format(-Math.max(1, Math.round(diff / minute)), "minute");
  if (diff < day) return RELATIVE.format(-Math.round(diff / hour), "hour");
  if (diff < month) return RELATIVE.format(-Math.round(diff / day), "day");
  return RELATIVE.format(-Math.round(diff / month), "month");
};

interface TileProps {
  label: string;
  value: React.ReactNode;
  hint?: string | null;
}

const Tile: React.FC<TileProps> = ({ label, value, hint }) => (
  <div className="bg-card px-3 py-2.5">
    <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">{value}</p>
    {hint ? <p className="truncate text-[10px] text-muted-foreground/80">{hint}</p> : null}
  </div>
);

/**
 * What the agent actually did: trials, scheduled runs and tasks.
 * Renders nothing until the data arrives, and never invents a zero panel.
 */
export const AgentActivityStrip: React.FC<{ agentId: string }> = ({ agentId }) => {
  const [activity, setActivity] = useState<AgentActivity | null>(null);

  useEffect(() => {
    let active = true;
    sandboxApi
      .getAgentActivity(agentId)
      .then((res) => {
        if (active && res?.activity) setActivity(res.activity);
      })
      .catch(() => {
        // The strip is supplementary: a failed call must not break the profile.
      });
    return () => {
      active = false;
    };
  }, [agentId]);

  if (!activity) return null;

  const { sandbox, automation, tasks, conversations, lastActiveAt } = activity;
  const anything =
    conversations.threads > 0 || sandbox.sessions > 0 || automation.total > 0 || tasks.total > 0;

  return (
    <div className="mb-5 max-w-3xl">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-bold text-foreground">التشغيل</h3>
        <span className="text-[11px] text-muted-foreground">
          {lastActiveAt ? `آخر نشاط ${relativeAr(lastActiveAt)}` : "لسه مفيش نشاط"}
        </span>
      </div>

      {anything ? (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/60 bg-border/40 sm:grid-cols-4">
          <Tile
            label="محادثات العملاء"
            value={conversations.available === false ? "—" : conversations.threads}
            hint={conversations.available === false ? "غير متاح الآن" : "من القنوات"}
          />
          <Tile
            label="تجارب الوكيل"
            value={sandbox.sessions}
            hint={`${sandbox.messages} رسالة`}
          />
          <Tile
            label="تشغيل تلقائي"
            value={automation.total > 0 ? `${automation.enabled}/${automation.total}` : "مقفول"}
            hint={
              automation.total > 0
                ? `${automation.successCount} ناجح · ${automation.failureCount} فاشل`
                : null
            }
          />
          <Tile
            label="مهام الوكيل"
            value={
              tasks.total > 0
                ? tasks.open > 0
                  ? `${tasks.open}/${tasks.total}`
                  : String(tasks.total)
                : "0"
            }
            hint={tasks.total > 0 ? `${tasks.failed} فاشلة` : null}
          />
        </div>
      ) : (
        <p className="rounded-xl border border-border/60 bg-card px-3 py-2.5 text-xs text-muted-foreground">
          الوكيل لسه مفيش له نشاط مسجّل.
        </p>
      )}
    </div>
  );
};
