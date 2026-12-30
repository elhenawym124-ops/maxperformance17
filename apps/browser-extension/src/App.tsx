import React, { useCallback, useEffect, useState } from 'react';
import { Header } from './components/Header';
import { QuickActions } from './components/QuickActions';
import { ChatList } from './components/ChatList';
import { ChatInput } from './components/ChatInput';
import { LoginView } from './components/LoginView';
import { SettingsModal } from './components/SettingsModal';
import { BridgePanel } from './components/BridgePanel';
import { HistoryMenu } from './components/HistoryMenu';
import { bridgeRuntime, chromeStorage, getActiveTabContext, onActiveTabChanged } from './services/chrome';
import { BUILTIN_AGENTS, fetchCompanyAgents } from './services/api';
import { useAgentChat } from './hooks/useAgentChat';
import {
  BridgeRuntimeState,
  ExtensionAgent,
  ExtensionSettings,
  Shortcut,
  TabContext,
  UserSession,
} from './types/extension';

const EMPTY_BRIDGE: BridgeRuntimeState = {
  connected: false,
  killSwitchActive: false,
  lastHeartbeatAt: null,
  lastError: null,
  pairedNode: null,
  commandFeed: [],
};

const BOOT_SETTINGS: ExtensionSettings = {
  serverUrl: 'https://maxp.online',
  selectedAgentSlug: BUILTIN_AGENTS[0].slug,
  includeTabContextByDefault: true,
  agentSites: [],
  approvalMode: 'ask',
  agentActionsEnabled: true,
};

const pickAgent = (list: ExtensionAgent[], preferredSlug: string): ExtensionAgent =>
  list.find((a) => a.slug === preferredSlug) ||
  list.find((a) => a.slug === 'executive-assistant-agent' || a.role === 'EXECUTIVE_ASSISTANT') ||
  list[0];

export const App: React.FC = () => {
  const [session, setSession] = useState<UserSession | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [agents, setAgents] = useState<ExtensionAgent[]>(BUILTIN_AGENTS);
  const [currentAgent, setCurrentAgent] = useState<ExtensionAgent>(BUILTIN_AGENTS[0]);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [activeTab, setActiveTab] = useState<TabContext | null>(null);
  const [includeTabContext, setIncludeTabContext] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<'chat' | 'bridge'>('chat');
  const [bridgeState, setBridgeState] = useState<BridgeRuntimeState>(EMPTY_BRIDGE);

  const loadAgents = useCallback(async (serverUrl: string, preferredSlug: string) => {
    const live = await fetchCompanyAgents(serverUrl);
    if (live.length > 0) {
      setAgents(live);
      setCurrentAgent(pickAgent(live, preferredSlug));
      return;
    }
    setAgents(BUILTIN_AGENTS);
    setCurrentAgent(pickAgent(BUILTIN_AGENTS, preferredSlug));
  }, []);

  const handleLogout = useCallback(async () => {
    await chromeStorage.saveSession(null);
    setSession(null);
    setAgents(BUILTIN_AGENTS);
    setCurrentAgent((cur) => (cur.live ? BUILTIN_AGENTS[0] : cur));
    setIsSettingsOpen(false);
    setHistoryOpen(false);
  }, []);

  const chat = useAgentChat({
    session,
    currentAgent,
    settings: settings ?? BOOT_SETTINGS,
    activeTab,
    includeContext: includeTabContext,
    onUnauthorized: handleLogout,
    onAgentSitesChanged: (sites) => setSettings((prev) => (prev ? { ...prev, agentSites: sites } : prev)),
  });

  // Initialize storage, tab context & background bridge state
  useEffect(() => {
    const init = async () => {
      const [storedSettings, storedSession, tab, bState, storedShortcuts] = await Promise.all([
        chromeStorage.getSettings(),
        chromeStorage.getSession(),
        getActiveTabContext(),
        bridgeRuntime.getState(),
        chromeStorage.getShortcuts(),
      ]);

      setSettings(storedSettings);
      setSession(storedSession);
      setActiveTab(tab);
      setBridgeState(bState);
      setShortcuts(storedShortcuts);
      setIncludeTabContext(storedSettings.includeTabContextByDefault);
      setIsReady(true);

      if (storedSession?.token) {
        await loadAgents(storedSettings.serverUrl, storedSettings.selectedAgentSlug);
      }
    };

    void init();
    const unsubTab = onActiveTabChanged(setActiveTab);
    const unsubBridge = bridgeRuntime.onStateChange(setBridgeState);
    return () => {
      unsubTab();
      unsubBridge();
    };
  }, [loadAgents]);

  const handleLoginSuccess = useCallback(
    async (newSession: UserSession) => {
      setSession(newSession);
      if (settings) await loadAgents(settings.serverUrl, settings.selectedAgentSlug);
    },
    [loadAgents, settings]
  );

  const handleSelectAgent = useCallback(async (agent: ExtensionAgent) => {
    setCurrentAgent(agent);
    await chromeStorage.saveSettings({ selectedAgentSlug: agent.slug });
  }, []);

  const handleSaveSettings = useCallback(async (patch: Partial<ExtensionSettings>) => {
    await chromeStorage.saveSettings(patch);
    setSettings((prev) => ({ ...(prev ?? BOOT_SETTINGS), ...patch }));
    if (patch.selectedAgentSlug) {
      const found = agents.find((a) => a.slug === patch.selectedAgentSlug);
      if (found) setCurrentAgent(found);
    }
  }, [agents]);

  const handleSaveShortcuts = useCallback(async (next: Shortcut[]) => {
    setShortcuts(next);
    await chromeStorage.saveShortcuts(next);
  }, []);

  if (!isReady || !settings) {
    return (
      <div className="flex items-center justify-center h-full bg-background text-slate-400 text-xs font-mono">
        تحميل MaxP Copilot…
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background text-slate-100 relative overflow-hidden font-sans">
      {!session ? (
        <LoginView
          serverUrl={settings.serverUrl}
          onLoginSuccess={handleLoginSuccess}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      ) : (
        <>
          <Header
            currentAgent={currentAgent}
            isConnected={!!session}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSelectAgent={handleSelectAgent}
            availableAgents={agents}
            onNewChat={() => {
              setHistoryOpen(false);
              void chat.newChat();
            }}
            onToggleHistory={() => setHistoryOpen((v) => !v)}
            historyOpen={historyOpen}
          />
          {historyOpen && (
            <HistoryMenu
              sessions={chat.sessions}
              currentId={chat.sessionId}
              loading={chat.isLoadingHistory}
              onOpen={(id) => {
                setHistoryOpen(false);
                void chat.openSession(id);
              }}
              onNewChat={() => {
                setHistoryOpen(false);
                void chat.newChat();
              }}
            />
          )}

          {/* Mode Tabs: Copilot Chat | Multi-Browser Bridge */}
          <div className="flex items-center gap-1 px-3 py-1.5 bg-surface-highlight border-b border-white/10 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveView('chat')}
              className={`flex-1 py-1 rounded-md font-semibold transition-colors ${
                activeView === 'chat'
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              الشات الذكي
            </button>
            <button
              type="button"
              onClick={() => setActiveView('bridge')}
              className={`flex-1 py-1 rounded-md font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                activeView === 'bridge'
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  bridgeState.killSwitchActive
                    ? 'bg-rose-500'
                    : bridgeState.connected
                      ? 'bg-emerald-400'
                      : 'bg-slate-500'
                }`}
              />
              ربط المتصفح
            </button>
          </div>

          {activeView === 'bridge' ? (
            <BridgePanel activeTab={activeTab} bridgeState={bridgeState} onBridgeStateChange={setBridgeState} />
          ) : (
            <>
              <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {chat.messages.length === 0 ? (
                  <div className="flex-1 flex flex-col justify-between overflow-y-auto">
                    <QuickActions onSelectPrompt={(p) => chat.send(p)} activeTab={activeTab} agentPrompts={currentAgent.suggestedPrompts} />
                    <div className="p-3 text-center text-[10px] text-slate-500 font-mono">
                      {currentAgent.name} • {currentAgent.description}
                      {currentAgent.live ? '' : ' • وكيل افتراضي'}
                    </div>
                  </div>
                ) : (
                  <ChatList
                    messages={chat.messages}
                    isLoading={chat.isThinking}
                    busy={chat.isBusy}
                    onRetry={chat.retry}
                    onApprove={chat.approve}
                    onReject={chat.reject}
                    onAllowSite={chat.allowSite}
                  />
                )}
              </main>

              <ChatInput
                onSend={(text, _withCtx, shot) => chat.send(text, { attachScreenshot: Boolean(shot) })}
                onStop={chat.stop}
                isBusy={chat.isBusy}
                activeTab={activeTab}
                includeTabContext={includeTabContext}
                onToggleTabContext={() => setIncludeTabContext(!includeTabContext)}
                shortcuts={shortcuts}
                agentPrompts={currentAgent.suggestedPrompts}
              />
            </>
          )}
        </>
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        session={session}
        onLogout={handleLogout}
        availableAgents={agents}
        shortcuts={shortcuts}
        onSaveShortcuts={handleSaveShortcuts}
      />
    </div>
  );
};
