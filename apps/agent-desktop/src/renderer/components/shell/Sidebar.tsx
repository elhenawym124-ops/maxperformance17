import React, { useMemo, useState } from 'react';
import { Loader2, LogOut, Plus, Search, Settings } from 'lucide-react';
import type { AgentRecord, AuthUser, CompanyBranding } from '@shared/contract';
import { cn } from '@/lib/cn';
import { agentPresentation, resolveLogoUrl } from '@/lib/agentPresentation';
import { SESSION_BUCKET_LABELS, SessionList, sessionBucket } from '@/components/chat';
import type { SessionBucket, SessionListProps } from '@/components/chat';
import type { UnifiedChatSession } from '@/components/chat';
import { CompanyMark } from './CompanyMark';

export interface SidebarProps {
  user: AuthUser;
  branding: CompanyBranding | null;
  serverUrl: string;
  agents: AgentRecord[];
  activeAgentId: string | null;
  agentsError: string | null;
  agentsLoading: boolean;
  /** Agents still working on a message, in any conversation. */
  runningIds: string[];
  sessions: UnifiedChatSession[];
  activeSessionId: string | null;
  sessionsLoading: boolean;
  onSelectAgent: (agent: AgentRecord) => void;
  onNewSession: () => void;
  onSelectSession: (session: UnifiedChatSession) => void;
  onRenameSession: SessionListProps['onRename'];
  onDeleteSession: SessionListProps['onDelete'];
  onOpenSettings: () => void;
  onLogout: () => void;
}

/** The server lists an agent's latest conversations only. */
const SESSIONS_SHOWN = 20;

const SESSION_BUCKET_ORDER: SessionBucket[] = ['today', 'yesterday', 'week', 'older'];

/** Right-hand rail (RTL): company identity, the company's agents, and the active agent's sessions. */
export const Sidebar: React.FC<SidebarProps> = ({
  user,
  branding,
  serverUrl,
  agents,
  activeAgentId,
  agentsError,
  agentsLoading,
  runningIds,
  sessions,
  activeSessionId,
  sessionsLoading,
  onSelectAgent,
  onNewSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onOpenSettings,
  onLogout,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  const companyName = branding?.name || user.companyName || 'MaxP';
  const logo = resolveLogoUrl(branding?.logo, serverUrl);
  const q = query.trim().toLowerCase();

  const visibleAgents = useMemo(() => {
    if (!q) return agents;
    return agents.filter(
      (agent) =>
        agent.name.toLowerCase().includes(q) ||
        agentPresentation(agent).label.toLowerCase().includes(q) ||
        (agent.description || '').toLowerCase().includes(q),
    );
  }, [agents, q]);

  const visibleSessions = useMemo(() => {
    if (!q) return sessions;
    return sessions.filter((s) => s.title.toLowerCase().includes(q) || s.preview.toLowerCase().includes(q));
  }, [sessions, q]);

  const grouped = useMemo(() => {
    const map = new Map<SessionBucket, UnifiedChatSession[]>();
    for (const session of visibleSessions) {
      const bucket = sessionBucket(session.updatedAt);
      map.set(bucket, [...(map.get(bucket) || []), session]);
    }
    return SESSION_BUCKET_ORDER.map((bucket) => ({ bucket, items: map.get(bucket) || [] })).filter(
      (group) => group.items.length > 0,
    );
  }, [visibleSessions]);

  return (
    <aside className="flex min-h-0 w-72 shrink-0 flex-col border-e border-border/70 bg-surface">
      {/* Company identity, exactly like the platform dashboard */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 px-3">
        <CompanyMark name={companyName} logo={logo} className="size-6" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold leading-tight text-foreground" title={companyName}>
            {companyName}
          </p>
          <p className="truncate text-[10px] leading-tight text-muted-foreground">{user.name}</p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="الإعدادات"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground active:scale-95"
        >
          <Settings className="size-4" />
        </button>
      </div>

      <div className="shrink-0 space-y-2 border-b border-border/70 p-2">
        <button
          type="button"
          onClick={onNewSession}
          disabled={!activeAgentId}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-petrol text-xs font-semibold text-on-petrol transition-colors cursor-pointer hover:bg-petrol-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="size-3.5" />
          محادثة جديدة
        </button>
        <div className="flex h-7 items-center gap-2 rounded-md border border-border/70 bg-surface-subtle px-2">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث في الوكلاء والمحادثات"
            aria-label="بحث"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto" aria-label="الوكلاء والمحادثات">
        <section className="px-2 pt-2">
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
            className="flex w-full items-center justify-between px-1 py-1 text-[10px] font-semibold text-muted-foreground cursor-pointer"
          >
            <span>الوكلاء</span>
            <span className="font-mono tabular-nums">{agents.length}</span>
          </button>
          {agentsError && (
            <p role="alert" className="px-1 py-1 text-[11px] text-destructive">
              {agentsError}
            </p>
          )}
          {!agentsError && !agentsLoading && agents.length === 0 && (
            <p className="px-1 py-1 text-[11px] text-muted-foreground">لا يوجد وكلاء مفعّلون لشركتك.</p>
          )}
          {!collapsed && (
            <ul className="space-y-0.5">
              {visibleAgents.map((agent) => {
                const { label, icon: Icon } = agentPresentation(agent);
                const active = agent.id === activeAgentId;
                return (
                  <li key={agent.id}>
                    <button
                      type="button"
                      onClick={() => onSelectAgent(agent)}
                      aria-current={active ? 'true' : undefined}
                      title={agent.description || undefined}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors cursor-pointer active:scale-[0.99]',
                        active ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted/70',
                      )}
                    >
                      <span
                        className={cn(
                          'inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-border/70',
                          active ? 'bg-card text-primary' : 'bg-surface-subtle text-muted-foreground',
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{agent.name}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">{label}</span>
                      </span>
                      {runningIds.includes(agent.id) && (
                        <Loader2 role="img" aria-label="يعمل الآن" className="size-3.5 shrink-0 animate-spin text-primary" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="border-t border-border/70 px-2 pt-2">
          <div className="flex items-center justify-between px-1 py-1 text-[10px] font-semibold text-muted-foreground">
            <span>{sessions.length >= SESSIONS_SHOWN ? `آخر ${SESSIONS_SHOWN} محادثة` : 'المحادثات'}</span>
            <span className="font-mono tabular-nums">{sessions.length}</span>
          </div>
          {sessionsLoading ? (
            <p className="px-2 py-3 text-[11px] text-muted-foreground">جارٍ التحميل…</p>
          ) : visibleSessions.length === 0 ? (
            <p className="px-2 py-3 text-[11px] text-muted-foreground">
              {q ? 'لا نتائج مطابقة.' : 'لا محادثات بعد لهذا الوكيل.'}
            </p>
          ) : (
            grouped.map((group) => (
              <div key={group.bucket} className="pb-1">
                <p className="px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {SESSION_BUCKET_LABELS[group.bucket]}
                </p>
                <SessionList
                  variant="sidebar"
                  sessions={group.items}
                  activeId={activeSessionId}
                  onSelect={onSelectSession}
                  onRename={onRenameSession}
                  onDelete={onDeleteSession}
                />
              </div>
            ))
          )}
        </section>
      </nav>

      <div className="shrink-0 border-t border-border/70 p-2">
        <button
          type="button"
          onClick={onLogout}
          className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-[11px] text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-destructive"
        >
          <LogOut className="size-3.5" />
          تسجيل الخروج
        </button>
      </div>
    </aside>
  );
};
