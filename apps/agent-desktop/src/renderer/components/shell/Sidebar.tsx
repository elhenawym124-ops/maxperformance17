import React from 'react';
import { CalendarClock, FileText, PanelRightClose, PanelRightOpen, Pin, Plus, Search, Settings, ShieldCheck, Sun } from 'lucide-react';
import type { AgentRecord, AuthUser, CompanyBranding, CompanyOption } from '@shared/contract';
import { cn } from '@/lib/cn';
import { initialOf } from '@/lib/agentPresentation';
import type { PinnedChat } from '@/lib/pins';
import type { Run } from '@/hooks/useRuns';
import { AgentRow } from './AgentRow';
import { CompanyMenu } from './CompanyMenu';

export type View = 'today' | 'approvals' | 'schedules' | 'reports' | 'chat';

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
  activeSessionId: string | null;
  /** The open agent's conversations, listed under it. */
  conversations: React.ReactNode;
  onSelectAgent: (agent: AgentRecord) => void;
  onOpenPin: (pin: PinnedChat) => void;
  onNewSession: () => void;
  onOpenSearch: () => void;
  onOpenToday: () => void;
  onOpenApprovals: () => void;
  onOpenSchedules: () => void;
  onOpenReports: () => void;
  onOpenSettings: () => void;
}

const Action: React.FC<{
  label: string;
  collapsed: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  end?: React.ReactNode;
  primary?: boolean;
  current?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}> = ({ label, collapsed, onClick, icon, end, primary, current, disabled, ariaLabel }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={ariaLabel ?? label}
    title={collapsed ? label : undefined}
    aria-current={current ? 'page' : undefined}
    className={cn(
      'relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-[background-color,transform] cursor-pointer active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40',
      collapsed && 'justify-center px-0',
      primary
        ? 'bg-petrol font-semibold text-on-petrol hover:bg-petrol-hover'
        : current
          ? 'bg-petrol-tint font-medium text-petrol'
          : 'text-foreground hover:bg-petrol-tint/60',
    )}
  >
    {icon}
    {!collapsed && <span className="min-w-0 flex-1 truncate text-start">{label}</span>}
    {end}
  </button>
);

/** Company, new chat, search, approvals, then the agents with the open one's conversations. */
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
  agents,
  agentsError,
  agentsLoading,
  activeAgentId,
  running,
  waitingIds,
  unreadIds,
  pendingApprovals,
  pins,
  activeSessionId,
  conversations,
  onSelectAgent,
  onOpenPin,
  onNewSession,
  onOpenSearch,
  onOpenToday,
  onOpenApprovals,
  onOpenSchedules,
  onOpenReports,
  onOpenSettings,
}) => {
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
    <button
      type="button"
      onClick={onToggleCollapsed}
      aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
      title="Ctrl B"
      className="app-no-drag inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-petrol-tint hover:text-foreground"
    >
      <Toggle className="size-4" />
    </button>
  );

  return (
    <aside
      className={cn(
        'flex min-h-0 shrink-0 flex-col border-e border-border/70 bg-canvas',
        collapsed ? 'w-[60px]' : 'w-64',
      )}
    >
      <div className={cn('app-drag flex h-12 shrink-0 items-center gap-2.5 px-3', collapsed && 'justify-center px-0')}>
        {collapsed ? (
          toggle
        ) : (
          <>
            {company}
            {toggle}
          </>
        )}
      </div>

      <div className="shrink-0 space-y-0.5 px-2 pb-2">
        {collapsed && company}
        <Action primary label="محادثة جديدة" collapsed={collapsed} disabled={!activeAgentId} onClick={onNewSession} icon={<Plus className="size-4 shrink-0" />} />
        <Action
          label="بحث"
          collapsed={collapsed}
          onClick={onOpenSearch}
          icon={<Search className="size-4 shrink-0" />}
          end={!collapsed && <kbd className="font-mono text-[12px] text-muted-foreground">Ctrl K</kbd>}
        />
        <Action label="اليوم" collapsed={collapsed} current={view === 'today'} onClick={onOpenToday} icon={<Sun className="size-4 shrink-0" />} />
        <Action
          current={view === 'approvals'}
          label="الموافقات"
          ariaLabel={pendingApprovals > 0 ? `موافقات بانتظارك: ${pendingApprovals}` : 'الموافقات'}
          collapsed={collapsed}
          onClick={onOpenApprovals}
          icon={<ShieldCheck className="size-4 shrink-0" />}
          end={
            pendingApprovals > 0 && (
              <span
                className={cn(
                  'rounded-full bg-persimmon-ink px-1.5 text-[12px] font-semibold leading-5 tabular-nums text-on-persimmon',
                  collapsed && 'absolute -top-0.5 end-0 px-1 leading-4',
                )}
              >
                {pendingApprovals}
              </span>
            )
          }
        />
        <Action label="المجدول" collapsed={collapsed} current={view === 'schedules'} onClick={onOpenSchedules} icon={<CalendarClock className="size-4 shrink-0" />} />
        <Action label="التقارير" collapsed={collapsed} current={view === 'reports'} onClick={onOpenReports} icon={<FileText className="size-4 shrink-0" />} />
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="الوكلاء والمحادثات">
        {pins.length > 0 && !collapsed && (
          <section aria-label="المثبتة">
            <h2 className="px-2.5 pb-1 pt-3 text-[13px] font-medium text-muted-foreground">المثبتة</h2>
            {pins.map((pin) => (
              <button
                key={pin.id}
                type="button"
                onClick={() => onOpenPin(pin)}
                aria-current={view === 'chat' && pin.id === activeSessionId ? 'true' : undefined}
                className={cn(
                  'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors cursor-pointer hover:bg-petrol-tint',
                  view === 'chat' && pin.id === activeSessionId ? 'font-medium text-petrol' : 'text-foreground',
                )}
              >
                <Pin className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-start">{pin.title}</span>
              </button>
            ))}
          </section>
        )}

        <section aria-label="الوكلاء">
          {!collapsed && <h2 className="px-2.5 pb-1 pt-3 text-[13px] font-medium text-muted-foreground">الوكلاء</h2>}
          {agentsError && !collapsed && (
            <p role="alert" className="px-2.5 py-1 text-[13px] text-destructive">
              {agentsError}
            </p>
          )}
          {!agentsError && !agentsLoading && agents.length === 0 && !collapsed && (
            <p className="px-2.5 py-1 text-[13px] text-muted-foreground">لا يوجد وكلاء مفعّلون لشركتك.</p>
          )}
          <ul className="space-y-0.5">
            {agents.map((agent) => (
              <li key={agent.id}>
                <AgentRow
                  agent={agent}
                  collapsed={collapsed}
                  active={view === 'chat' && agent.id === activeAgentId}
                  run={running.find((run) => run.agentId === agent.id)}
                  unread={unreadIds.includes(agent.id)}
                  waiting={waitingIds.includes(agent.id)}
                  onSelect={() => onSelectAgent(agent)}
                />
                {view === 'chat' && agent.id === activeAgentId && !collapsed && conversations}
              </li>
            ))}
          </ul>
        </section>
      </nav>

      <div className={cn('flex shrink-0 items-center gap-2.5 border-t border-border/70 p-2', collapsed && 'justify-center')}>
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
          onClick={onOpenSettings}
          aria-label="الإعدادات"
          className={cn(
            'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-petrol-tint hover:text-foreground',
            collapsed && connectionProblem && 'text-destructive',
          )}
        >
          <Settings className="size-4" />
        </button>
      </div>
    </aside>
  );
};
