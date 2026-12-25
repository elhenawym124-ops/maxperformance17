import React, { useMemo } from 'react';
import { Pin } from 'lucide-react';
import type { AgentRecord, RecentChat } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { shortAgo } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import type { PinnedChat } from '@/lib/pins';

export interface RecentChatsProps {
  chats: RecentChat[];
  pins: PinnedChat[];
  agents: AgentRecord[];
  currentId: string | null;
  onOpen: (chat: { agentId: string; id: string }) => void;
}

const DAY = 86_400_000;
const PERIODS = ['اليوم', 'أمس', 'آخر 7 أيام', 'آخر 30 يومًا', 'أقدم'] as const;

export function periodOf(iso: string, now = new Date()): (typeof PERIODS)[number] {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const at = Date.parse(iso);
  if (at >= midnight) return 'اليوم';
  if (at >= midnight - DAY) return 'أمس';
  if (at >= midnight - 7 * DAY) return 'آخر 7 أيام';
  return at >= midnight - 30 * DAY ? 'آخر 30 يومًا' : 'أقدم';
}

const Row: React.FC<{ agent: AgentRecord; title: string; note?: string; end: React.ReactNode; current: boolean; onClick: () => void }> = ({
  agent,
  title,
  note,
  end,
  current,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={current ? 'true' : undefined}
    title={`${agentTitle(agent).name}: ${title}`}
    className={cn(
      'flex h-9 w-full items-center gap-2.5 rounded-lg border border-transparent px-2 text-start text-[13px] text-foreground transition-colors cursor-pointer',
      current ? 'border-border/70 bg-surface font-medium' : 'hover:bg-surface-hover',
    )}
  >
    <AgentFace agent={agent} size={22} />
    <span className="min-w-0 flex-1 truncate">
      {title}
      {note && <span className="font-normal text-muted-foreground"> · {note}</span>}
    </span>
    {end}
  </button>
);

const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => <h2 className="px-2 pb-1 pt-3 text-[12px] font-medium text-muted-foreground">{children}</h2>;

/** The conversations kept at the top, whichever list is under them. */
export const PinnedChats: React.FC<Omit<RecentChatsProps, 'chats'>> = ({ pins, agents, currentId, onOpen }) => {
  if (!pins.length) return null;
  return (
    <section aria-label="المثبتة" className="pb-1">
      <Heading>المثبتة</Heading>
      {pins.map((pin) => {
        const agent = agents.find((item) => item.id === pin.agentId);
        return (
          agent && (
            <Row
              key={pin.id}
              agent={agent}
              title={pin.title}
              end={<Pin className="size-3.5 shrink-0 text-muted-foreground" />}
              current={pin.id === currentId}
              onClick={() => onOpen(pin)}
            />
          )
        );
      })}
    </section>
  );
};

/** Every agent's conversations in one list, by when they last moved. */
export const RecentChats: React.FC<RecentChatsProps> = ({ chats, pins, agents, currentId, onOpen }) => {
  const byId = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents]);
  const shown = chats.filter((chat) => byId.has(chat.agentId) && !pins.some((pin) => pin.id === chat.id));

  return (
    <>
      {PERIODS.map((period) => {
        const rows = shown.filter((chat) => periodOf(chat.updatedAt) === period);
        return (
          rows.length > 0 && (
            <section key={period} aria-label={period}>
              <Heading>{period}</Heading>
              {rows.map((chat) => (
                <Row
                  key={chat.id}
                  agent={byId.get(chat.agentId) as AgentRecord}
                  title={chat.title}
                  note={chat.startedBy}
                  end={<span className="shrink-0 text-[12px] font-normal tabular-nums text-muted-foreground">{shortAgo(chat.updatedAt)}</span>}
                  current={chat.id === currentId}
                  onClick={() => onOpen(chat)}
                />
              ))}
            </section>
          )
        );
      })}
      {!shown.length && <p className="px-2 pt-4 text-[13px] text-muted-foreground">لا محادثات بعد</p>}
    </>
  );
};
