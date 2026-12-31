import React, { useState } from 'react';
import { Plus, RotateCw, Search } from 'lucide-react';
import type { AgentRecord, AuthUser, CompanyBranding, CompanyOption, RecentChat, SidebarDensity } from '@shared/contract';
import { cn } from '@/lib/cn';
import { initialOf } from '@/lib/agentPresentation';
import type { PinnedChat } from '@/lib/pins';
import type { Run } from '@/hooks/useRuns';
import { AgentRow } from './AgentRow';
import { CompanyMenu } from './CompanyMenu';
import { PinnedChats, RecentChats } from './RecentChats';

export type View = 'today' | 'approvals' | 'schedules' | 'reports' | 'team' | 'library' | 'activity' | 'settings' | 'chat' | 'agent-hub';

export interface SidebarProps {
  view: View;
  user: AuthUser;
  branding: CompanyBranding | null;
  companies: CompanyOption[];
  onSwitchCompany: (companyId: string) => void;
  serverUrl: string;
  collapsed: boolean;
  density?: SidebarDensity;
  width?: number;
  onWidthChange?: (width: number) => void;
  /** Said only when something is wrong. */
  connectionProblem: string | null;
  /** A version that is downloaded and waits for a restart. */
  updateVersion?: string;
  onInstallUpdate: () => void;
  agents: AgentRecord[];
  agentsError: string | null;
  agentsLoading: boolean;
  activeAgentId: string | null;
  /** Agents still working on a message, in any conversation. */
  running: Run[];
  /** Agents with a request waiting for a decision. */
  waitingIds: string[];
  /** Agents with a reply the user has not opened. */
  unreadIds: string[];
  pins: PinnedChat[];
  /** Every agent's latest conversations, newest first. Null when the server cannot list them. */
  recent: RecentChat[] | null;
  activeSessionId: string | null;
  onSelectAgent: (agent: AgentRecord) => void;
  onOpenAgentHub?: (agent: AgentRecord) => void;
  onOpenChat: (chat: { agentId: string; id: string }) => void;
  onNewSession: () => void;
  onOpenSearch: () => void;
  onAddAgent?: () => void;
  onRefreshAgents?: () => void;
}

const LIST_KEY = 'agent-studio:sidebar-list';
const MIN_WIDTH = 220;
const MAX_WIDTH = 380;
const DEFAULT_WIDTH = 272;

const ICON_BUTTON =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground';

/** Resizable workspace drawer paired with the global NavigationRail: company switcher, search, pinned chats, team & recent threads. */
export const Sidebar: React.FC<SidebarProps> = ({
  view,
  user,
  branding,
  companies,
  onSwitchCompany,
  serverUrl,
  collapsed,
  density = 'default',
  width = DEFAULT_WIDTH,
  onWidthChange,
  connectionProblem,
  updateVersion,
  onInstallUpdate,
  agents,
  agentsError,
  agentsLoading,
  activeAgentId,
  running,
  waitingIds,
  unreadIds,
  pins,
  recent,
  activeSessionId,
  onSelectAgent,
  onOpenAgentHub,
  onOpenChat,
  onNewSession,
  onOpenSearch,
  onAddAgent,
  onRefreshAgents,
}) => {
  const [list, setList] = useState<'team' | 'chats'>(() => (localStorage.getItem(LIST_KEY) === 'chats' ? 'chats' : 'team'));
  const pick = (next: 'team' | 'chats') => {
    setList(next);
    localStorage.setItem(LIST_KEY, next);
  };
  const hasChats = recent !== null;
  const currentId = view === 'chat' ? activeSessionId : null;
  const showChats = list === 'chats' && hasChats && !collapsed;
  const companyName = branding?.name || user.companyName || 'MaxP';
  const clampedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width || DEFAULT_WIDTH));

  const startResize = (event: React.MouseEvent) => {
    if (!onWidthChange) return;
    event.preventDefault();
    const startX = event.clientX;
    const startW = clampedWidth;
    const onMove = (e: MouseEvent) => {
      // RTL: drawer sits on the right; dragging left increases width.
      const next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(startW + (startX - e.clientX))));
      onWidthChange(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (collapsed) {
    return (
      <aside className="flex min-h-0 w-[60px] shrink-0 flex-col border-e border-border bg-canvas">
        <div className="flex shrink-0 flex-col items-center gap-1.5 px-1.5 py-2">
          <CompanyMenu
            name={companyName}
            logo={branding?.logo ?? null}
            serverUrl={serverUrl}
            companies={companies}
            currentId={user.companyId}
            collapsed
            onSwitch={onSwitchCompany}
          />
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="بحث"
            title="بحث (Ctrl K)"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
          >
            <Search className="size-4" />
          </button>
          <button
            type="button"
            onClick={onAddAgent}
            disabled={!onAddAgent}
            aria-label="إضافة وكيل"
            title="إضافة وكيل"
            className="inline-flex size-9 items-center justify-center rounded-lg bg-petrol text-on-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="size-[18px]" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3 pt-1">
          <section aria-label="الوكلاء">
            <ul className="space-y-0.5">
              {agents.map((agent) => (
                <li key={agent.id}>
                  <AgentRow
                    agent={agent}
                    collapsed
                    density={density}
                    active={view === 'chat' && agent.id === activeAgentId}
                    last={recent?.find((chat) => chat.agentId === agent.id)}
                    run={running.find((run) => run.agentId === agent.id)}
                    unread={unreadIds.includes(agent.id)}
                    waiting={waitingIds.includes(agent.id)}
                    onSelect={() => onSelectAgent(agent)}
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </aside>
    );
  }

  const teamActions = (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        onClick={onNewSession}
        disabled={!activeAgentId}
        aria-label="محادثة جديدة"
        title="محادثة جديدة (Ctrl N)"
        className={cn(ICON_BUTTON, 'disabled:cursor-not-allowed disabled:opacity-40')}
      >
        <Plus className="size-4" />
      </button>
      <button
        type="button"
        onClick={onRefreshAgents}
        disabled={agentsLoading || !onRefreshAgents}
        aria-label="تحديث"
        title="تحديث"
        className={cn(ICON_BUTTON, 'disabled:cursor-not-allowed disabled:opacity-40')}
      >
        <RotateCw className={cn('size-4', agentsLoading && 'animate-spin')} />
      </button>
    </div>
  );

  return (
    <aside
      style={{ width: `${clampedWidth}px` }}
      className="relative flex min-h-0 shrink-0 flex-col border-e border-border bg-canvas"
    >
      <div className="app-drag flex h-11 shrink-0 items-center gap-2 px-3">
        <CompanyMenu
          name={companyName}
          logo={branding?.logo ?? null}
          serverUrl={serverUrl}
          companies={companies}
          currentId={user.companyId}
          collapsed={false}
          onSwitch={onSwitchCompany}
        />
      </div>

      <div className="flex shrink-0 gap-1.5 px-2.5 pb-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="بحث"
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border/70 bg-surface px-2.5 text-[13px] text-muted-foreground transition-colors cursor-pointer hover:border-border hover:text-foreground"
        >
          <Search className="size-4 shrink-0" />
          <span className="flex-1 text-start">بحث</span>
          <kbd dir="ltr" className="font-mono text-[11px]">
            Ctrl K
          </kbd>
        </button>
        <button
          type="button"
          onClick={onAddAgent}
          disabled={!onAddAgent}
          aria-label="إضافة وكيل"
          title="إضافة وكيل"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-petrol text-on-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="size-[18px]" />
        </button>
      </div>

      {hasChats ? (
        <div className="flex shrink-0 items-center border-b border-border/70 pe-1">
          <div role="tablist" aria-label="القائمة" className="flex min-w-0 flex-1 gap-4 px-3.5">
            {(['team', 'chats'] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={(key === 'chats') === showChats}
                onClick={() => pick(key)}
                className={cn(
                  '-mb-px h-9 border-b-2 text-[13px] transition-colors cursor-pointer',
                  (key === 'chats') === showChats
                    ? 'border-petrol font-semibold text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {key === 'team' ? 'الوكلاء' : 'المحادثات'}
              </button>
            ))}
          </div>
          {teamActions}
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between border-b border-border/70 pe-1 ps-3.5">
          <span className="text-[13px] font-medium text-muted-foreground">الوكلاء</span>
          {teamActions}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
        <PinnedChats pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />
        {showChats ? (
          <RecentChats chats={recent ?? []} pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />
        ) : (
          <section aria-label="الوكلاء">
            {agentsError && (
              <p role="alert" className="px-2 py-1 text-[13px] text-destructive">
                {agentsError}
              </p>
            )}
            {!agentsError && !agentsLoading && agents.length === 0 && (
              <p className="px-2 py-1 text-[13px] text-muted-foreground">لا يوجد وكلاء مفعّلون لشركتك.</p>
            )}
            <ul className="space-y-0.5">
              {agents.map((agent) => (
                <li key={agent.id}>
                  <AgentRow
                    agent={agent}
                    collapsed={false}
                    density={density}
                    active={(view === 'chat' || view === 'agent-hub') && agent.id === activeAgentId}
                    last={recent?.find((chat) => chat.agentId === agent.id)}
                    run={running.find((run) => run.agentId === agent.id)}
                    unread={unreadIds.includes(agent.id)}
                    waiting={waitingIds.includes(agent.id)}
                    onSelect={() => onSelectAgent(agent)}
                    onOpenHub={onOpenAgentHub ? () => onOpenAgentHub(agent) : undefined}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {updateVersion && (
        <div className="flex shrink-0 items-center gap-2 border-t border-border/70 py-1.5 pe-2 ps-3.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-foreground">الإصدار {updateVersion} جاهز</span>
          <button
            type="button"
            onClick={onInstallUpdate}
            className="h-7 rounded-md px-2 font-semibold text-petrol transition-colors cursor-pointer hover:bg-petrol-tint"
          >
            تثبيت
          </button>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-2.5 border-t border-border/70 p-2">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-petrol-tint-2 text-[13px] font-semibold text-petrol"
        >
          {initialOf(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-foreground">{user.name}</p>
          {connectionProblem && (
            <p role="status" className="truncate text-[12px] text-destructive">
              {connectionProblem}
            </p>
          )}
        </div>
      </div>

      {onWidthChange && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="تغيير عرض القائمة الجانبية"
          onMouseDown={startResize}
          onDoubleClick={() => onWidthChange(DEFAULT_WIDTH)}
          className="absolute inset-y-0 end-0 w-1 cursor-col-resize transition-colors hover:bg-petrol/50"
        />
      )}
    </aside>
  );
};
