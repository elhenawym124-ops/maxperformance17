import React, { useState } from "react";
import { CalendarClock, ChevronDown, Wrench, Zap } from "lucide-react";
import type { AgentRecord } from "@shared/contract";
import { AgentFace } from "@/components/agents/AgentFace";
import type { Mood } from "@/components/agents/AgentFace";
import { Switch } from "@/components/ui/switch";
import { taskLabel, timetableAr } from "@/components/schedules/timetable";
import { scheduleKey, useSchedules } from "@/components/schedules/useSchedules";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/cn";
import { plainLine, relativeAr } from "./relativeTime";

export interface AgentPanelProps {
  agent: AgentRecord;
  name: string;
  job: string;
  mood: Mood;
  /** The agent's own conversations. */
  children: React.ReactNode;
  onOpenSchedules: () => void;
}

const Section: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <section aria-label={title} className="border-t border-border/70 px-4 py-3">
    <div className="flex h-7 items-center">
      <h3 className="flex-1 text-[13px] font-medium text-muted-foreground">{title}</h3>
      {action}
    </div>
    {children}
  </section>
);

/** What it can use, folded to a count. Names that have no Arabic label yet are left out of the list. */
const Ability: React.FC<{ icon: React.ReactNode; label: string; names: string[] }> = ({ icon, label, names }) => {
  const [open, setOpen] = useState(false);
  const readable = [...new Set(names.filter((name) => /[\u0600-\u06FF]/.test(name)))];
  if (!names.length) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        disabled={!readable.length}
        className="flex h-8 w-full items-center gap-2.5 rounded-md text-start text-sm text-foreground cursor-pointer disabled:cursor-default [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
      >
        {icon}
        <span className="flex-1">{label}</span>
        <span className="font-mono text-[13px] tabular-nums text-muted-foreground">{names.length}</span>
        {readable.length > 0 && <ChevronDown className={cn("transition-transform", open && "rotate-180")} />}
      </button>
      {open && (
        <ul className="space-y-1 pb-2 ps-[26px] text-[13px] leading-snug text-muted-foreground">
          {readable.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** The open agent beside its conversation: its other conversations, what it runs by itself, and what it can use. */
export const AgentPanel: React.FC<AgentPanelProps> = ({ agent, name, job, mood, children, onOpenSchedules }) => {
  const { schedules, saving, setEnabled } = useSchedules();
  const tasks = (schedules ?? []).filter((item) => item.agentId === agent.id);

  return (
    <aside aria-label={`عن ${name}`} className="flex w-[300px] shrink-0 flex-col overflow-y-auto border-s border-border/70 bg-surface-subtle max-[1180px]:hidden">
      <div className="flex items-center gap-3.5 px-4 py-5">
        <AgentFace agent={agent} size={52} mood={mood} />
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-semibold leading-tight text-foreground">{name}</h2>
          <p className="text-sm text-muted-foreground">{job}</p>
        </div>
      </div>

      <Section title="المحادثات">{children}</Section>

      {tasks.length > 0 && (
        <Section
          title="المهام المجدولة"
          action={
            <button type="button" onClick={onOpenSchedules} className="text-[13px] text-petrol cursor-pointer hover:text-petrol-hover">
              عرض الكل
            </button>
          }
        >
          <ul>
            {tasks.map((item) => (
              <li key={scheduleKey(item)} className="flex items-center gap-2.5 py-1.5">
                <CalendarClock className={cn("size-4 shrink-0", item.enabled ? "text-petrol" : "text-muted-foreground")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm leading-snug", item.enabled ? "text-foreground" : "text-muted-foreground")}>{plainLine(item.instruction ?? "") || taskLabel(item.taskType)}</span>
                  <span className="block truncate text-[13px] leading-snug text-muted-foreground">
                    {timetableAr(item)}
                    {item.enabled && item.nextRunAt && `، ${relativeAr(item.nextRunAt)}`}
                  </span>
                </span>
                <Switch
                  ariaLabel={`${item.enabled ? "إيقاف" : "تشغيل"} ${taskLabel(item.taskType)}`}
                  checked={item.enabled}
                  disabled={saving.includes(scheduleKey(item))}
                  onCheckedChange={(enabled) => void setEnabled(item, enabled)}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {Boolean(agent.allowedTools?.length || agent.skills?.length) && (
        <Section title="الإمكانات">
          <Ability icon={<Wrench />} label="الأدوات" names={(agent.allowedTools ?? []).map(getAgentToolLabel)} />
          <Ability icon={<Zap />} label="المهارات" names={agent.skills ?? []} />
        </Section>
      )}
    </aside>
  );
};
