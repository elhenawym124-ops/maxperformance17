import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, ApprovalRecord, AuthUser } from '@shared/contract';
import { approvalBelongsTo, relativeAr, SessionList } from '@/components/chat';
import { AgentWorkspace } from '@/components/shell/AgentWorkspace';
import type { ChatSnapshot } from '@/components/shell/AgentWorkspace';
import { CommandPalette } from '@/components/shell/CommandPalette';
import type { PaletteItem } from '@/components/shell/CommandPalette';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { Sidebar } from '@/components/shell/Sidebar';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { usePins } from '@/lib/pins';
import type { AppState } from '@/hooks/useAppState';
import { useShortcuts } from '@/hooks/useShortcuts';

const lastAgentKey = (userId: string) => `agent-studio:last-agent:${userId}`;
const COLLAPSED_KEY = 'agent-studio:sidebar-collapsed';

export interface WorkspacePageProps {
  app: AppState;
  paletteOpen: boolean;
  onPaletteOpenChange: (open: boolean) => void;
  onOpenSettings: () => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({ app, paletteOpen, onPaletteOpenChange, onOpenSettings }) => {
  const user = app.user as AuthUser;
  const api = bridge();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsLoadKey, setAgentsLoadKey] = useState(0);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(() => localStorage.getItem(lastAgentKey(user.id)));
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [serverUp, setServerUp] = useState(true);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [chat, setChat] = useState<{ agentId: string; snapshot: ChatSnapshot } | null>(null);
  /** A pinned conversation waiting for its agent to open. */
  const [wanted, setWanted] = useState<{ agentId: string; id: string } | null>(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const pins = usePins(user.id);

  useEffect(() => localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : ''), [collapsed]);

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
      const result = await api.agents.list().catch(() => ({ success: false as const, error: '' }));
      if (!alive) return;
      setAgents(result.success ? result.agents : []);
      setAgentsError(result.success ? null : result.error || 'تعذر جلب وكلاء الشركة');
      setAgentsLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [api, agentsLoadKey]);

  useEffect(
    () =>
      api.approvals.onChanged((payload) => {
        setPendingApprovals(payload.count);
        if (payload.approvals) setApprovals(payload.approvals);
      }),
    [api],
  );
  const waitingIds = useMemo(
    () => agents.filter((agent) => approvals.some((row) => approvalBelongsTo(row, agent.id))).map((agent) => agent.id),
    [agents, approvals],
  );

  const activeAgent = useMemo(
    () => agents.find((agent) => agent.id === activeAgentId) || agents[0] || null,
    [agents, activeAgentId],
  );
  const snapshot = chat && chat.agentId === activeAgent?.id ? chat.snapshot : null;

  useEffect(() => {
    if (activeAgent) localStorage.setItem(lastAgentKey(user.id), activeAgent.id);
  }, [activeAgent, user.id]);

  useEffect(() => {
    if (!wanted || wanted.agentId !== activeAgent?.id || !snapshot?.historyReady) return;
    setWanted(null);
    void snapshot.openSession(wanted.id);
  }, [activeAgent?.id, snapshot, wanted]);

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
    // The open agent's own requests come first when they are not on screen yet.
    if (here >= 0 && !approvalsOpen) setApprovalsOpen(true);
    else if (waiting[here + 1]) {
      setActiveAgentId(waiting[here + 1].id);
      setApprovalsOpen(true);
    } else if (ownerless) void api.os.openExternal(`${app.serverUrl}/admin/agent-approvals`);
    else if (waiting.length > 1) setActiveAgentId(waiting[0].id);
    else toast.info('كل الموافقات المنتظرة معروضة أمامك');
  }, [activeAgent, agents, api, app.serverUrl, approvalsOpen]);

  useEffect(
    () => api.os.onNotificationClicked((payload) => (payload.open === 'updates' ? onOpenSettings() : void openApprovals())),
    [api, openApprovals, onOpenSettings],
  );

  useShortcuts({
    KeyK: () => onPaletteOpenChange(!paletteOpen),
    KeyN: () => snapshot?.newSession(),
    KeyB: () => setCollapsed((value) => !value),
    Comma: onOpenSettings,
  });

  const onSnapshot = useCallback((agentId: string, next: ChatSnapshot) => setChat({ agentId, snapshot: next }), []);

  const paletteItems = useMemo<PaletteItem[]>(
    () => [
      { id: 'command:new-chat', group: 'أوامر', label: 'محادثة جديدة', hint: 'Ctrl N', keywords: 'new chat', run: () => snapshot?.newSession() },
      { id: 'command:settings', group: 'أوامر', label: 'الإعدادات', hint: 'Ctrl ,', keywords: 'settings', run: onOpenSettings },
      ...agents.map((agent) => {
        const { name, job } = agentTitle(agent);
        return {
          id: `agent:${agent.id}`,
          group: 'الوكلاء',
          label: name,
          hint: job,
          keywords: agent.description || '',
          run: () => setActiveAgentId(agent.id),
        };
      }),
      ...(snapshot?.sessions ?? []).map((session) => ({
        id: `session:${session.id}`,
        group: 'المحادثات',
        label: session.title,
        hint: relativeAr(session.updatedAt),
        keywords: session.preview,
        run: () => snapshot?.applySession(session),
      })),
    ],
    [agents, snapshot, onOpenSettings],
  );

  return (
    <div className="flex h-full">
      <Sidebar
        user={user}
        branding={app.branding}
        serverUrl={app.serverUrl}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        connectionProblem={!online ? 'غير متصل بالإنترنت' : serverUp ? null : 'الخادم لا يستجيب'}
        agents={agents}
        agentsError={agentsError}
        agentsLoading={agentsLoading}
        activeAgentId={activeAgent?.id ?? null}
        runningIds={runningIds}
        waitingIds={waitingIds}
        pendingApprovals={pendingApprovals}
        pins={pins.pins}
        activeSessionId={snapshot?.activeId ?? null}
        conversations={
          <SessionList
            sessions={snapshot?.sessions ?? []}
            activeId={snapshot?.activeId ?? null}
            loading={!snapshot?.historyReady}
            pinnedIds={pins.pins.map((pin) => pin.id)}
            onSelect={(session) => snapshot?.applySession(session)}
            onTogglePin={(session) => activeAgent && pins.toggle({ agentId: activeAgent.id, id: session.id, title: session.title })}
            onRename={async (id, title) => {
              await snapshot?.renameSession(id, title);
              if (title.trim()) pins.rename(id, title.trim());
            }}
            onDelete={async (id) => {
              await snapshot?.deleteSession(id);
              pins.remove(id);
            }}
          />
        }
        onSelectAgent={(agent) => setActiveAgentId(agent.id)}
        onOpenPin={(pin) => {
          setActiveAgentId(pin.agentId);
          setWanted(pin);
        }}
        onNewSession={() => snapshot?.newSession()}
        onOpenSearch={() => onPaletteOpenChange(true)}
        onOpenApprovals={() => void openApprovals()}
        onOpenSettings={onOpenSettings}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
        {activeAgent && !agentsLoading ? (
          agents
            .filter((agent) => agent.id === activeAgent.id || runningIds.includes(agent.id))
            .map((agent) => (
              <ErrorBoundary key={agent.id}>
                <AgentWorkspace
                  agent={agent}
                  userId={user.id}
                  active={agent.id === activeAgent.id}
                  approvalsOpen={approvalsOpen}
                  onApprovalsOpenChange={setApprovalsOpen}
                  onSnapshot={onSnapshot}
                  onRunningChange={onRunningChange}
                />
              </ErrorBoundary>
            ))
        ) : (
          <>
            <ShellHeader />
            <div role="status" className="mx-auto w-full max-w-[740px] flex-1 px-5 pt-[14vh]">
              {agentsLoading ? (
                <p className="text-[15px] text-muted-foreground">جارٍ تحميل وكلاء شركتك…</p>
              ) : (
                <>
                  <h2 className="text-xl font-semibold text-foreground">{agentsError ? 'تعذر تحميل الوكلاء' : 'لا يوجد وكلاء بعد'}</h2>
                  <p className="mt-1.5 text-[15px] text-muted-foreground">
                    {agentsError || 'فعّل أول وكيل لشركتك من المنصة، وسيظهر هنا خلال لحظات.'}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button size="md" onClick={() => setAgentsLoadKey((key) => key + 1)}>
                      إعادة المحاولة
                    </Button>
                    <Button size="md" variant="outline" onClick={() => void api.os.openExternal(app.serverUrl)}>
                      <ExternalLink />
                      فتح المنصة
                    </Button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </main>

      <CommandPalette open={paletteOpen} onClose={() => onPaletteOpenChange(false)} items={paletteItems} />
    </div>
  );
};
