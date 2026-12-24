import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentInstructions, AgentRecord, AuthUser } from '@shared/contract';
import { AgentChatPanel, approvalBelongsTo, relativeAr, useAgentChat } from '@/components/chat';
import type { AgentChatController, SessionListProps, UnifiedChatSession } from '@/components/chat';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import type { PaletteItem } from '@/components/shell/CommandPalette';
import { Sidebar } from '@/components/shell/Sidebar';
import { StatusBar } from '@/components/shell/StatusBar';
import { TitleBar } from '@/components/shell/TitleBar';
import { bridge, desktopTransport } from '@/lib/desktopTransport';
import type { ThemeMode } from '@/lib/theme';
import type { AppState } from '@/hooks/useAppState';

/** What the active agent's hook exposes to the shell (sessions rail and the command palette). */
interface ChatSnapshot {
  sessions: UnifiedChatSession[];
  activeId: string | null;
  historyReady: boolean;
  selectSession: (session: UnifiedChatSession) => void;
  newSession: () => void;
  renameSession: SessionListProps['onRename'];
  deleteSession: SessionListProps['onDelete'];
}

const lastAgentKey = (userId: string) => `agent-studio:last-agent:${userId}`;

/**
 * One agent = one hook instance, so switching agents never leaks the previous transcript.
 * It stays mounted, undrawn, while its agent is still working: the reply lands where it was asked.
 */
const AgentWorkspace: React.FC<{
  agent: AgentRecord;
  userId: string;
  active: boolean;
  onSnapshot: (snapshot: ChatSnapshot) => void;
  onRunningChange: (agentId: string, running: boolean) => void;
}> = ({ agent, userId, active, onSnapshot, onRunningChange }) => {
  const chat = useAgentChat({
    agentId: agent.id,
    agentName: agent.name,
    transport: desktopTransport,
    storagePrefix: `agent-studio:${userId}`,
  });

  const { sessions, activeId, historyReady, applySession, newSession, renameSession, deleteSession, reloadPending, sending } = chat;
  useEffect(() => onRunningChange(agent.id, sending), [agent.id, onRunningChange, sending]);

  // What an instruction edit would replace, read when such an edit is waiting.
  const [instructions, setInstructions] = useState<AgentInstructions>();
  const edits = chat.pending.filter((item) => item.tool === 'update_agent_instructions').map((item) => item.id).join();
  useEffect(() => {
    if (!edits) return;
    void bridge()
      .agents.instructions(agent.id)
      .then((result) => result.success && setInstructions(result.files));
  }, [agent.id, edits]);

  // An approval can be raised or decided anywhere (WhatsApp, the web): keep the cards current.
  useEffect(() => bridge().approvals.onChanged(() => void reloadPending()), [reloadPending]);

  // The parent stores a snapshot; keep its identity out of the deps so this never loops.
  const reportRef = useRef(onSnapshot);
  reportRef.current = onSnapshot;
  useEffect(() => {
    if (!active) return;
    reportRef.current({
      sessions,
      activeId,
      historyReady,
      selectSession: applySession,
      newSession,
      renameSession,
      deleteSession,
    });
  }, [active, sessions, activeId, historyReady, applySession, newSession, renameSession, deleteSession]);

  if (!active) return null;
  return (
    <AgentChatPanel
      chat={chat}
      agentName={agent.name}
      agentRole={agent.role}
      showHistory={false}
      currentInstructions={instructions}
    />
  );
};

export interface WorkspacePageProps {
  app: AppState;
  theme: ThemeMode;
  paletteOpen: boolean;
  onPaletteOpen: () => void;
  onPaletteClose: () => void;
  onOpenSettings: () => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  app,
  theme,
  paletteOpen,
  onPaletteOpen,
  onPaletteClose,
  onOpenSettings,
}) => {
  const user = app.user as AuthUser;
  const api = bridge();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsLoadKey, setAgentsLoadKey] = useState(0);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(() => localStorage.getItem(lastAgentKey(user.id)));
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [serverUp, setServerUp] = useState(true);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [snapshot, setSnapshot] = useState<ChatSnapshot | null>(null);

  useEffect(() => {
    const setFromNavigator = () => setOnline(navigator.onLine);
    window.addEventListener('online', setFromNavigator);
    window.addEventListener('offline', setFromNavigator);
    return () => {
      window.removeEventListener('online', setFromNavigator);
      window.removeEventListener('offline', setFromNavigator);
    };
  }, []);

  useEffect(() => api.app.onServerReachable(setServerUp), [api]);

  const onRunningChange = useCallback(
    (agentId: string, running: boolean) =>
      setRunningIds((prev) => (running ? [...prev.filter((id) => id !== agentId), agentId] : prev.filter((id) => id !== agentId))),
    [],
  );

  useEffect(() => {
    let alive = true;
    setAgentsLoading(true);
    void (async () => {
      try {
        const result = await api.agents.list();
        if (!alive) return;
        if (result.success) {
          setAgents(result.agents);
          setAgentsError(null);
        } else {
          setAgents([]);
          setAgentsError(result.error || 'تعذر جلب وكلاء الشركة');
        }
      } catch (err) {
        if (!alive) return;
        setAgents([]);
        setAgentsError(err instanceof Error ? err.message : 'تعذر جلب وكلاء الشركة');
      } finally {
        if (alive) setAgentsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [api, agentsLoadKey]);

  useEffect(() => api.approvals.onChanged((payload) => setPendingApprovals(payload.count)), [api]);

  const activeAgent = useMemo(
    () => agents.find((agent) => agent.id === activeAgentId) || agents[0] || null,
    [agents, activeAgentId],
  );

  useEffect(() => {
    if (activeAgent) localStorage.setItem(lastAgentKey(user.id), activeAgent.id);
  }, [activeAgent, user.id]);

  /** Each click moves to the next agent with a waiting approval; ones no agent owns are decided on the platform. */
  const openApprovals = useCallback(async () => {
    const result = await api.approvals.list('pending');
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    if (result.approvals.length === 0) {
      toast.info('لا توجد موافقات بانتظارك');
      return;
    }
    const waiting = agents.filter((agent) => result.approvals.some((row) => approvalBelongsTo(row, agent.id)));
    const ownerless = result.approvals.some((row) => !agents.some((agent) => approvalBelongsTo(row, agent.id)));
    const here = waiting.findIndex((agent) => agent.id === activeAgent?.id);
    if (waiting[here + 1]) setActiveAgentId(waiting[here + 1].id);
    else if (ownerless) void api.os.openExternal(`${app.serverUrl}/admin/agent-approvals`);
    else if (waiting.length > 1) setActiveAgentId(waiting[0].id);
    else toast.info('كل الموافقات المنتظرة معروضة في هذه المحادثة');
  }, [activeAgent, agents, api, app.serverUrl]);

  useEffect(
    () => api.os.onNotificationClicked((payload) => (payload.open === 'updates' ? onOpenSettings() : void openApprovals())),
    [api, openApprovals, onOpenSettings],
  );

  const onSnapshot = useCallback((next: ChatSnapshot) => setSnapshot(next), []);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      {
        id: 'command:new-chat',
        group: 'أوامر',
        label: 'محادثة جديدة',
        keywords: 'new chat',
        run: () => snapshot?.newSession(),
      },
      { id: 'command:settings', group: 'أوامر', label: 'الإعدادات', keywords: 'settings', run: onOpenSettings },
    ];
    for (const agent of agents) {
      items.push({
        id: `agent:${agent.id}`,
        group: 'الوكلاء',
        label: agent.name,
        hint: agent.role,
        keywords: agent.description || '',
        run: () => setActiveAgentId(agent.id),
      });
    }
    for (const session of snapshot?.sessions || []) {
      items.push({
        id: `session:${session.id}`,
        group: 'المحادثات',
        label: session.title,
        hint: relativeAr(session.updatedAt),
        keywords: session.preview,
        run: () => snapshot?.selectSession(session),
      });
    }
    return items;
  }, [agents, snapshot, onOpenSettings]);

  return (
    <div className="flex h-full flex-col">
      <TitleBar
        agentName={activeAgent?.name || null}
        pendingApprovals={pendingApprovals}
        theme={theme}
        onToggleTheme={() =>
          void app.updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSearch={onPaletteOpen}
        onOpenApprovals={() => void openApprovals()}
      />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          user={user}
          branding={app.branding}
          serverUrl={app.serverUrl}
          agents={agents}
          activeAgentId={activeAgent?.id ?? null}
          agentsError={agentsError}
          agentsLoading={agentsLoading}
          runningIds={runningIds}
          sessions={snapshot?.sessions || []}
          activeSessionId={snapshot?.activeId ?? null}
          sessionsLoading={!snapshot?.historyReady}
          onSelectAgent={(agent) => setActiveAgentId(agent.id)}
          onNewSession={() => snapshot?.newSession()}
          onSelectSession={(session) => snapshot?.selectSession(session)}
          onRenameSession={(sessionId, title) => snapshot?.renameSession(sessionId, title) ?? Promise.resolve()}
          onDeleteSession={(sessionId) => snapshot?.deleteSession(sessionId) ?? Promise.resolve()}
          onOpenSettings={onOpenSettings}
          onLogout={() => void app.logout()}
        />

        <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
          {agentsLoading ? (
            <p role="status" className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              جارٍ تحميل وكلاء شركتك…
            </p>
          ) : activeAgent ? (
            agents
              .filter((agent) => agent.id === activeAgent.id || runningIds.includes(agent.id))
              .map((agent) => (
                <ErrorBoundary key={agent.id}>
                  <AgentWorkspace
                    agent={agent}
                    userId={user.id}
                    active={agent.id === activeAgent.id}
                    onSnapshot={onSnapshot}
                    onRunningChange={onRunningChange}
                  />
                </ErrorBoundary>
              ))
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center" role="status">
              <span className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-card text-muted-foreground">
                <Bot className="size-5" />
              </span>
              <h2 className="text-sm font-semibold text-foreground">
                {agentsError ? 'تعذر تحميل الوكلاء' : 'لا يوجد وكلاء بعد'}
              </h2>
              <p className="max-w-sm text-xs text-muted-foreground">
                {agentsError ||
                  'فعّل أول وكيل لشركتك من المنصة، وسيظهر هنا خلال لحظات.'}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setAgentsLoadKey((key) => key + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground cursor-pointer transition-colors hover:bg-muted active:scale-[0.98]"
                >
                  إعادة المحاولة
                </button>
                <button
                  type="button"
                  onClick={() => void api.os.openExternal(app.serverUrl)}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-primary cursor-pointer transition-colors hover:bg-muted active:scale-[0.98]"
                >
                  <ExternalLink className="size-3.5" />
                  فتح المنصة
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      <StatusBar
        online={online}
        serverUp={serverUp}
        pendingApprovals={pendingApprovals}
        version={app.version}
        serverUrl={app.serverUrl}
      />

      <CommandPalette open={paletteOpen} onClose={onPaletteClose} items={paletteItems} />
    </div>
  );
};
