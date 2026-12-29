import React, { useState } from 'react';
import { CalendarClock, FileText, History, PanelRightClose, PanelRightOpen, Plus, RotateCw, Search, Settings, ShieldCheck, Sun, Users } from 'lucide-react';
import type { AgentRecord, AuthUser, CompanyBranding, CompanyOption, RecentChat } from '@shared/contract';
import { cn } from '@/lib/cn';
import { initialOf } from '@/lib/agentPresentation';
import type { PinnedChat } from '@/lib/pins';
import type { Run } from '@/hooks/useRuns';
import { AgentRow } from './AgentRow';
import { CompanyMenu } from './CompanyMenu';
import { PinnedChats, RecentChats } from './RecentChats';

export type View = 'today' | 'approvals' | 'schedules' | 'reports' | 'team' | 'activity' | 'settings' | 'chat';

export interface SidebarProps {
  view: View;
  user: AuthUser;
  branding: CompanyBranding | null;
  companies: CompanyOption[];
  onSwitchCompany: (companyId: string) => void;
  serverUrl: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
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
  pendingApprovals: number;
  pins: PinnedChat[];
  /** Every agent's latest conversations, newest first. Null when the server cannot list them. */
  recent: RecentChat[] | null;
  activeSessionId: string | null;
  onSelectAgent: (agent: AgentRecord) => void;
  onOpenChat: (chat: { agentId: string; id: string }) => void;
  onNewSession: () => void;
  onOpenSearch: () => void;
  onOpenView: (view: Exclude<View, 'chat' | 'settings'>) => void;
  onOpenSettings: () => void;
  onAddAgent?: () => void;
  onRefreshAgents?: () => void;
}

const LIST_KEY = 'agent-studio:sidebar-list';
const SCREENS = [
  { view: 'today', label: 'اليوم', icon: Sun },
  { view: 'approvals', label: 'الموافقات', icon: ShieldCheck },
  { view: 'schedules', label: 'المجدول', icon: CalendarClock },
  { view: 'reports', label: 'التقارير', icon: FileText },
  { view: 'team', label: 'الفريق', icon: Users },
] as const;

const ICON_BUTTON =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground';

/** The company, the four screens, search, then the team or every conversation. */
export const Sidebar: React.FC<SidebarProps> = ({
  view,
  user,
  branding,
  companies,
  onSwitchCompany,
  serverUrl,
  collapsed,
  onToggleCollapsed,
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
  pendingApprovals,
  pins,
  recent,
  activeSessionId,
  onSelectAgent,
  onOpenChat,
  onNewSession,
  onOpenSearch,
  onOpenView,
  onOpenSettings,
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
  const company = (
    <CompanyMenu
      name={companyName}
      logo={branding?.logo ?? null}
      serverUrl={serverUrl}
      companies={companies}
      currentId={user.companyId}
      collapsed={collapsed}
      onSwitch={onSwitchCompany}
    />
  );
  const Toggle = collapsed ? PanelRightOpen : PanelRightClose;
  const toggle = (
    <button type="button" onClick={onToggleCollapsed} aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'} title="Ctrl B" className={cn(ICON_BUTTON, 'app-no-drag')}>
      <Toggle className="size-4" />
    </button>
  );
  const teamActions = !collapsed && (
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
    <aside className={cn('flex min-h-0 shrink-0 flex-col border-e border-border bg-canvas', collapsed ? 'w-[60px]' : 'w-72')}>
      <div className={cn('app-drag flex h-11 shrink-0 items-center gap-2.5 px-3', collapsed && 'justify-center px-0')}>
        {collapsed ? (
          toggle
        ) : (
          <>
            {company}
            {toggle}
          </>
        )}
      </div>

      <div className={cn('shrink-0 px-2 pb-2', collapsed && 'space-y-1')}>
        {collapsed && company}
        <nav aria-label="الشاشات" className={cn('grid gap-1', collapsed ? 'grid-cols-1' : 'grid-cols-5 pt-1')}>
          {SCREENS.map(({ view: screen, label, icon: Icon }) => {
            const current = view === screen;
            const count = screen === 'approvals' ? pendingApprovals : 0;
            return (
              <button
                key={screen}
                type="button"
                onClick={() => onOpenView(screen)}
                aria-current={current ? 'page' : undefined}
                aria-label={count > 0 ? `موافقات بانتظارك: ${count}` : label}
                title={collapsed ? label : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-1 rounded-xl border border-transparent text-[12px] transition-[background-color,transform] cursor-pointer active:scale-[0.97]',
                  collapsed ? 'h-10' : 'h-14',
                  current ? 'border-border/70 bg-surface font-medium text-petrol' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <Icon className="size-[18px]" />
                {!collapsed && label}
                {count > 0 && (
                  <span className="absolute end-0.5 top-0.5 min-w-[18px] rounded-full bg-persimmon-ink px-1 text-center text-[12px] font-semibold leading-[18px] tabular-nums text-on-persimmon">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className={cn('flex gap-1.5', collapsed ? 'flex-col items-center' : 'pt-2')}>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="بحث"
            title={collapsed ? 'بحث (Ctrl K)' : undefined}
            className={cn(
              'flex h-9 items-center gap-2 rounded-lg text-[13px] text-muted-foreground transition-colors cursor-pointer hover:text-foreground',
              collapsed ? 'w-9 justify-center hover:bg-surface-hover' : 'min-w-0 flex-1 border border-border/70 bg-surface px-2.5 hover:border-border',
            )}
          >
            <Search className="size-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-start">بحث</span>
                <kbd dir="ltr" className="font-mono text-[12px]">
                  Ctrl K
                </kbd>
              </>
            )}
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
      </div>

      {!collapsed && hasChats && (
        <div className="flex shrink-0 items-center border-b border-border/70 pe-1">
          <div role="tablist" aria-label="القائمة" className="flex min-w-0 flex-1 gap-4 px-4">
            {(['team', 'chats'] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={(key === 'chats') === showChats}
                onClick={() => pick(key)}
                className={cn(
                  '-mb-px h-9 border-b-2 text-[13px] transition-colors cursor-pointer',
                  (key === 'chats') === showChats ? 'border-petrol font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {key === 'team' ? 'الفريق' : 'المحادثات'}
              </button>
            ))}
          </div>
          {teamActions}
        </div>
      )}
      {!collapsed && !hasChats && (
        <div className="flex shrink-0 items-center justify-between border-b border-border/70 pe-1 ps-4">
          <span className="text-[13px] font-medium text-muted-foreground">الفريق</span>
          {teamActions}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
        {!collapsed && <PinnedChats pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />}
        {showChats ? (
          <RecentChats chats={recent ?? []} pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />
        ) : (
          <section aria-label="الوكلاء">
            {agentsError && !collapsed && (
              <p role="alert" className="px-2 py-1 text-[13px] text-destructive">
                {agentsError}
              </p>
            )}
            {!agentsError && !agentsLoading && agents.length === 0 && !collapsed && (
              <p className="px-2 py-1 text-[13px] text-muted-foreground">لا يوجد وكلاء مفعّلون لشركتك.</p>
            )}
            <ul className="space-y-0.5">
              {agents.map((agent) => (
                <li key={agent.id}>
                  <AgentRow
                    agent={agent}
                    collapsed={collapsed}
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
        )}
      </div>

      {updateVersion && !collapsed && (
        <div className="flex shrink-0 items-center gap-2 border-t border-border/70 py-1.5 pe-2 ps-4 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-foreground">الإصدار {updateVersion} جاهز</span>
          <button type="button" onClick={onInstallUpdate} className="h-7 rounded-md px-2 font-semibold text-petrol transition-colors cursor-pointer hover:bg-petrol-tint">
            تثبيت
          </button>
        </div>
      )}
      <div className={cn('flex shrink-0 items-center gap-2.5 border-t border-border/70 p-2', collapsed && 'flex-col justify-center gap-1')}>
        {!collapsed && (
          <>
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-petrol-tint-2 text-[13px] font-semibold text-petrol">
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
          </>
        )}
        <button
          type="button"
          onClick={() => onOpenView('activity')}
          aria-label="نشاط الوكلاء على هذا الجهاز"
          title="نشاط الوكلاء على هذا الجهاز"
          aria-current={view === 'activity' ? 'page' : undefined}
          className={cn(ICON_BUTTON, view === 'activity' && 'text-petrol')}
        >
          <History className="size-4" />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="الإعدادات"
          aria-current={view === 'settings' ? 'page' : undefined}
          className={cn(ICON_BUTTON, view === 'settings' && 'text-petrol', collapsed && connectionProblem && 'text-destructive')}
        >
          <Settings className="size-4" />
        </button>
      </div>
    </aside>
  );
};
