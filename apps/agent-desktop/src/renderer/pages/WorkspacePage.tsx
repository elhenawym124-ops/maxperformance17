import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, AuthUser } from '@shared/contract';
import { ApprovalsCenter } from '@/components/approvals/ApprovalsCenter';
import { useApprovalsInbox } from '@/components/approvals/useApprovalsInbox';
import { relativeAr, SessionList } from '@/components/chat';
import { ReportsView } from '@/components/reports/ReportsView';
import { SchedulesView } from '@/components/schedules/SchedulesView';
import { AgentWorkspace } from '@/components/shell/AgentWorkspace';
import type { ChatSnapshot } from '@/components/shell/AgentWorkspace';
import { CommandPalette } from '@/components/shell/CommandPalette';
import type { PaletteItem } from '@/components/shell/CommandPalette';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { Sidebar } from '@/components/shell/Sidebar';
import type { View } from '@/components/shell/Sidebar';
import { TodayView } from '@/components/today/TodayView';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { usePins } from '@/lib/pins';
import type { AppState } from '@/hooks/useAppState';
import { useGrace } from '@/hooks/useGrace';
import { replyNotice, useRuns } from '@/hooks/useRuns';
import type { RunOutcome } from '@/hooks/useRuns';
import { useShortcuts } from '@/hooks/useShortcuts';

const lastAgentKey = ({ id, companyId }: AuthUser) => `agent-studio:last-agent:${id}:${companyId}`;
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
  const [activeAgentId, setActiveAgentId] = useState<string | null>(() => localStorage.getItem(lastAgentKey(user)));
  const [view, setView] = useState<View>('today');
  /** The kind of request picked on the Today screen. */
  const [reviewLabel, setReviewLabel] = useState<string>();
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [serverUp, setServerUp] = useState(true);
  const [chat, setChat] = useState<{ agentId: string; snapshot: ChatSnapshot } | null>(null);
  /** A conversation to open, or a question to start one with, once its agent is loaded. */
  const [wanted, setWanted] = useState<{ agentId: string; id?: string; ask?: string } | null>(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const pins = usePins(user.id);
  /** The others belong to agents of another company. */
  const shownPins = useMemo(() => pins.pins.filter((pin) => agents.some((agent) => agent.id === pin.agentId)), [agents, pins.pins]);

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

  const grace = useGrace();
  const inbox = useApprovalsInbox(agents, grace);

  const { companies, switchCompany } = app;
  const deciding = grace.ids.length > 0;
  /** A decision still counting down would be sent to the wrong company. */
  const goToCompany = useCallback(
    (companyId: string) => {
      if (deciding) toast.info('انتظر لحظات حتى يُنفَّذ قرارك الأخير، ثم بدّل الشركة');
      else void switchCompany(companyId);
    },
    [deciding, switchCompany],
  );

  const activeAgent = useMemo(
    () => agents.find((agent) => agent.id === activeAgentId) || agents[0] || null,
    [agents, activeAgentId],
  );
  const snapshot = chat && chat.agentId === activeAgent?.id ? chat.snapshot : null;

  const watchedRef = useRef<string | null>(null);
  watchedRef.current = view === 'chat' ? (activeAgent?.id ?? null) : null;
  const isWatching = useCallback((agentId: string) => watchedRef.current === agentId && document.hasFocus(), []);
  const runs = useRuns(isWatching);
  const { markSeen, onEnd } = runs;
  useEffect(() => {
    const seen = () => watchedRef.current && markSeen(watchedRef.current);
    seen();
    window.addEventListener('focus', seen);
    return () => window.removeEventListener('focus', seen);
  }, [activeAgent?.id, markSeen, view]);

  useEffect(() => {
    if (activeAgent) localStorage.setItem(lastAgentKey(user), activeAgent.id);
  }, [activeAgent, user]);

  useEffect(() => {
    if (!wanted || wanted.agentId !== activeAgent?.id || !snapshot?.historyReady) return;
    setWanted(null);
    if (wanted.id) void snapshot.openSession(wanted.id);
    else if (wanted.ask) snapshot.ask(wanted.ask);
  }, [activeAgent?.id, snapshot, wanted]);

  const openAgent = useCallback((agentId: string) => {
    setActiveAgentId(agentId);
    setView('chat');
  }, []);
  /** Starts a new conversation with this text ready to send. */
  const askAgent = useCallback(
    (agent: AgentRecord, text: string) => {
      openAgent(agent.id);
      setWanted({ agentId: agent.id, ask: text });
    },
    [openAgent],
  );
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  /** Files the reply, and says so wherever the user is looking. */
  const onRunEnd = useCallback(
    (agentId: string, asked: string, outcome: RunOutcome) => {
      onEnd(agentId, asked, outcome === 'failed');
      const agent = agentsRef.current.find((item) => item.id === agentId);
      if (outcome === 'quiet' || !agent || isWatching(agentId)) return;
      const notice = replyNotice(agentTitle(agent).name, asked, outcome === 'failed');
      if (document.hasFocus()) toast(notice.title, { description: notice.body, action: { label: 'فتح', onClick: () => openAgent(agentId) } });
      else void api.os.notify({ ...notice, clickPayload: { open: 'chat', agentId } });
    },
    [api, isWatching, onEnd, openAgent],
  );
  const { refresh } = inbox;
  const openApprovals = useCallback(
    (label?: string) => {
      setReviewLabel(label);
      setView('approvals');
      void refresh();
    },
    [refresh],
  );
  const newChat = useCallback(() => {
    setView('chat');
    snapshot?.newSession();
  }, [snapshot]);

  useEffect(
    () =>
      api.os.onNotificationClicked(({ open, agentId, sessionId, companyId }) => {
        if (open === 'updates') onOpenSettings();
        else if (open === 'company') goToCompany(String(companyId));
        else if (open === 'chat' && typeof agentId === 'string') {
          openAgent(agentId);
          if (typeof sessionId === 'string') setWanted({ agentId, id: sessionId });
        } else openApprovals();
      }),
    [api, goToCompany, openAgent, openApprovals, onOpenSettings],
  );

  useShortcuts({
    KeyK: () => onPaletteOpenChange(!paletteOpen),
    KeyN: newChat,
    Digit1: () => setView('today'),
    Digit2: () => openApprovals(),
    Digit3: () => setView('schedules'),
    Digit4: () => setView('reports'),
    KeyB: () => setCollapsed((value) => !value),
    Comma: onOpenSettings,
  });

  const onSnapshot = useCallback((agentId: string, next: ChatSnapshot) => setChat({ agentId, snapshot: next }), []);

  const paletteItems = useMemo<PaletteItem[]>(
    () => [
      { id: 'command:new-chat', group: 'أوامر', label: 'محادثة جديدة', hint: 'Ctrl N', keywords: 'new chat', run: newChat },
      { id: 'command:today', group: 'أوامر', label: 'اليوم', hint: 'Ctrl 1', keywords: 'today', run: () => setView('today') },
      { id: 'command:approvals', group: 'أوامر', label: 'الموافقات', hint: 'Ctrl 2', keywords: 'approvals', run: () => openApprovals() },
      { id: 'command:schedules', group: 'أوامر', label: 'المهام المجدولة', hint: 'Ctrl 3', keywords: 'schedules', run: () => setView('schedules') },
      { id: 'command:reports', group: 'أوامر', label: 'التقارير', hint: 'Ctrl 4', keywords: 'reports', run: () => setView('reports') },
      { id: 'command:settings', group: 'أوامر', label: 'الإعدادات', hint: 'Ctrl ,', keywords: 'settings', run: onOpenSettings },
      ...agents.map((agent) => {
        const { name, job } = agentTitle(agent);
        return {
          id: `agent:${agent.id}`,
          group: 'الوكلاء',
          label: name,
          hint: job,
          keywords: agent.description || '',
          run: () => openAgent(agent.id),
        };
      }),
      ...companies
        .filter((company) => company.id !== user.companyId)
        .map((company) => ({
          id: `company:${company.id}`,
          group: 'الشركات',
          label: company.name,
          hint: 'انتقال',
          keywords: 'company تبديل الشركة',
          run: () => goToCompany(company.id),
        })),
      ...(snapshot?.sessions ?? []).map((session) => ({
        id: `session:${session.id}`,
        group: 'المحادثات',
        label: session.title,
        hint: relativeAr(session.updatedAt),
        keywords: session.preview,
        run: () => {
          setView('chat');
          snapshot?.applySession(session);
        },
      })),
    ],
    [agents, companies, goToCompany, newChat, onOpenSettings, openAgent, openApprovals, snapshot, user.companyId],
  );

  return (
    <div className="flex h-full">
      <Sidebar
        view={view}
        user={user}
        branding={app.branding}
        companies={companies}
        onSwitchCompany={goToCompany}
        serverUrl={app.serverUrl}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        connectionProblem={!online ? 'غير متصل بالإنترنت' : serverUp ? null : 'الخادم لا يستجيب'}
        agents={agents}
        agentsError={agentsError}
        agentsLoading={agentsLoading}
        activeAgentId={activeAgent?.id ?? null}
        running={runs.running}
        unreadIds={runs.finished.map((run) => run.agentId)}
        waitingIds={inbox.waitingIds}
        pendingApprovals={inbox.cases.length}
        pins={shownPins}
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
        onSelectAgent={(agent) => openAgent(agent.id)}
        onOpenPin={(pin) => {
          openAgent(pin.agentId);
          setWanted(pin);
        }}
        onNewSession={newChat}
        onOpenSearch={() => onPaletteOpenChange(true)}
        onOpenToday={() => setView('today')}
        onOpenApprovals={() => openApprovals()}
        onOpenSchedules={() => setView('schedules')}
        onOpenReports={() => setView('reports')}
        onOpenSettings={onOpenSettings}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
        {activeAgent && !agentsLoading ? (
          <>
            {view === 'today' && (
              <TodayView
                agents={agents}
                waiting={inbox.cases}
                running={runs.running}
                finished={runs.finished}
                onReview={openApprovals}
                onOpenAgent={openAgent}
                onOpenSchedules={() => setView('schedules')}
              />
            )}
            {view === 'approvals' && (
              <ApprovalsCenter
                agents={agents}
                waiting={inbox.cases}
                missing={inbox.missing}
                busyIds={grace.ids}
                initialLabel={reviewLabel}
                onDecide={inbox.decide}
                onAsk={askAgent}
              />
            )}
            {view === 'schedules' && <SchedulesView agents={agents} onAsk={askAgent} />}
            {view === 'reports' && <ReportsView agents={agents} serverUrl={app.serverUrl} />}
            {agents
              .filter((agent) => agent.id === activeAgent.id || runs.running.some((run) => run.agentId === agent.id))
              .map((agent) => (
                <ErrorBoundary key={agent.id}>
                  <AgentWorkspace
                    agent={agent}
                    userId={user.id}
                    active={agent.id === activeAgent.id}
                    visible={view === 'chat' && agent.id === activeAgent.id}
                    grace={grace}
                    approvalsOpen={approvalsOpen}
                    onApprovalsOpenChange={setApprovalsOpen}
                    onSnapshot={onSnapshot}
                    onRunStart={runs.onStart}
                    onRunStep={runs.onStep}
                    onRunEnd={onRunEnd}
                  />
                </ErrorBoundary>
              ))}
          </>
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
