import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, AuthUser, CrashRecoveryInfo } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { AgentHubView } from '@/components/agents/AgentHubView';
import { ApprovalsCenter } from '@/components/approvals/ApprovalsCenter';
import type { DecisionSection } from '@/components/approvals/ApprovalsCenter';
import { useDecisionExtras } from '@/components/approvals/DecisionQueues';
import { useApprovalsInbox } from '@/components/approvals/useApprovalsInbox';
import { relativeAr, SessionList } from '@/components/chat';
import { KnowledgeMapView } from '@/components/knowledge/KnowledgeMapView';
import { LibraryView } from '@/components/library/LibraryView';
import { ReportsView } from '@/components/reports/ReportsView';
import { countUnreadRoutines } from '@/components/schedules/RoutinesInbox';
import { SchedulesView } from '@/components/schedules/SchedulesView';
import { ActivityView } from '@/components/activity/ActivityView';
import { CreateAgentDialog } from '@/components/team/CreateAgentDialog';
import { TeamRoomView } from '@/components/team/TeamRoomView';
import { AgentWorkspace } from '@/components/shell/AgentWorkspace';
import type { ChatSnapshot } from '@/components/shell/AgentWorkspace';
import { ChatTabs } from '@/components/shell/ChatTabs';
import { CommandPalette } from '@/components/shell/CommandPalette';
import type { PaletteItem } from '@/components/shell/CommandPalette';
import { CrashRecoveryBanner } from '@/components/shell/CrashRecoveryBanner';
import { GlobalEstopButton } from '@/components/shell/GlobalEstopButton';
import { NavigationRail } from '@/components/shell/NavigationRail';
import type { RailScreen } from '@/components/shell/NavigationRail';
import { NotificationsTray } from '@/components/shell/NotificationsTray';
import { SessionImportDialog } from '@/components/shell/SessionImportDialog';
import { SplitPane } from '@/components/shell/SplitPane';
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
import { listLibraryArtifacts, subscribeLibrary } from '@/lib/libraryStore';
import { usePins } from '@/lib/pins';
import { recordDeletedSession } from '@/lib/skillsGuardClient';
import { playCompletionChime } from '@/lib/sound';
import type { AppState } from '@/hooks/useAppState';
import { useGrace } from '@/hooks/useGrace';
import { useNotifications } from '@/hooks/useNotifications';
import { replyNotice, useRuns } from '@/hooks/useRuns';
import type { RunOutcome } from '@/hooks/useRuns';
import { useRecent } from '@/hooks/useRecent';
import { useShortcuts } from '@/hooks/useShortcuts';
import { isTab, useTabs } from '@/hooks/useTabs';
import type { ChatTab } from '@/hooks/useTabs';
import type { UpdaterState } from '@/hooks/useUpdater';

type SplitTarget = { kind: 'screen'; screen: RailScreen } | { kind: 'agent'; agentId: string };

const SPLIT_LABELS: Record<RailScreen, string> = {
  today: 'اليوم',
  approvals: 'الموافقات',
  schedules: 'المهام المجدولة',
  reports: 'التقارير',
  team: 'غرفة الفريق',
  library: 'المكتبة',
  knowledge: 'خريطة المعرفة',
  activity: 'النشاط',
};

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
  onOpenPersonalize?: () => void;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  app,
  paletteOpen,
  onPaletteOpenChange,
  updater,
  onOpenWhatsNew,
  onOpenPersonalize,
}) => {
  const updateVersion = updater.stage === 'downloaded' ? updater.version : undefined;
  const user = app.user as AuthUser;
  const api = bridge();
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsLoadKey, setAgentsLoadKey] = useState(0);
  const initialUrlAgent = useMemo(() => new URLSearchParams(window.location.search).get('agentId'), []);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(
    () => initialUrlAgent || localStorage.getItem(lastAgentKey(user)),
  );
  const [view, setView] = useState<View>(() => (initialUrlAgent ? 'chat' : 'today'));
  const [teamMounted, setTeamMounted] = useState(false);
  const [teamRunning, setTeamRunning] = useState(false);
  const viewRef = useRef<View>(view);
  viewRef.current = view;
  useEffect(() => {
    if (view === 'team') setTeamMounted(true);
  }, [view]);
  const [splitTarget, setSplitTarget] = useState<SplitTarget | null>(null);
  const [hubAgentId, setHubAgentId] = useState<string | null>(null);
  const [crashInfo, setCrashInfo] = useState<CrashRecoveryInfo | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => app.settings?.sidebarWidth ?? 272);
  const scopeKey = `${user.id}:${user.companyId}`;
  const layoutMode = app.settings?.layoutMode ?? 'pro';
  const sidebarDensity = app.settings?.sidebarDensity ?? 'default';
  const railExpanded = Boolean(app.settings?.railExpanded);
  const pinnedAgentIds = app.settings?.pinnedAgentIds ?? [];
  const togglePinnedAgent = useCallback(
    (agentId: string) => {
      const next = pinnedAgentIds.includes(agentId)
        ? pinnedAgentIds.filter((id) => id !== agentId)
        : [agentId, ...pinnedAgentIds];
      void app.updateSettings?.({ pinnedAgentIds: next });
    },
    [app, pinnedAgentIds],
  );
  const hiddenAgentIds = app.settings?.hiddenAgentIds ?? [];
  const toggleHiddenAgent = useCallback(
    (agentId: string) => {
      const next = hiddenAgentIds.includes(agentId)
        ? hiddenAgentIds.filter((id) => id !== agentId)
        : [...hiddenAgentIds, agentId];
      void app.updateSettings?.({ hiddenAgentIds: next });
    },
    [app, hiddenAgentIds],
  );
  const recentAutoAnalyzedRef = useRef<Map<string, number>>(new Map());
  const notifications = useNotifications(scopeKey);
  const [libraryCount, setLibraryCount] = useState(() => listLibraryArtifacts(scopeKey).length);
  const [unreadRoutines, setUnreadRoutines] = useState(0);
  const [hiddenDeletes, setHiddenDeletes] = useState<string[]>([]);
  const lastUndoDeleteRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setLibraryCount(listLibraryArtifacts(scopeKey).length);
    return subscribeLibrary(() => setLibraryCount(listLibraryArtifacts(scopeKey).length));
  }, [scopeKey]);

  const refreshUnreadRoutines = useCallback(() => {
    if (!api.schedules?.list) return;
    void api.schedules
      .list()
      .then((res) => {
        if (res.success) setUnreadRoutines(countUnreadRoutines(res.schedules, scopeKey));
      })
      .catch(() => {});
  }, [api, scopeKey]);

  useEffect(() => {
    refreshUnreadRoutines();
  }, [refreshUnreadRoutines]);

  useEffect(() => {
    let alive = true;
    void api.app.getCrashState?.().then((res) => {
      if (alive && res?.success && res.crash?.hadCrash) setCrashInfo(res.crash);
    });
    const off = api.app.onCrashDetected?.((info) => setCrashInfo(info));
    return () => {
      alive = false;
      off?.();
    };
  }, [api]);

  useEffect(() => {
    const onUndoKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey && lastUndoDeleteRef.current) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        event.preventDefault();
        lastUndoDeleteRef.current();
      }
    };
    window.addEventListener('keydown', onUndoKey);
    return () => window.removeEventListener('keydown', onUndoKey);
  }, []);
  /** The kind of request picked on the Today screen. */
  const [reviewLabel, setReviewLabel] = useState<string>();
  const [decisionSection, setDecisionSection] = useState<DecisionSection>('approvals');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('account');
  const openSettings = useCallback((section?: SettingsSection) => {
    if (section) setSettingsSection(section);
    setView('settings');
  }, []);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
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
  const onAgentUpdated = useCallback((agentId: string, patch: Partial<AgentRecord>) => {
    setAgents((prev) => prev.map((a) => (a.id === agentId ? { ...a, ...patch } : a)));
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
  const openAgentHub = useCallback((agent: AgentRecord) => {
    setHubAgentId(agent.id);
    setActiveAgentId(agent.id);
    setView('agent-hub');
  }, []);
  const toggleSplit = useCallback((screen: RailScreen) => {
    setSplitTarget((prev) => (prev?.kind === 'screen' && prev.screen === screen ? null : { kind: 'screen', screen }));
  }, []);
  const openSplitAgent = useCallback((agent: AgentRecord) => {
    setView('chat');
    setSplitTarget((prev) => (prev?.kind === 'agent' && prev.agentId === agent.id ? null : { kind: 'agent', agentId: agent.id }));
  }, []);
  const openNewWindow = useCallback(
    (opts?: { agentId?: string; companyId?: string }) => {
      const open = window.electronAPI?.window?.openNew;
      if (!open) {
        toast.info('فتح النوافذ المتعددة متاح داخل تطبيق سطح المكتب');
        return;
      }
      void open(opts);
    },
    [],
  );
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
  const { push: pushNotification } = notifications;
  /** Files the reply, and says so wherever the user is looking. */
  const onRunEnd = useCallback(
    (agentId: string, asked: string, outcome: RunOutcome) => {
      onEnd(agentId, asked, outcome === 'failed');
      void refreshRecent();
      const agent = agentsRef.current.find((item) => item.id === agentId);
      if (outcome === 'quiet' || !agent || isWatching(agentId)) return;
      const notice = replyNotice(agentTitle(agent).name, asked, outcome === 'failed');
      pushNotification({
        title: notice.title,
        body: notice.body,
        kind: 'reply',
        clickPayload: { open: 'chat', agentId },
      });
      playCompletionChime(app.settings?.soundVolume ?? 40);
      if (document.hasFocus()) toast(notice.title, { description: notice.body, action: { label: 'فتح', onClick: () => openAgent(agentId) } });
      else void api.os.notify({ ...notice, clickPayload: { open: 'chat', agentId } });
    },
    [api, app.settings?.soundVolume, isWatching, onEnd, openAgent, pushNotification, refreshRecent],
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
  const newChat = useCallback(
    (agentId?: string) => {
      closedKeyRef.current = null;
      if (agentId && agentId !== activeAgent?.id) {
        setActiveAgentId(agentId);
        setView('chat');
        setWanted({ agentId, id: null });
        return;
      }
      setView('chat');
      snapshot?.newSession();
    },
    [activeAgent?.id, snapshot],
  );

  useEffect(
    () =>
      api.os.onNotificationClicked(({ open, agentId, sessionId, companyId }) => {
        if (open === 'updates') openSettings('updates');
        else if (open === 'team') setView('team');
        else if (open === 'company') goToCompany(String(companyId));
        else if (open === 'chat' && typeof agentId === 'string') {
          if (typeof sessionId === 'string') openChat({ agentId, id: sessionId });
          else openAgent(agentId);
        } else openApprovals();
      }),
    [api, goToCompany, openAgent, openApprovals, openChat, openSettings],
  );

  useEffect(() => {
    const onNewWindowShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.code === 'KeyN') {
        event.preventDefault();
        openNewWindow({ agentId: activeAgent?.id });
      }
    };
    window.addEventListener('keydown', onNewWindowShortcut);
    return () => window.removeEventListener('keydown', onNewWindowShortcut);
  }, [activeAgent?.id, openNewWindow]);

  // Folder Auto-Watcher: notify or auto-analyze with Omar (SUPER_ORCHESTRATOR) when a new merchant file drops into the local workspace folder.
  useEffect(() => {
    const off = window.electronAPI?.localWorkspace?.onFileAdded?.((file) => {
      const pickTarget = () =>
        agentsRef.current.find((a) => String(a.role || '').toUpperCase() === 'SUPER_ORCHESTRATOR') ??
        activeAgent ??
        agentsRef.current[0];

      const sendToTargetAgent = async () => {
        const target = pickTarget();
        if (!target) return;
        const res = await bridge().localWorkspace.readFile(file.relativePath);
        if (!res.success) {
          toast.error(res.error || 'تعذر قراءة الملف الجديد');
          return;
        }
        const prompt =
          res.kind === 'text'
            ? `ملف جديد وصل في مجلد العمل (${file.relativePath}) — حلّل الأرقام الرئيسية، اكتشف أي ملاحظات أو فرص سريعة، وقدّم توصيات عملية:\n\`\`\`\n${res.content.slice(0, 4000)}\n\`\`\``
            : `وصلت صورة جديدة في مجلد العمل (${file.relativePath}) — راجعها ولخّص أبرز ما فيها.`;
        askAgent(target, prompt);
      };

      const target = pickTarget();
      const targetName = target ? agentTitle(target).name : 'الوكيل';
      const autoAnalyze = Boolean(app.settings?.autoAnalyzeWorkspaceDrops);
      const ext = String(file.ext || '').toLowerCase();
      const autoReadable = ['.csv', '.xlsx', '.txt', '.md', '.json', '.png', '.jpg', '.jpeg', '.webp'].includes(ext);

      if (autoAnalyze && autoReadable && target) {
        const now = Date.now();
        const prev = recentAutoAnalyzedRef.current.get(file.relativePath) ?? 0;
        if (now - prev >= 10_000) {
          recentAutoAnalyzedRef.current.set(file.relativePath, now);
          pushNotification({
            title: `بدأ ${targetName} تحليل: ${file.name}`,
            body: 'تم التقاط الملف الجديد تلقائيًا من مجلد العمل',
            kind: 'system',
            clickPayload: { open: 'chat', agentId: target.id },
          });
          toast.success(`بدأ ${targetName} تحليل «${file.name}» تلقائيًا`);
          void sendToTargetAgent();
          return;
        }
      }

      pushNotification({
        title: `ملف جديد في مجلد العمل: ${file.name}`,
        body: `${Math.max(1, Math.round(file.size / 1024))} KB — جاهز للتحليل مع ${targetName}`,
        kind: 'system',
        clickPayload: { open: 'chat', agentId: target?.id },
      });
      toast(`ملف جديد في مجلد العمل: «${file.name}»`, {
        duration: 9000,
        action: { label: `تحليل مع ${targetName}`, onClick: () => void sendToTargetAgent() },
      });
    });
    return () => off?.();
  }, [activeAgent, app.settings?.autoAnalyzeWorkspaceDrops, askAgent, pushNotification]);

  useShortcuts({
    KeyK: () => onPaletteOpenChange(!paletteOpen),
    KeyN: newChat,
    Digit1: () => setView('today'),
    Digit2: () => openApprovals(),
    Digit3: () => setView('schedules'),
    Digit4: () => setView('reports'),
    Digit5: () => setView('team'),
    Digit6: () => setView('activity'),
    Digit7: () => setView('library'),
    Digit8: () => setView('knowledge'),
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
      { id: 'command:library', group: 'أوامر', label: 'المكتبة (المخرجات والملفات)', hint: 'Ctrl 7', keywords: 'library artifacts files tables video', run: () => setView('library') },
      { id: 'command:knowledge', group: 'أوامر', label: 'خريطة المعرفة والذاكرة', hint: 'Ctrl 8', keywords: 'knowledge memory starmap graph rules', run: () => setView('knowledge') },
      {
        id: 'command:split',
        group: 'أوامر',
        label: splitTarget ? 'إغلاق العرض المقسّم' : 'فتح العرض المقسّم',
        keywords: 'split view side by side',
        run: () => setSplitTarget((prev) => (prev ? null : { kind: 'screen', screen: 'approvals' })),
      },
      ...(agents.length >= 2
        ? [
            {
              id: 'command:dual-chat',
              group: 'أوامر',
              label: 'محادثة ثنائية لوكيلين جنبًا إلى جنب (Dual Chat)',
              keywords: 'dual chat split agents side by side',
              run: () => {
                const other = agents.find((a) => a.id !== activeAgent?.id) ?? agents[0];
                if (other) openSplitAgent(other);
              },
            },
          ]
        : []),
      {
        id: 'command:new-window',
        group: 'أوامر',
        label: 'فتح نافذة مستقلة جديدة',
        hint: 'Ctrl Shift N',
        keywords: 'new window multi window peer',
        run: () => openNewWindow({ agentId: activeAgent?.id }),
      },
      { id: 'command:activity', group: 'أوامر', label: 'نشاط الوكلاء على هذا الجهاز', hint: 'Ctrl 6', keywords: 'activity history log', run: () => setView('activity') },
      { id: 'command:memory', group: 'أوامر', label: 'الذاكرة والسياق وبروفايل التاجر', keywords: 'memory context profile forget ذاكرة سياق نسيان', run: () => openSettings('memory') },
      { id: 'command:vault', group: 'أوامر', label: 'خزنة الدخول الآمن ورموز 2FA', keywords: 'vault password login totp 2fa autofill خزنة دخول كلمات مرور', run: () => openSettings('vault') },
      { id: 'command:capabilities', group: 'أوامر', label: 'القدرات وأمان المهارات (Skills Guard)', keywords: 'capabilities skills guard audit security قدرات مهارات فحص أمان', run: () => openSettings('capabilities') },
      { id: 'command:backup', group: 'أوامر', label: 'النسخ الاحتياطي وتصدير حزم الوكلاء والمحذوفات', keywords: 'backup restore export import pack trash نسخ احتياطي تصدير استيراد محذوفات', run: () => openSettings('backup') },
      { id: 'command:usage', group: 'أوامر', label: 'الاستهلاك والميزانية وتنبيهات الرصيد', keywords: 'usage budget credits spend alert استهلاك ميزانية رصيد', run: () => openSettings('usage') },
      { id: 'command:webhooks', group: 'أوامر', label: 'استوديو الـ Webhooks الموقّعة (n8n / Shopify / Bosta)', keywords: 'webhooks hmac n8n make shopify bosta paymob ويب هوك ربط', run: () => openSettings('webhooks') },
      { id: 'command:import', group: 'أوامر', label: 'استيراد محادثة (ChatGPT / Claude / Markdown)', keywords: 'import chatgpt claude markdown json session استيراد محادثة', run: () => setImportOpen(true) },
      { id: 'command:voice', group: 'أوامر', label: 'إعدادات الصوت وقاموس الإملاء', keywords: 'voice stt tts dictation vocabulary صوت إملاء قاموس', run: () => openSettings('voice') },
      { id: 'command:doctor', group: 'أوامر', label: 'تشخيص النظام وفحص الصحة', keywords: 'doctor health diagnostics cdp ping تشخيص صحة فحص', run: () => openSettings('doctor') },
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
    [activeAgent?.id, agents, companies, goToCompany, newChat, openAgent, openApprovals, openChat, openCreateAgent, openNewWindow, openSettings, openSplitAgent, recent, refreshAgents, snapshot, splitTarget, user.companyId],
  );

  const conversations = (
    <SessionList
      sessions={(snapshot?.sessions ?? []).filter((s) => !hiddenDeletes.includes(s.id))}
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
        const deletedItem = (snapshot?.sessions ?? []).find((s) => s.id === id);
        setHiddenDeletes((prev) => (prev.includes(id) ? prev : [...prev, id]));
        let cancelled = false;
        const timer = window.setTimeout(() => {
          if (cancelled) return;
          lastUndoDeleteRef.current = null;
          void (async () => {
            if (deletedItem && activeAgent) {
              recordDeletedSession(scopeKey, {
                id: deletedItem.id,
                agentId: activeAgent.id,
                agentName: agentTitle(activeAgent).name,
                title: deletedItem.title,
                preview: deletedItem.preview,
              });
            }
            await snapshot?.deleteSession(id);
            pins.remove(id);
            if (activeAgent) dropTab({ agentId: activeAgent.id, id });
            setHiddenDeletes((prev) => prev.filter((item) => item !== id));
            void refreshRecent();
          })();
        }, 4500);
        const undo = () => {
          if (cancelled) return;
          cancelled = true;
          window.clearTimeout(timer);
          lastUndoDeleteRef.current = null;
          setHiddenDeletes((prev) => prev.filter((item) => item !== id));
          toast.info('تم التراجع عن حذف المحادثة');
        };
        lastUndoDeleteRef.current = undo;
        toast('سيُحذف سجل المحادثة خلال لحظات', {
          duration: 4500,
          action: { label: 'تراجع (Ctrl+Z)', onClick: undo },
        });
      }}
    />
  );

  const renderSecondaryScreen = (screen: RailScreen) => {
    if (screen === 'activity') return <ActivityView companies={companies} />;
    if (screen === 'library') return <LibraryView scope={scopeKey} serverUrl={app.serverUrl} onOpenChat={openChat} />;
    if (screen === 'knowledge') {
      return (
        <KnowledgeMapView
          companyName={app.branding?.name || user.companyName || 'MaxP'}
          agents={agents}
          onOpenAgent={openAgent}
          onOpenAgentHub={openAgentHub}
        />
      );
    }
    if (screen === 'reports') return <ReportsView agents={agents} serverUrl={app.serverUrl} />;
    if (screen === 'schedules') {
      return <SchedulesView agents={agents} onAsk={askAgent} scope={scopeKey} onInboxChanged={refreshUnreadRoutines} />;
    }
    if (screen === 'team') {
      return (
        <TeamRoomView
          key={`split:${user.companyId}`}
          agents={agents}
          onOpenApprovals={() => openApprovals()}
          onOpenAgent={(agentId) => openAgent(agentId)}
        />
      );
    }
    if (screen === 'approvals') {
      return (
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
      );
    }
    if (!activeAgent) return null;
    return (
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
        onOpenVault={() => openSettings('vault')}
        scope={scopeKey}
      />
    );
  };

  const hubAgent = agents.find((a) => a.id === hubAgentId) ?? activeAgent;

  const primaryContent = (
    <>
      {view === 'activity' && <ActivityView companies={companies} />}
      {view === 'library' && <LibraryView scope={scopeKey} serverUrl={app.serverUrl} onOpenChat={openChat} />}
      {view === 'knowledge' && (
        <KnowledgeMapView
          companyName={app.branding?.name || user.companyName || 'MaxP'}
          agents={agents}
          onOpenAgent={openAgent}
          onOpenAgentHub={openAgentHub}
        />
      )}
      {view === 'settings' && (
        <SettingsView
          app={app}
          updater={updater}
          section={settingsSection}
          onSectionChange={setSettingsSection}
          onOpenWhatsNew={onOpenWhatsNew}
          onOpenPersonalize={onOpenPersonalize}
        />
      )}
      {view === 'agent-hub' && hubAgent && (
        <AgentHubView
          agent={hubAgent}
          onStartChat={(id, prompt) => {
            openAgent(id);
            if (prompt) setWanted({ agentId: id, ask: prompt });
          }}
          onOpenSession={(id, sessionId) => openChat({ agentId: id, id: sessionId })}
          onOpenSplit={() => setSplitTarget({ kind: 'screen', screen: 'approvals' })}
          onOpenApprovals={() => openApprovals(undefined, 'learning')}
          onOpenSchedules={() => setView('schedules')}
          onAgentUpdated={(id, patch) => setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))}
        />
      )}
      {(teamMounted || view === 'team') && (
        <div className={view === 'team' ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'hidden'}>
          <TeamRoomView
            key={user.companyId}
            agents={agents}
            onOpenApprovals={() => openApprovals()}
            onOpenAgent={(agentId) => openAgent(agentId)}
            onRunningChange={setTeamRunning}
            onBackgroundComplete={(title, outcome) => {
              if (viewRef.current === 'team') return;
              const heading =
                outcome === 'failed'
                  ? 'غرفة الفريق: تعذر الإكمال'
                  : outcome === 'awaiting_approval'
                    ? 'غرفة الفريق: بانتظار اعتماد المسودات'
                    : outcome === 'awaiting_plan'
                      ? 'غرفة الفريق: الخطة جاهزة للمراجعة'
                      : 'غرفة الفريق: الخطة جاهزة';
              const body =
                outcome === 'failed'
                  ? `تعذر إكمال جولة «${title}»`
                  : outcome === 'awaiting_approval'
                    ? `توقفت جولة «${title}» مؤقتًا بانتظار اعتماد مسودات الموجة الحالية`
                    : outcome === 'awaiting_plan'
                      ? `راجع وعدّل خطة «${title}» قبل بدء التنفيذ`
                      : `انتهى الفريق من خطة «${title}»`;
              pushNotification({
                title: heading,
                body,
                kind: 'team',
                clickPayload: { open: 'team' },
              });
              playCompletionChime(app.settings?.soundVolume ?? 40);
              if (document.hasFocus()) {
                toast(heading, {
                  description: body,
                  action: { label: 'فتح', onClick: () => setView('team') },
                });
              } else {
                void api.os.notify({
                  title: heading,
                  body,
                  clickPayload: { open: 'team' },
                });
              }
            }}
          />
        </div>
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
              onOpenVault={() => openSettings('vault')}
              scope={scopeKey}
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
          {view === 'schedules' && (
            <SchedulesView agents={agents} onAsk={askAgent} scope={scopeKey} onInboxChanged={refreshUnreadRoutines} />
          )}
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
                  aboutOpen={aboutOpen}
                  onAboutOpenChange={setAboutOpen}
                  conversations={conversations}
                  companies={companies}
                  currentCompanyId={user.companyId}
                  onAgentSkillsUpdated={onAgentSkillsUpdated}
                  onAgentUpdated={onAgentUpdated}
                  onOpenSchedules={() => setView('schedules')}
                  onOpenSettings={(sec) => openSettings(sec)}
                  serverUrl={app.serverUrl}
                  libraryScope={scopeKey}
                  layoutMode={layoutMode}
                  enableSuggestions={app.settings?.promptSuggestions !== false}
                  enableRepeatOffers={app.settings?.repeatTaskOffers !== false}
                  onSnapshot={onSnapshot}
                  onRunStart={runs.onStart}
                  onRunStep={runs.onStep}
                  onRunEnd={onRunEnd}
                />
              </ErrorBoundary>
            ))}
        </>
      ) : view === 'activity' || view === 'settings' || view === 'library' || view === 'knowledge' || view === 'agent-hub' || view === 'team' ? null : (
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
      )}
    </>
  );

  return (
    <div className="workspace-shell-canvas flex h-full">
      <NavigationRail
        view={view}
        layoutMode={layoutMode}
        sidebarCollapsed={collapsed}
        onToggleSidebar={() => setCollapsed((value) => !value)}
        expanded={railExpanded}
        onToggleExpanded={() => void app.updateSettings?.({ railExpanded: !railExpanded })}
        pendingApprovals={inbox.cases.length + extras.questions.length}
        unreadRoutines={unreadRoutines}
        libraryCount={libraryCount}
        teamRunning={teamRunning}
        knowledgeCount={extras.pendingLearned.length + extras.questions.length + extras.conflicts.length}
        splitActive={splitTarget !== null}
        connectionProblem={!online ? 'غير متصل بالإنترنت' : serverUp ? null : 'الخادم لا يستجيب'}
        updateVersion={updateVersion}
        onInstallUpdate={updater.install}
        onOpenView={(next) => (next === 'approvals' ? openApprovals() : setView(next))}
        onOpenSplit={toggleSplit}
        onOpenSettings={() => openSettings()}
      />

      <div className="flex min-h-0 min-w-0 flex-1 py-1.5 pe-1.5">
        <div className="workspace-frame flex min-h-0 min-w-0 flex-1">
          <Sidebar
            view={view}
            user={user}
            branding={app.branding}
            companies={companies}
            onSwitchCompany={goToCompany}
            serverUrl={app.serverUrl}
            collapsed={collapsed}
            onCollapse={() => setCollapsed(true)}
            density={sidebarDensity}
            width={sidebarWidth}
            onWidthChange={(next) => {
              setSidebarWidth(next);
              void app.updateSettings?.({ sidebarWidth: next });
            }}
            connectionProblem={!online ? 'غير متصل بالإنترنت' : serverUp ? null : 'الخادم لا يستجيب'}
            agents={agents}
            agentsError={agentsError}
            agentsLoading={agentsLoading}
            activeAgentId={activeAgent?.id ?? null}
            pinnedAgentIds={pinnedAgentIds}
            onTogglePinAgent={togglePinnedAgent}
            hiddenAgentIds={hiddenAgentIds}
            onToggleHiddenAgent={toggleHiddenAgent}
            running={runs.running}
            unreadIds={runs.finished.map((run) => run.agentId)}
            waitingIds={inbox.waitingIds}
            pins={shownPins}
            recent={recent}
            updateVersion={updateVersion}
            onInstallUpdate={updater.install}
            activeSessionId={snapshot?.activeId ?? null}
            onSelectAgent={(agent) => openAgent(agent.id)}
            onOpenAgentHub={openAgentHub}
            onOpenSplitAgent={openSplitAgent}
            onOpenAgentInNewWindow={(agent) => openNewWindow({ agentId: agent.id })}
            onOpenNewWindow={() => openNewWindow({ agentId: activeAgent?.id })}
            onOpenChat={openChat}
            onNewSession={newChat}
            onOpenSearch={() => onPaletteOpenChange(true)}
            onAddAgent={openCreateAgent}
            onRefreshAgents={refreshAgents}
          />
          <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-frame-stage">
            <ShellHeader
              trailing={
                <div className="flex items-center gap-1.5 pe-1">
                  <GlobalEstopButton
                    onEngaged={() => {
                      if (activeAgent && snapshot?.activeId) {
                        void api.chat.stop(activeAgent.id, snapshot.activeId);
                      }
                    }}
                  />
                  <NotificationsTray
                    items={notifications.items}
                    unreadCount={notifications.unreadCount}
                    onSelect={(item) => {
                      notifications.markRead(item.id);
                      const p = item.clickPayload;
                      if (p?.open === 'chat' && typeof p.agentId === 'string') openAgent(p.agentId);
                      else if (p?.open === 'approvals') openApprovals();
                      else if (p?.open === 'schedules') setView('schedules');
                      else if (p?.open === 'team') setView('team');
                    }}
                    onMarkAllRead={notifications.markAllRead}
                    onClear={notifications.clear}
                  />
                </div>
              }
            >
              {shownTabs.length > 0 && (
                <ChatTabs
                  tabs={shownTabs}
                  agents={agents}
                  current={current}
                  runningIds={runs.running.map((run) => run.agentId)}
                  unreadIds={runs.finished.map((run) => run.agentId)}
                  onOpen={openChat}
                  onClose={closeTab}
                  onNew={() => newChat()}
                />
              )}
            </ShellHeader>

            {crashInfo?.hadCrash && (
              <CrashRecoveryBanner
                crash={crashInfo}
                onOpenLog={() => void api.app.showLog?.().then((r) => r && !r.success && toast.error(r.error))}
                onDismiss={() => {
                  setCrashInfo(null);
                  void api.app.dismissCrash?.();
                }}
              />
            )}

            {splitTarget ? (() => {
              const splitAgent =
                splitTarget.kind === 'agent' ? agents.find((a) => a.id === splitTarget.agentId) ?? null : null;
              const secondaryTitle =
                splitTarget.kind === 'agent'
                  ? splitAgent
                    ? `محادثة: ${agentTitle(splitAgent).name}`
                    : 'محادثة ثنائية'
                  : SPLIT_LABELS[splitTarget.screen];
              const secondaryBody =
                splitTarget.kind === 'agent' && splitAgent ? (
                  <ErrorBoundary key={`split-${splitAgent.id}`}>
                    <AgentWorkspace
                      agent={splitAgent}
                      userId={user.id}
                      active={false}
                      visible={true}
                      grace={grace}
                      approvalsOpen={false}
                      onApprovalsOpenChange={() => {}}
                      aboutOpen={false}
                      onAboutOpenChange={() => {}}
                      conversations={null}
                      companies={companies}
                      currentCompanyId={user.companyId}
                      onAgentSkillsUpdated={onAgentSkillsUpdated}
                      onAgentUpdated={onAgentUpdated}
                      onOpenSchedules={() => setView('schedules')}
                      onOpenSettings={(sec) => openSettings(sec)}
                      serverUrl={app.serverUrl}
                      libraryScope={scopeKey}
                      layoutMode={layoutMode}
                      enableSuggestions={app.settings?.promptSuggestions !== false}
                      enableRepeatOffers={app.settings?.repeatTaskOffers !== false}
                      onSnapshot={() => {}}
                      onRunStart={runs.onStart}
                      onRunStep={runs.onStep}
                      onRunEnd={onRunEnd}
                    />
                  </ErrorBoundary>
                ) : splitTarget.kind === 'screen' ? (
                  renderSecondaryScreen(splitTarget.screen)
                ) : null;

              return (
                <SplitPane
                  primary={primaryContent}
                  secondary={secondaryBody}
                  secondaryTitle={secondaryTitle}
                  headerExtra={
                    splitTarget.kind === 'agent' && agents.length > 1 ? (
                      <select
                        aria-label="اختيار الوكيل الثاني"
                        value={splitTarget.agentId}
                        onChange={(e) => setSplitTarget({ kind: 'agent', agentId: e.target.value })}
                        className="h-6 max-w-[140px] rounded-md border border-border/70 bg-frame-stage px-1.5 text-[11.5px] text-foreground outline-none cursor-pointer"
                      >
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {agentTitle(a).name}
                          </option>
                        ))}
                      </select>
                    ) : undefined
                  }
                  onSwap={() => {
                    if (splitTarget.kind === 'agent' && activeAgent) {
                      const prevPrimary = activeAgent.id;
                      setActiveAgentId(splitTarget.agentId);
                      setSplitTarget({ kind: 'agent', agentId: prevPrimary });
                      return;
                    }
                    if (
                      splitTarget.kind === 'screen' &&
                      view !== 'chat' &&
                      view !== 'settings' &&
                      view !== 'agent-hub'
                    ) {
                      const prev = view;
                      setView(splitTarget.screen);
                      setSplitTarget({ kind: 'screen', screen: prev });
                    }
                  }}
                  onClose={() => setSplitTarget(null)}
                />
              );
            })() : (
              primaryContent
            )}
          </main>
        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => onPaletteOpenChange(false)} items={paletteItems} onSearchRemote={searchRemote} />
      <CreateAgentDialog open={createOpen} onClose={closeCreateAgent} onCreated={onAgentCreated} />
      <SessionImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        agents={agents}
        defaultAgentId={activeAgent?.id}
        onContinueInChat={(id, prompt) => {
          openAgent(id);
          setWanted({ agentId: id, ask: prompt });
        }}
      />
    </div>
  );
};
