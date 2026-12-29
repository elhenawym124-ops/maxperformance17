import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, AuthUser } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { ApprovalsCenter } from '@/components/approvals/ApprovalsCenter';
import type { DecisionSection } from '@/components/approvals/ApprovalsCenter';
import { useDecisionExtras } from '@/components/approvals/DecisionQueues';
import { useApprovalsInbox } from '@/components/approvals/useApprovalsInbox';
import { relativeAr, SessionList } from '@/components/chat';
import { ReportsView } from '@/components/reports/ReportsView';
import { SchedulesView } from '@/components/schedules/SchedulesView';
import { ActivityView } from '@/components/activity/ActivityView';
import { CreateAgentDialog } from '@/components/team/CreateAgentDialog';
import { TeamRoomView } from '@/components/team/TeamRoomView';
import { AgentWorkspace } from '@/components/shell/AgentWorkspace';
import type { ChatSnapshot } from '@/components/shell/AgentWorkspace';
import { ChatTabs } from '@/components/shell/ChatTabs';
import { CommandPalette } from '@/components/shell/CommandPalette';
import type { PaletteItem } from '@/components/shell/CommandPalette';
import { SettingsView } from '@/components/settings/SettingsView';
import type { SettingsSection } from '@/components/settings/SettingsView';
import { ErrorBoundary } from '@/components/shell/ErrorBoundary';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { Sidebar } from '@/components/shell/Sidebar';
import type { View } from '@/components/shell/Sidebar';
import { TodayView } from '@/components/today/TodayView';
import { Button } from '@/components/ui/button';
import { setTeam } from '@/lib/agentFace';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { usePins } from '@/lib/pins';
import type { AppState } from '@/hooks/useAppState';
import { useGrace } from '@/hooks/useGrace';
import { replyNotice, useRuns } from '@/hooks/useRuns';
import type { RunOutcome } from '@/hooks/useRuns';
import { useRecent } from '@/hooks/useRecent';
import { useShortcuts } from '@/hooks/useShortcuts';
import { isTab, useTabs } from '@/hooks/useTabs';
import type { ChatTab } from '@/hooks/useTabs';
import type { UpdaterState } from '@/hooks/useUpdater';

const lastAgentKey = ({ id, companyId }: AuthUser) => `agent-studio:last-agent:${id}:${companyId}`;
const COLLAPSED_KEY = 'agent-studio:sidebar-collapsed';
const ABOUT_KEY = 'agent-studio:about-hidden';
const NEW_CHAT = 'محادثة جديدة';

export interface WorkspacePageProps {
  app: AppState;
  paletteOpen: boolean;
  onPaletteOpenChange: (open: boolean) => void;
  updater: UpdaterState;
  onOpenWhatsNew: () => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  app,
  paletteOpen,
  onPaletteOpenChange,
  updater,
  onOpenWhatsNew,
}) => {
  const updateVersion = updater.stage === 'downloaded' ? updater.version : undefined;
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
  const [decisionSection, setDecisionSection] = useState<DecisionSection>('approvals');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('account');
  const openSettings = useCallback((section?: SettingsSection) => {
    if (section) setSettingsSection(section);
    setView('settings');
  }, []);
  const [createOpen, setCreateOpen] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [serverUp, setServerUp] = useState(true);
  const [chat, setChat] = useState<{ agentId: string; snapshot: ChatSnapshot } | null>(null);
  /** A conversation to open, or a question to start one with, once its agent is loaded. */
  const [wanted, setWanted] = useState<{ agentId: string; id?: string | null; ask?: string; send?: string } | null>(null);
  const [aboutOpen, setAboutOpen] = useState(() => localStorage.getItem(ABOUT_KEY) !== '1');
  const { tabs, show: showTab, close: dropTab } = useTabs(`${user.id}:${user.companyId}`);
  const { chats: recent, refresh: refreshRecent } = useRecent();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const pins = usePins(user.id);
  /** The others belong to agents of another company. */
  const shownPins = useMemo(() => pins.pins.filter((pin) => agents.some((agent) => agent.id === pin.agentId)), [agents, pins.pins]);

  useEffect(() => localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : ''), [collapsed]);
  useEffect(() => localStorage.setItem(ABOUT_KEY, aboutOpen ? '' : '1'), [aboutOpen]);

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
    const shortcut = app.settings?.globalShortcut;
    if (!shortcut || app.shortcutActive !== false) return;
    const key = `agent-studio:shortcut-taken:${shortcut}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    toast.warning(`الاختصار ${shortcut} محجوز لبرنامج آخر`, {
      duration: 12_000,
      action: { label: 'تغييره', onClick: () => openSettings('general') },
    });
  }, [app.shortcutActive, app.settings?.globalShortcut, openSettings]);

  useEffect(() => {
    let alive = true;
    setAgentsLoading(true);
    void (async () => {
      const result = await api.agents.list().catch(() => ({ success: false as const, error: '' }));
      if (!alive) return;
      setTeam(result.success ? result.agents : []);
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
  const extras = useDecisionExtras();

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
  const switchAndAsk = useCallback(
    (companyId: string, prompt: string) => {
      if (deciding) {
        toast.info('انتظر لحظات حتى يُنفَّذ قرارك الأخير، ثم بدّل الشركة');
        return;
      }
      sessionStorage.setItem(`agent-studio:pending-ask:${companyId}`, prompt);
      void switchCompany(companyId);
    },
    [deciding, switchCompany],
  );
  const onAgentSkillsUpdated = useCallback((agentId: string, nextSkills: string[]) => {
    setAgents((prev) => prev.map((a) => (a.id === agentId ? { ...a, skills: nextSkills } : a)));
  }, []);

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

  // If the user jumped from another company's approval ("الانتقال وسؤال الوكيل"), open chat with that prompt.
  useEffect(() => {
    if (!activeAgent) return;
    const key = `agent-studio:pending-ask:${user.companyId}`;
    const pendingPrompt = sessionStorage.getItem(key);
    if (!pendingPrompt) return;
    sessionStorage.removeItem(key);
    setView('chat');
    setWanted({ agentId: activeAgent.id, ask: pendingPrompt });
  }, [activeAgent, user.companyId]);

  useEffect(() => {
    if (!wanted || wanted.agentId !== activeAgent?.id || !snapshot?.historyReady) return;
    setWanted(null);
    if (wanted.id) void snapshot.openSession(wanted.id);
    else if (wanted.send) snapshot.start(wanted.send);
    else if (wanted.ask) snapshot.ask(wanted.ask);
    else snapshot.newSession();
  }, [activeAgent?.id, snapshot, wanted]);

  /** The conversation on screen. */
  const current = useMemo<ChatTab | null>(() => {
    if (view !== 'chat' || !activeAgent || !snapshot?.historyReady || wanted) return null;
    const id = snapshot.activeId;
    return { agentId: activeAgent.id, id, title: snapshot.sessions.find((session) => session.id === id)?.title ?? NEW_CHAT };
  }, [activeAgent, snapshot, view, wanted]);
  const closedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!current) return;
    if (closedKeyRef.current === `${current.agentId}:${current.id ?? ''}`) return;
    showTab(current);
  }, [current, showTab]);
  const shownTabs = useMemo(() => tabs.filter((tab) => agents.some((agent) => agent.id === tab.agentId)), [agents, tabs]);

  const openAgent = useCallback((agentId: string) => {
    closedKeyRef.current = null;
    setActiveAgentId(agentId);
    setView('chat');
  }, []);
  const refreshAgents = useCallback(() => setAgentsLoadKey((key) => key + 1), []);
  const openCreateAgent = useCallback(() => setCreateOpen(true), []);
  const closeCreateAgent = useCallback(() => setCreateOpen(false), []);
  const onAgentCreated = useCallback(
    (agent: AgentRecord) => {
      setAgentsLoadKey((key) => key + 1);
      if (agent.id) openAgent(agent.id);
    },
    [openAgent],
  );
  const openChat = useCallback(
    ({ agentId, id }: { agentId: string; id: string | null }) => {
      openAgent(agentId);
      setWanted({ agentId, id });
    },
    [openAgent],
  );
  /** Closing the one on screen moves to its neighbour, or to Today after the last. */
  const closeTab = useCallback(
    (tab: Pick<ChatTab, 'agentId' | 'id'>) => {
      closedKeyRef.current = `${tab.agentId}:${tab.id ?? ''}`;
      dropTab(tab);
      if (!isTab(tab as ChatTab, current?.agentId, current?.id)) return;
      const index = shownTabs.findIndex((other) => isTab(other, tab.agentId, tab.id));
      const next = shownTabs[index + 1] ?? shownTabs[index - 1];
      if (next) openChat(next);
      else setView('today');
    },
    [current, dropTab, openChat, shownTabs],
  );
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
      void refreshRecent();
      const agent = agentsRef.current.find((item) => item.id === agentId);
      if (outcome === 'quiet' || !agent || isWatching(agentId)) return;
      const notice = replyNotice(agentTitle(agent).name, asked, outcome === 'failed');
      if (document.hasFocus()) toast(notice.title, { description: notice.body, action: { label: 'فتح', onClick: () => openAgent(agentId) } });
      else void api.os.notify({ ...notice, clickPayload: { open: 'chat', agentId } });
    },
    [api, isWatching, onEnd, openAgent, refreshRecent],
  );
  const { refresh } = inbox;
  const { refresh: refreshExtras } = extras;
  // The background check is some seconds away: the first screen should not open without them.
  useEffect(() => void refresh(), [refresh]);
  useEffect(() => {
    if (!api.control?.onRealtimeEvent) return;
    return api.control.onRealtimeEvent((evt) => {
      if (evt.type === 'agent:approval_created' || evt.type === 'agent:approval_decided') void refresh();
      if (evt.type === 'agent:knowledge_question_created') void refreshExtras();
    });
  }, [api, refresh, refreshExtras]);
  const openApprovals = useCallback(
    (label?: string, section: DecisionSection = 'approvals') => {
      setReviewLabel(label);
      setDecisionSection(section);
      setView('approvals');
      void refresh();
      void refreshExtras();
    },
    [refresh, refreshExtras],
  );
  const searchRemote = useCallback(
    async (query: string): Promise<PaletteItem[]> => {
      if (!api.search?.chats) return [];
      const res = await api.search.chats(query).catch(() => ({ success: false as const, error: '' }));
      if (!res.success) return [];
      return res.chats
        .filter((item) => agentsRef.current.length === 0 || agentsRef.current.some((agent) => agent.id === item.agentId))
        .map((item) => ({
          id: `session:${item.id}`,
          group: 'داخل المحادثات',
          icon: <AgentFace agent={agentsRef.current.find((a) => a.id === item.agentId) ?? { id: item.agentId }} size={24} />,
          label: item.title,
          hint: item.preview.slice(0, 70),
          keywords: item.preview,
          run: () => openChat(item),
        }));
    },
    [api, openChat],
  );
  const newChat = useCallback(() => {
    closedKeyRef.current = null;
    setView('chat');
    snapshot?.newSession();
  }, [snapshot]);

  useEffect(
    () =>
      api.os.onNotificationClicked(({ open, agentId, sessionId, companyId }) => {
        if (open === 'updates') openSettings('updates');
        else if (open === 'company') goToCompany(String(companyId));
        else if (open === 'chat' && typeof agentId === 'string') {
          if (typeof sessionId === 'string') openChat({ agentId, id: sessionId });
          else openAgent(agentId);
        } else openApprovals();
      }),
    [api, goToCompany, openAgent, openApprovals, openChat, openSettings],
  );

  useShortcuts({
    KeyK: () => onPaletteOpenChange(!paletteOpen),
    KeyN: newChat,
    Digit1: () => setView('today'),
    Digit2: () => openApprovals(),
    Digit3: () => setView('schedules'),
    Digit4: () => setView('reports'),
    Digit5: () => setView('team'),
    Digit6: () => setView('activity'),
    KeyB: () => setCollapsed((value) => !value),
    KeyI: () => setAboutOpen((value) => !value),
    KeyW: () => current && closeTab(current),
    Comma: () => openSettings(),
  });

  const onSnapshot = useCallback((agentId: string, next: ChatSnapshot) => setChat({ agentId, snapshot: next }), []);

  const paletteItems = useMemo<PaletteItem[]>(
    () => [
      { id: 'command:new-chat', group: 'أوامر', label: NEW_CHAT, hint: 'Ctrl N', keywords: 'new chat', run: newChat },
      { id: 'command:add-agent', group: 'أوامر', label: 'إضافة وكيل', keywords: 'add create agent', run: openCreateAgent },
      { id: 'command:refresh-agents', group: 'أوامر', label: 'تحديث الوكلاء', keywords: 'refresh reload agents', run: refreshAgents },
      { id: 'command:today', group: 'أوامر', label: 'اليوم', hint: 'Ctrl 1', keywords: 'today', run: () => setView('today') },
      { id: 'command:approvals', group: 'أوامر', label: 'الموافقات', hint: 'Ctrl 2', keywords: 'approvals', run: () => openApprovals() },
      { id: 'command:schedules', group: 'أوامر', label: 'المهام المجدولة', hint: 'Ctrl 3', keywords: 'schedules', run: () => setView('schedules') },
      { id: 'command:reports', group: 'أوامر', label: 'التقارير', hint: 'Ctrl 4', keywords: 'reports', run: () => setView('reports') },
      { id: 'command:team', group: 'أوامر', label: 'غرفة الفريق (المنسّق الجماعي)', hint: 'Ctrl 5', keywords: 'team orchestrate multi-agent', run: () => setView('team') },
      { id: 'command:activity', group: 'أوامر', label: 'نشاط الوكلاء على هذا الجهاز', hint: 'Ctrl 6', keywords: 'activity history log', run: () => setView('activity') },
      { id: 'command:connections', group: 'أوامر', label: 'الاتصالات والتكاملات (Google / MCP)', keywords: 'connections google sheets drive calendar email mcp', run: () => openSettings('connections') },
      { id: 'command:settings', group: 'أوامر', label: 'الإعدادات', hint: 'Ctrl ,', keywords: 'settings', run: () => openSettings() },
      ...agents.map((agent) => {
        const { name, job } = agentTitle(agent);
        return {
          id: `agent:${agent.id}`,
          group: 'الوكلاء',
          icon: <AgentFace agent={agent} size={24} />,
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
      ...(recent?.filter((chat) => agents.some((agent) => agent.id === chat.agentId)) ??
        (snapshot?.sessions ?? []).map((session) => ({ ...session, agentId: activeAgent?.id as string }))).map((chat) => ({
        id: `session:${chat.id}`,
        group: 'المحادثات',
        icon: <AgentFace agent={agents.find((agent) => agent.id === chat.agentId) ?? { id: chat.agentId }} size={24} />,
        label: chat.title,
        hint: relativeAr(chat.updatedAt),
        keywords: chat.preview,
        run: () => openChat(chat),
      })),
    ],
    [activeAgent?.id, agents, companies, goToCompany, newChat, openAgent, openApprovals, openChat, openCreateAgent, openSettings, recent, refreshAgents, snapshot, user.companyId],
  );

  const conversations = (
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
        void refreshRecent();
      }}
      onDelete={async (id) => {
        await snapshot?.deleteSession(id);
        pins.remove(id);
        if (activeAgent) dropTab({ agentId: activeAgent.id, id });
        void refreshRecent();
      }}
    />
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
        pendingApprovals={inbox.cases.length + extras.questions.length}
        pins={shownPins}
        recent={recent}
        updateVersion={updateVersion}
        onInstallUpdate={updater.install}
        activeSessionId={snapshot?.activeId ?? null}
        onSelectAgent={(agent) => openAgent(agent.id)}
        onOpenChat={openChat}
        onNewSession={newChat}
        onOpenSearch={() => onPaletteOpenChange(true)}
        onOpenView={(next) => (next === 'approvals' ? openApprovals() : setView(next))}
        onOpenSettings={() => openSettings()}
        onAddAgent={openCreateAgent}
        onRefreshAgents={refreshAgents}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
        <ShellHeader>
          {shownTabs.length > 0 && (
            <ChatTabs
              tabs={shownTabs}
              agents={agents}
              current={current}
              runningIds={runs.running.map((run) => run.agentId)}
              unreadIds={runs.finished.map((run) => run.agentId)}
              onOpen={openChat}
              onClose={closeTab}
              onNew={newChat}
            />
          )}
        </ShellHeader>
        {view === 'activity' && <ActivityView companies={companies} />}
        {view === 'settings' && (
          <SettingsView
            app={app}
            updater={updater}
            section={settingsSection}
            onSectionChange={setSettingsSection}
            onOpenWhatsNew={onOpenWhatsNew}
          />
        )}
        {activeAgent && !agentsLoading ? (
          <>
            {view === 'today' && (
              <TodayView
                agents={agents}
                agentId={activeAgent.id}
                recent={(recent ?? []).filter((chat) => agents.some((agent) => agent.id === chat.agentId)).slice(0, 4)}
                waiting={inbox.cases}
                questions={extras.questions}
                pendingLearned={extras.pendingLearned}
                conflicts={extras.conflicts}
                onAnswerQuestion={extras.answerQuestion}
                onOpenDecisionSection={(sec) => openApprovals(undefined, sec)}
                running={runs.running}
                finished={runs.finished}
                onReview={(label) => openApprovals(label, 'approvals')}
                onOpenAgent={openAgent}
                onOpenChat={openChat}
                onAsk={(agentId, send) => {
                  openAgent(agentId);
                  setWanted({ agentId, send });
                }}
                onOpenSchedules={() => setView('schedules')}
                onOpenTeam={() => setView('team')}
              />
            )}
            {view === 'approvals' && (
              <ApprovalsCenter
                agents={agents}
                waiting={inbox.cases}
                missing={inbox.missing}
                pendingProblem={inbox.problem}
                onRefreshPending={() => void refresh()}
                busyIds={grace.ids}
                initialLabel={reviewLabel}
                initialSection={decisionSection}
                questions={extras.questions}
                questionsMissing={extras.missingCompanies}
                pendingLearned={extras.pendingLearned}
                conflicts={extras.conflicts}
                auditFindings={extras.auditFindings}
                extrasLoading={extras.loading}
                onAnswerQuestion={extras.answerQuestion}
                onRejectQuestion={extras.rejectQuestion}
                onDecideLearned={extras.decideLearned}
                onResolveConflict={extras.resolveConflict}
                onDecide={inbox.decide}
                onAsk={askAgent}
                onSwitchAndAsk={switchAndAsk}
              />
            )}
            {view === 'schedules' && <SchedulesView agents={agents} onAsk={askAgent} />}
            {view === 'reports' && <ReportsView agents={agents} serverUrl={app.serverUrl} />}
            {view === 'team' && <TeamRoomView agents={agents} onOpenApprovals={() => openApprovals()} />}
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
                    aboutOpen={aboutOpen}
                    onAboutOpenChange={setAboutOpen}
                    conversations={conversations}
                    companies={companies}
                    currentCompanyId={user.companyId}
                    onAgentSkillsUpdated={onAgentSkillsUpdated}
                    onOpenSchedules={() => setView('schedules')}
                    onSnapshot={onSnapshot}
                    onRunStart={runs.onStart}
                    onRunStep={runs.onStep}
                    onRunEnd={onRunEnd}
                  />
                </ErrorBoundary>
              ))}
          </>
        ) : view === 'activity' || view === 'settings' ? null : (
          <>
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

      <CommandPalette open={paletteOpen} onClose={() => onPaletteOpenChange(false)} items={paletteItems} onSearchRemote={searchRemote} />
      <CreateAgentDialog open={createOpen} onClose={closeCreateAgent} onCreated={onAgentCreated} />
    </div>
  );
};
