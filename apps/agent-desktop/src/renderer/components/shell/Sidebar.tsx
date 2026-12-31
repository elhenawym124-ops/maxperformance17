import React, { useMemo, useRef, useState } from 'react';
import { AppWindow, ChevronDown, Eye, MessageSquarePlus, RotateCw, Search, UserPlus, X } from 'lucide-react';
import type { AgentRecord, AuthUser, CompanyBranding, CompanyOption, RecentChat, SidebarDensity } from '@shared/contract';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { agentTitle, initialOf } from '@/lib/agentPresentation';
import type { PinnedChat } from '@/lib/pins';
import type { Run } from '@/hooks/useRuns';
import { AgentRow } from './AgentRow';
import { CompanyMenu } from './CompanyMenu';
import { PinnedChats, RecentChats } from './RecentChats';
import { UsageStatsCard } from './UsageStatsCard';

export type View =
  | 'today'
  | 'approvals'
  | 'schedules'
  | 'reports'
  | 'team'
  | 'library'
  | 'knowledge'
  | 'activity'
  | 'settings'
  | 'chat'
  | 'agent-hub';

export interface SidebarProps {
  view: View;
  user: AuthUser;
  branding: CompanyBranding | null;
  companies: CompanyOption[];
  onSwitchCompany: (companyId: string) => void;
  serverUrl: string;
  collapsed: boolean;
  onCollapse?: () => void;
  density?: SidebarDensity;
  width?: number;
  onWidthChange?: (width: number) => void;
  connectionProblem: string | null;
  updateVersion?: string;
  onInstallUpdate: () => void;
  agents: AgentRecord[];
  agentsError: string | null;
  agentsLoading: boolean;
  activeAgentId: string | null;
  pinnedAgentIds?: string[];
  onTogglePinAgent?: (agentId: string) => void;
  hiddenAgentIds?: string[];
  onToggleHiddenAgent?: (agentId: string) => void;
  running: Run[];
  waitingIds: string[];
  unreadIds: string[];
  pins: PinnedChat[];
  recent: RecentChat[] | null;
  activeSessionId: string | null;
  onSelectAgent: (agent: AgentRecord) => void;
  onOpenAgentHub?: (agent: AgentRecord) => void;
  onOpenSplitAgent?: (agent: AgentRecord) => void;
  onOpenAgentInNewWindow?: (agent: AgentRecord) => void;
  onOpenNewWindow?: () => void;
  onOpenChat: (chat: { agentId: string; id: string }) => void;
  onNewSession: (agentId?: string) => void;
  onOpenSearch: () => void;
  onAddAgent?: () => void;
  onRefreshAgents?: () => void;
}

const LIST_KEY = 'agent-studio:sidebar-list';
const MIN_WIDTH = 228;
const COLLAPSE_THRESHOLD = 164;
const MAX_WIDTH = 380;
const DEFAULT_WIDTH = 276;

const HEADER_ICON =
  'instant-hover inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground cursor-pointer hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';

/**
 * v4.0 Unified Nested Sidebar:
 * - Clean header with inline search toggle (swaps into the New Chat row with zero layout jump).
 * - Nested agent cards showing each agent's 3 most recent conversations inline.
 * - Drag-to-collapse sash (pulling below 164px folds sidebar cleanly without losing saved width).
 * - Sticky bottom "الوكلاء المخفيون" disclosure outside the scroll viewport.
 */
export const Sidebar: React.FC<SidebarProps> = ({
  view,
  user,
  branding,
  companies,
  onSwitchCompany,
  serverUrl,
  collapsed,
  onCollapse,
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
  pinnedAgentIds = [],
  onTogglePinAgent,
  hiddenAgentIds = [],
  onToggleHiddenAgent,
  running,
  waitingIds,
  unreadIds,
  pins,
  recent,
  activeSessionId,
  onSelectAgent,
  onOpenAgentHub,
  onOpenSplitAgent,
  onOpenAgentInNewWindow,
  onOpenNewWindow,
  onOpenChat,
  onNewSession,
  onOpenSearch,
  onAddAgent,
  onRefreshAgents,
}) => {
  const [listMode, setListMode] = useState<'team' | 'chats'>(() =>
    localStorage.getItem(LIST_KEY) === 'chats' ? 'chats' : 'team',
  );
  const pickListMode = (next: 'team' | 'chats') => {
    setListMode(next);
    localStorage.setItem(LIST_KEY, next);
  };
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const filterInputRef = useRef<HTMLInputElement>(null);

  const query = filterQuery.trim().toLowerCase();
  const hasChats = recent !== null;
  const showAllChatsList = listMode === 'chats' && hasChats && !query;
  const currentId = view === 'chat' ? activeSessionId : null;
  const companyName = branding?.name || user.companyName || 'MaxP';
  const clampedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width || DEFAULT_WIDTH));

  const chatsByAgent = useMemo(() => {
    const map = new Map<string, RecentChat[]>();
    for (const chat of recent ?? []) {
      const arr = map.get(chat.agentId) ?? [];
      arr.push(chat);
      map.set(chat.agentId, arr);
    }
    return map;
  }, [recent]);

  const hiddenSet = useMemo(() => new Set(hiddenAgentIds), [hiddenAgentIds]);
  const pinnedOrder = useMemo(() => new Map(pinnedAgentIds.map((id, i) => [id, i])), [pinnedAgentIds]);

  const sortPinnedFirst = (list: AgentRecord[]) => {
    if (pinnedOrder.size === 0) return list;
    return [...list].sort((a, b) => {
      const pa = pinnedOrder.get(a.id);
      const pb = pinnedOrder.get(b.id);
      if (pa !== undefined && pb !== undefined) return pa - pb;
      if (pa !== undefined) return -1;
      if (pb !== undefined) return 1;
      return 0;
    });
  };

  const visibleAgents = useMemo(() => {
    const base = query ? agents : agents.filter((a) => !hiddenSet.has(a.id));
    const filtered = !query
      ? base
      : base.filter((a) => {
          const { name, job } = agentTitle(a);
          if (name.toLowerCase().includes(query) || job.toLowerCase().includes(query)) return true;
          return (chatsByAgent.get(a.id) ?? []).some(
            (c) => c.title.toLowerCase().includes(query) || c.preview.toLowerCase().includes(query),
          );
        });
    return sortPinnedFirst(filtered);
  }, [agents, chatsByAgent, hiddenSet, pinnedOrder, query]);

  const hiddenAgents = useMemo(() => agents.filter((a) => hiddenSet.has(a.id)), [agents, hiddenSet]);
  const hiddenNeedsAttention = useMemo(
    () => hiddenAgents.some((a) => waitingIds.includes(a.id) || unreadIds.includes(a.id) || running.some((r) => r.agentId === a.id)),
    [hiddenAgents, running, unreadIds, waitingIds],
  );

  const matchedRecent = useMemo(() => {
    if (!query || !recent) return [];
    return recent.filter(
      (c) =>
        agents.some((a) => a.id === c.agentId) &&
        (c.title.toLowerCase().includes(query) || c.preview.toLowerCase().includes(query)),
    );
  }, [agents, query, recent]);

  const toggleFilter = () => {
    setFilterOpen((prev) => {
      const next = !prev;
      if (next) requestAnimationFrame(() => filterInputRef.current?.focus());
      else setFilterQuery('');
      return next;
    });
  };

  const startResize = (event: React.MouseEvent) => {
    if (!onWidthChange) return;
    event.preventDefault();
    const startX = event.clientX;
    const startW = clampedWidth;
    let collapsedByDrag = false;
    const onMove = (e: MouseEvent) => {
      // RTL: drawer sits on the right; dragging left increases width, dragging right shrinks it.
      const raw = Math.round(startW + (startX - e.clientX));
      if (onCollapse && raw < COLLAPSE_THRESHOLD) {
        if (!collapsedByDrag) {
          collapsedByDrag = true;
          onCollapse();
        }
        return;
      }
      collapsedByDrag = false;
      onWidthChange(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, raw)));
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
      <aside className="flex min-h-0 w-[56px] shrink-0 flex-col border-e border-border/60 bg-frame-sidebar">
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
          <Tip label="بحث سريع" shortcut="Ctrl K" side="end">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="بحث"
              className="instant-hover inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground cursor-pointer hover:bg-surface-hover hover:text-foreground"
            >
              <Search className="size-4" />
            </button>
          </Tip>
          <Tip label="محادثة جديدة" shortcut="Ctrl N" side="end">
            <button
              type="button"
              onClick={() => onNewSession()}
              disabled={!activeAgentId}
              aria-label="محادثة جديدة"
              className="instant-hover inline-flex size-8 items-center justify-center rounded-lg bg-petrol text-on-petrol cursor-pointer hover:bg-petrol-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MessageSquarePlus className="size-4" />
            </button>
          </Tip>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3 pt-1">
          <section aria-label="الوكلاء">
            <ul className="space-y-0.5">
              {sortPinnedFirst(agents.filter((a) => !hiddenSet.has(a.id))).map((agent) => (
                  <li key={agent.id}>
                    <AgentRow
                      agent={agent}
                      collapsed
                      density={density}
                      pinned={pinnedOrder.has(agent.id)}
                      active={view === 'chat' && agent.id === activeAgentId}
                      last={chatsByAgent.get(agent.id)?.[0]}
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

  return (
    <aside
      style={{ width: `${clampedWidth}px` }}
      className="relative flex min-h-0 shrink-0 flex-col border-e border-border/60 bg-frame-sidebar"
    >
      <div className="app-drag flex h-11 shrink-0 items-center gap-1.5 px-3">
        <div className="min-w-0 flex-1">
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
        <div className="app-no-drag flex shrink-0 items-center gap-0.5">
          {onOpenNewWindow && (
            <Tip label="فتح نافذة مستقلة جديدة" shortcut="Ctrl Shift N" side="bottom">
              <button
                type="button"
                onClick={onOpenNewWindow}
                aria-label="فتح نافذة جديدة"
                className={HEADER_ICON}
              >
                <AppWindow className="size-3.5" />
              </button>
            </Tip>
          )}
          <Tip label={filterOpen ? 'إغلاق التصفية' : 'تصفية القائمة'} side="bottom">
            <button
              type="button"
              onClick={toggleFilter}
              aria-label="تصفية القائمة"
              aria-expanded={filterOpen}
              className={cn(HEADER_ICON, filterOpen && 'bg-surface-hover text-foreground')}
            >
              <Search className="size-3.5" />
            </button>
          </Tip>
          <Tip label="تحديث الوكلاء" side="bottom">
            <button
              type="button"
              onClick={onRefreshAgents}
              disabled={agentsLoading || !onRefreshAgents}
              aria-label="تحديث"
              className={HEADER_ICON}
            >
              <RotateCw className={cn('size-3.5', agentsLoading && 'animate-spin')} />
            </button>
          </Tip>
        </div>
      </div>

      {/* Single fixed-height action slot: New Chat slab swaps cleanly in-place with inline search (zero layout shift). */}
      <div className="flex shrink-0 items-center gap-1.5 px-2.5 pb-2.5">
        {filterOpen ? (
          <div className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-petrol/40 bg-frame-stage px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={filterInputRef}
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (filterQuery) setFilterQuery('');
                  else setFilterOpen(false);
                }
              }}
              placeholder="ابحث في الوكلاء والمحادثات…"
              aria-label="تصفية الوكلاء والمحادثات"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={toggleFilter}
              aria-label="إغلاق البحث"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNewSession()}
              disabled={!activeAgentId}
              aria-label="محادثة جديدة"
              className="instant-hover flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border/70 bg-frame-stage px-3 text-[13px] font-medium text-foreground shadow-2xs cursor-pointer hover:border-petrol/35 hover:bg-surface-hover/50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <MessageSquarePlus className="size-4 shrink-0 text-petrol" />
              <span className="min-w-0 flex-1 truncate text-start">محادثة جديدة</span>
              <kbd
                dir="ltr"
                className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
              >
                Ctrl N
              </kbd>
            </button>
            <Tip label="إضافة وكيل جديد" side="bottom">
              <button
                type="button"
                onClick={onAddAgent}
                disabled={!onAddAgent}
                aria-label="إضافة وكيل"
                className="instant-hover inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-petrol text-on-petrol cursor-pointer hover:bg-petrol-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <UserPlus className="size-4" />
              </button>
            </Tip>
          </>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {!query && <PinnedChats pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />}

        <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
          {hasChats ? (
            <div
              role="tablist"
              aria-label="القائمة"
              className="inline-flex items-center rounded-lg bg-surface-hover/70 p-0.5 text-[11.5px]"
            >
              {(['team', 'chats'] as const).map((key) => {
                const selected = (key === 'chats') === showAllChatsList;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => pickListMode(key)}
                    className={cn(
                      'instant-hover rounded-md px-2 py-0.5 cursor-pointer',
                      selected
                        ? 'bg-frame-stage font-semibold text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {key === 'team' ? 'الفريق' : 'المحادثات'}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="px-1 text-[11.5px] font-semibold text-muted-foreground">الفريق</span>
          )}
          <span className="rounded-md bg-petrol-tint px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-petrol">
            {visibleAgents.length}
          </span>
        </div>

        {showAllChatsList ? (
          <RecentChats chats={recent ?? []} pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />
        ) : (
          <section aria-label="الوكلاء">
            {agentsError && (
              <p role="alert" className="px-2 py-1 text-[13px] text-destructive">
                {agentsError}
              </p>
            )}
            {!agentsError && !agentsLoading && visibleAgents.length === 0 && (
              <p className="px-2 py-2 text-[12.5px] text-muted-foreground">
                {query ? 'لا توجد نتائج مطابقة.' : 'لا يوجد وكلاء مفعّلون لشركتك.'}
              </p>
            )}
            <ul className="space-y-1">
              {visibleAgents.map((agent) => {
                const agentChats = chatsByAgent.get(agent.id) ?? [];
                const filteredChats = query
                  ? agentChats.filter(
                      (c) => c.title.toLowerCase().includes(query) || c.preview.toLowerCase().includes(query),
                    )
                  : agentChats;
                return (
                  <li key={agent.id}>
                    <AgentRow
                      agent={agent}
                      collapsed={false}
                      density={density}
                      pinned={pinnedOrder.has(agent.id)}
                      active={(view === 'chat' || view === 'agent-hub') && agent.id === activeAgentId}
                      last={agentChats[0]}
                      chats={filteredChats}
                      activeSessionId={currentId}
                      run={running.find((run) => run.agentId === agent.id)}
                      unread={unreadIds.includes(agent.id)}
                      waiting={waitingIds.includes(agent.id)}
                      onSelect={() => onSelectAgent(agent)}
                      onOpenChat={onOpenChat}
                      onNewChatWithAgent={() => onNewSession(agent.id)}
                      onOpenSplitChat={onOpenSplitAgent ? () => onOpenSplitAgent(agent) : undefined}
                      onOpenInNewWindow={onOpenAgentInNewWindow ? () => onOpenAgentInNewWindow(agent) : undefined}
                      onOpenHub={onOpenAgentHub ? () => onOpenAgentHub(agent) : undefined}
                      onTogglePin={onTogglePinAgent ? () => onTogglePinAgent(agent.id) : undefined}
                      onHideAgent={onToggleHiddenAgent && !hiddenSet.has(agent.id) ? () => onToggleHiddenAgent(agent.id) : undefined}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {query && matchedRecent.length > 0 && (
          <div className="mt-3">
            <RecentChats chats={matchedRecent} pins={pins} agents={agents} currentId={currentId} onOpen={onOpenChat} />
          </div>
        )}
      </div>

      {/* Hidden agents disclosure stays anchored OUTSIDE the main list scroll viewport (Hermes DESIGN.md). */}
      {hiddenAgents.length > 0 && onToggleHiddenAgent && (
        <div className="shrink-0 border-t border-border/60 bg-frame-sidebar px-2 py-1.5">
          <button
            type="button"
            onClick={() => setHiddenOpen((v) => !v)}
            aria-expanded={hiddenOpen}
            className="instant-hover flex w-full items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <ChevronDown className={cn('size-3.5 transition-transform', !hiddenOpen && 'rotate-90')} />
            <span className="flex-1 text-start">الوكلاء المخفيون</span>
            {hiddenNeedsAttention && <span className="size-2 rounded-full bg-persimmon-ink" aria-label="يحتاج انتباهك" />}
            <span className="font-mono text-[11px] tabular-nums">{hiddenAgents.length}</span>
          </button>
          {hiddenOpen && (
            <ul className="mt-1 max-h-36 space-y-0.5 overflow-y-auto px-1">
              {hiddenAgents.map((agent) => {
                const { name } = agentTitle(agent);
                return (
                  <li key={agent.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[12.5px] hover:bg-surface-hover">
                    <button
                      type="button"
                      onClick={() => onSelectAgent(agent)}
                      className="min-w-0 flex-1 truncate text-start text-foreground cursor-pointer"
                    >
                      {name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleHiddenAgent(agent.id)}
                      aria-label={`إظهار ${name}`}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-petrol hover:bg-petrol-tint cursor-pointer"
                    >
                      <Eye className="size-3" />
                      إظهار
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {updateVersion && (
        <div className="flex shrink-0 items-center gap-2 border-t border-border/60 py-1.5 pe-2 ps-3.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-foreground">الإصدار {updateVersion} جاهز</span>
          <button
            type="button"
            onClick={onInstallUpdate}
            className="instant-hover h-7 rounded-md px-2 font-semibold text-petrol cursor-pointer hover:bg-petrol-tint"
          >
            تثبيت
          </button>
        </div>
      )}

      <UsageStatsCard serverUrl={serverUrl} companyId={user.companyId} />

      <div className="flex shrink-0 items-center gap-2.5 border-t border-border/60 p-2">
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-petrol-tint-2 text-[12px] font-semibold text-petrol"
        >
          {initialOf(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-medium text-foreground">{user.name}</p>
          {connectionProblem && (
            <p role="status" className="truncate text-[11.5px] text-destructive">
              {connectionProblem}
            </p>
          )}
        </div>
        <Tip label="البحث الشامل" shortcut="Ctrl K" side="top">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="بحث"
            className={HEADER_ICON}
          >
            <Search className="size-3.5" />
          </button>
        </Tip>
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
