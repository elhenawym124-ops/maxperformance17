import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Star,
  MessageSquare,
  Search,
  X,
  Filter,
  BarChart3,
  ChevronDown,
  Check,
  Volume2,
  VolumeX,
  Bell,
  BellOff,
} from 'lucide-react';
import BulkActionsBar from '@/components/facebook-inbox/BulkActionsBar/BulkActionsBar';
import FilterPanel, {
  FilterState,
} from '@/components/facebook-inbox/FilterPanel/FilterPanel';
import ConversationItem from '@/components/facebook-inbox/ConversationList/ConversationItem';
import { CompanyScopeSelect } from '@/components/common/CompanyScopeSelect';
import type { WorkCompanies } from '@/hooks/useWorkCompanies';
import type { InboxConversation, InboxTab } from '@/types/inbox.types';
import type { TabCountsState } from '../types/facebookInboxTypes';

interface FacebookConversationSidebarProps {
  showSidebar: boolean;
  isCollapsedDesktop?: boolean;
  customWidth?: number | null;
  onResizeWidth?: (width: number | null) => void;
  work?: WorkCompanies;
  missingCompanies?: string[];
  showCompany?: boolean;
  activeTab?: InboxTab;
  onTabChange?: (tab: InboxTab) => void;
  tabCounts?: TabCountsState;
  onToggleFilters?: () => void;
  onShowStats?: () => void;
  verticalBadge?: { label: string; className?: string };
  soundEnabled?: boolean;
  notificationsEnabled?: boolean;
  onSoundToggle?: () => void;
  onNotificationsToggle?: () => void;
  selectedIds: Set<string>;
  clearSelection: () => void;
  onBulkMarkDone: () => void;
  onBulkAssign: () => void;
  onBulkTags: () => void;
  showFilters: boolean;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  onCloseFilters: () => void;
  onResetFilters: () => void;
  loading: boolean;
  error: string | null;
  conversations: InboxConversation[];
  filteredConversations: InboxConversation[];
  selectedConversation: InboxConversation | null;
  toggleSelection: (id: string) => void;
  onSelectConversation: (conversation: InboxConversation) => void;
  hasMoreConversations: boolean;
  onLoadMoreConversations: () => void;
  searchQuery?: string;
  onSearch?: (query: string) => void;
}

export const FacebookConversationSidebar: React.FC<FacebookConversationSidebarProps> = ({
  showSidebar,
  isCollapsedDesktop = false,
  customWidth = null,
  onResizeWidth,
  work,
  missingCompanies,
  showCompany,
  activeTab,
  onTabChange,
  tabCounts,
  onToggleFilters,
  onShowStats,
  verticalBadge,
  soundEnabled = true,
  notificationsEnabled = true,
  onSoundToggle,
  onNotificationsToggle,
  selectedIds,
  clearSelection,
  onBulkMarkDone,
  onBulkAssign,
  onBulkTags,
  showFilters,
  filters,
  setFilters,
  onCloseFilters,
  onResetFilters,
  loading,
  error,
  conversations,
  filteredConversations,
  selectedConversation,
  toggleSelection,
  onSelectConversation,
  hasMoreConversations,
  onLoadMoreConversations,
  searchQuery,
  onSearch,
}) => {
  const { t } = useTranslation();
  const [showMoreFolders, setShowMoreFolders] = useState(false);
  const moreFoldersRef = useRef<HTMLDivElement | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showMoreFolders) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (moreFoldersRef.current && !moreFoldersRef.current.contains(event.target as Node)) {
        setShowMoreFolders(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showMoreFolders]);

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onResizeWidth || !sidebarRef.current) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarRef.current.getBoundingClientRect().width;
    const isRtl =
      typeof document !== 'undefined' &&
      (document.documentElement.dir === 'rtl' || getComputedStyle(sidebarRef.current).direction === 'rtl');

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (moveEvent: PointerEvent) => {
      const delta = isRtl ? startX - moveEvent.clientX : moveEvent.clientX - startX;
      onResizeWidth(startWidth + delta);
    };
    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isAnyFilterActive = Boolean(
    filters.priorityOnly ||
      filters.unreadOnly ||
      filters.assignedTo !== 'all' ||
      filters.startDate ||
      filters.endDate ||
      (filters.windowStatus && filters.windowStatus !== 'all') ||
      filters.failedDeliveryOnly,
  );

  const hasPanelFilters = Boolean(
    filters.priorityOnly ||
      filters.unreadOnly ||
      filters.assignedTo !== 'all' ||
      filters.startDate ||
      filters.endDate,
  );

  const primaryTabs: Array<{ id: InboxTab; label: string; count: number; title?: string }> = tabCounts
    ? [
        { id: 'all', label: String(t('inbox.tabs.all', 'الكل')), count: tabCounts.all },
        {
          id: 'unreplied',
          label: String(t('inbox.tabs.unrepliedCompact', 'بلا رد')),
          title: String(t('inbox.tabs.unreplied', 'غير مردود عليها')),
          count: tabCounts.unreplied,
        },
        { id: 'done', label: String(t('inbox.tabs.done', 'منتهي')), count: tabCounts.done },
      ]
    : [];

  const secondaryTabs: Array<{ id: InboxTab; label: string; count: number; isPriority?: boolean }> = tabCounts
    ? [
        { id: 'main', label: String(t('inbox.tabs.main', 'رئيسي')), count: tabCounts.main },
        { id: 'general', label: String(t('inbox.tabs.general', 'عام')), count: tabCounts.general },
        { id: 'requests', label: String(t('inbox.tabs.requests', 'طلبات')), count: tabCounts.requests },
        { id: 'spam', label: String(t('inbox.tabs.spam', 'سبام')), count: tabCounts.spam },
        { id: 'priority', label: String(t('inbox.tabs.priority', 'الأولوية')), count: tabCounts.priority || 0, isPriority: true },
      ]
    : [];

  const activeSecondaryTab = secondaryTabs.find((tab) => tab.id === activeTab) || null;
  const secondaryTotalHighlight = secondaryTabs.reduce(
    (sum, tab) => sum + (tab.id === 'priority' ? tab.count : 0),
    0,
  );

  return (
    <div
      ref={sidebarRef}
      style={customWidth ? { width: `${customWidth}px` } : undefined}
      className={`
        ${showSidebar ? 'translate-x-0' : '-translate-x-full'}
        ${isCollapsedDesktop ? 'md:hidden!' : 'md:translate-x-0'}
        absolute md:relative
        inset-y-0 left-0
        w-full sm:w-[296px] md:w-[252px] xl:w-[272px] 2xl:w-[296px]
        shrink-0
        z-30
        business-inbox-column business-inbox-column--list flex flex-col
        bg-card/80 border-e border-border/50
        transition-transform duration-300 ease-in-out
      `}
    >
      {/* Bulk Actions Bar Overlay */}
      <BulkActionsBar
        selectedCount={selectedIds.size}
        onClearSelection={clearSelection}
        onMarkAsDone={onBulkMarkDone}
        onAssign={onBulkAssign}
        onAddTags={onBulkTags}
      />

      {/* Unified Inbox Sidebar Header: Company Scope + Search + Filter/Stats + 8 Folder Tabs */}
      {(onSearch || (work && work.mine.length > 0) || (onTabChange && tabCounts)) && (
        <div className="px-2 py-1.5 border-b border-border/50 bg-card space-y-1.5">
          {(work && work.mine.length > 0) && (
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <CompanyScopeSelect work={work} />
              </div>
              {verticalBadge?.label && (
                <span
                  className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                    verticalBadge.className ||
                    'bg-muted/60 text-muted-foreground border-border/50'
                  }`}
                >
                  {verticalBadge.label}
                </span>
              )}
            </div>
          )}

          {onSearch && (
            <div className="flex items-center gap-1">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery ?? ''}
                  onChange={(e) => onSearch(e.target.value)}
                  placeholder={String(t('inbox.searchPlaceholder', 'بحث في المحادثات...'))}
                  className="w-full h-7.5 bg-background border border-border/60 rounded-lg ps-8 pe-6 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => onSearch('')}
                    className="absolute end-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label={String(t('common.clear', 'مسح البحث'))}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>

              {onToggleFilters && (
                <button
                  type="button"
                  onClick={onToggleFilters}
                  aria-label={String(t('inbox.filters', 'الفلاتر'))}
                  title={String(t('inbox.filters', 'الفلاتر المتقدمة'))}
                  className={`relative inline-flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    hasPanelFilters || showFilters
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border/60 bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  {hasPanelFilters && (
                    <span className="absolute top-1 end-1 h-1.5 w-1.5 rounded-full bg-primary" />
                  )}
                </button>
              )}

              {onShowStats && (
                <button
                  type="button"
                  onClick={onShowStats}
                  aria-label={String(t('inbox.stats', 'الإحصائيات'))}
                  title={String(t('inbox.stats', 'إحصائيات الصندوق'))}
                  className="inline-flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Compact Folder Tabs: 3 Primary + Dropdown for remaining 5 folders (all 8 preserved) */}
          {onTabChange && tabCounts && (
            <div className="flex items-center justify-between gap-0.5 rounded-lg bg-muted/40 p-0.5">
              {primaryTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    title={tab.title || tab.label}
                    data-active={isActive ? 'true' : 'false'}
                    onClick={() => onTabChange(tab.id)}
                    className={`flex-auto inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {(tab.count > 0 || tab.id === 'all') && (
                      <span
                        className={`px-1 rounded text-[9.5px] font-mono tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Secondary Folders Popover (رئيسي / عام / طلبات / سبام / الأولوية) */}
              <div className="relative shrink-0" ref={moreFoldersRef}>
                <button
                  type="button"
                  onClick={() => setShowMoreFolders((prev) => !prev)}
                  data-active={activeSecondaryTab ? 'true' : 'false'}
                  aria-expanded={showMoreFolders}
                  aria-label="تصنيفات إضافية"
                  title="رئيسي، عام، طلبات، سبام، الأولوية"
                  className={`inline-flex items-center justify-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                    activeSecondaryTab
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
                  }`}
                >
                  {activeSecondaryTab ? (
                    <>
                      {activeSecondaryTab.isPriority && (
                        <Star className="w-3 h-3 fill-current shrink-0" />
                      )}
                      <span className="max-w-[52px] truncate">{activeSecondaryTab.label}</span>
                    </>
                  ) : (
                    <>
                      <span>المزيد</span>
                      {secondaryTotalHighlight > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                      )}
                    </>
                  )}
                  <ChevronDown
                    className={`w-3 h-3 shrink-0 transition-transform ${
                      showMoreFolders ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showMoreFolders && (
                  <div className="absolute top-full mt-1 end-0 z-50 w-44 rounded-xl border border-border/70 bg-popover p-1 shadow-xl">
                    {secondaryTabs.map((tab) => {
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            onTabChange(tab.id);
                            setShowMoreFolders(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-primary/10 text-primary font-semibold'
                              : 'text-foreground hover:bg-muted/60'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {tab.isPriority ? (
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                            ) : isActive ? (
                              <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                            ) : (
                              <span className="w-3.5 shrink-0" />
                            )}
                            <span className="truncate">{tab.label}</span>
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-muted-foreground">
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <FilterPanel
        isOpen={showFilters}
        filters={filters}
        onFilterChange={setFilters}
        onClose={onCloseFilters}
        onReset={onResetFilters}
      />

      {/* Quick Filters Bar + Global Inbox Alert Toggles */}
      <div className="px-2 py-1 border-b border-border/50 flex items-center justify-between gap-1 bg-muted/30">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 min-w-0">
          <button
            type="button"
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                unreadOnly: !prev.unreadOnly,
              }))
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] select-none flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
              filters.unreadOnly
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'bg-background text-foreground border border-border/60 hover:bg-muted/60 hover:border-primary/40'
            }`}
            title={
              filters.unreadOnly
                ? t('facebookInbox.cancelUnreadFilter', 'إلغاء فلتر غير المقروءة')
                : t('facebookInbox.unreadOnlyFilter', 'إظهار الرسائل غير المقروءة فقط')
            }
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            <span>{t('facebookInbox.unread', 'غير مقروءة')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                windowStatus: prev.windowStatus === 'open' ? 'all' : 'open',
              }))
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] select-none flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
              filters.windowStatus === 'open'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-background text-foreground border border-border/60 hover:bg-emerald-500/10 hover:border-emerald-500/40'
            }`}
            title="إظهار الرسائل التي لا تزال داخل نافذة الـ 24 ساعة للرد"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>24س</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                failedDeliveryOnly: !prev.failedDeliveryOnly,
              }))
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-all duration-150 active:scale-[0.97] select-none flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
              filters.failedDeliveryOnly
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-background text-foreground border border-border/60 hover:bg-red-500/10 hover:border-red-500/40'
            }`}
            title="إظهار المحادثات التي فشل إرسال رسائل بها إلى فيسبوك (Meta)"
          >
            <span className="text-[10px]">⚠️</span>
            <span>فشل</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {isAnyFilterActive && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[10.5px] text-muted-foreground hover:text-destructive font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-1 cursor-pointer"
              title={t('facebookInbox.clearAllFilters', 'إلغاء جميع الفلاتر')}
            >
              {t('facebookInbox.resetFilters', 'مسح')}
            </button>
          )}
          {onSoundToggle && (
            <button
              type="button"
              onClick={onSoundToggle}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                soundEnabled
                  ? 'text-primary hover:bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
              title={soundEnabled ? 'كتم صوت الصندوق' : 'تفعيل صوت الصندوق'}
              aria-label={soundEnabled ? 'كتم صوت الصندوق' : 'تفعيل صوت الصندوق'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          )}
          {onNotificationsToggle && (
            <button
              type="button"
              onClick={onNotificationsToggle}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                notificationsEnabled
                  ? 'text-primary hover:bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
              title={notificationsEnabled ? 'كتم إشعارات الصندوق' : 'تفعيل إشعارات الصندوق'}
              aria-label={notificationsEnabled ? 'كتم إشعارات الصندوق' : 'تفعيل إشعارات الصندوق'}
            >
              {notificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Conversation List */}
      <div
        className="business-inbox-list-scroll flex-1 overflow-y-auto overflow-x-hidden"
        onScroll={(e) => {
          const target = e.currentTarget;
          const { scrollTop, scrollHeight, clientHeight } = target;
          if (
            scrollHeight - scrollTop - clientHeight < 200 &&
            hasMoreConversations &&
            !loading
          ) {
            onLoadMoreConversations();
          }
        }}
      >
        {missingCompanies && missingCompanies.length > 0 && (
          <div
            role="alert"
            className="mx-2.5 my-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
          >
            {`تعذر التحميل من: ${missingCompanies.join('، ')}`}
          </div>
        )}
        {loading && conversations.length === 0 ? (
          <div className="business-inbox-empty h-full flex items-center justify-center">
            <div className="animate-spin rounded-full h-9 w-9 border-2 border-primary border-t-transparent" />
          </div>
        ) : error ? (
          <div className="text-center p-8 text-sm text-destructive">
            {error}
          </div>
        ) : filteredConversations.length === 0 ? (
          missingCompanies && missingCompanies.length > 0 ? null : (
          <div className="business-inbox-empty p-8 text-center">
            {filters.priorityOnly ? (
              <>
                <div className="flex justify-center mb-3">
                  <div className="h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-warning">
                    <Star className="h-7 w-7 stroke-[1.5]" />
                  </div>
                </div>
                <p className="font-semibold text-foreground">
                  {t('facebookInbox.noPriorityConversations', 'لا توجد محادثات ذات أولوية')}
                </p>
                <p className="text-xs text-muted-foreground mt-1 mb-4">
                  {t(
                    'facebookInbox.priorityHint',
                    'يمكنك تمييز أي محادثة بنجمة من داخل الشات لتظهر هنا',
                  )}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, priorityOnly: false }))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 active:scale-[0.97] transition-all shadow-xs mx-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                >
                  {t('facebookInbox.showAllConversations', 'عرض جميع المحادثات')}
                </button>
              </>
            ) : (
              <>
                <div className="flex justify-center mb-4">
                  <div className="h-16 w-16 rounded-2xl bg-muted/40 border border-border/50 flex items-center justify-center text-muted-foreground">
                    <MessageSquare className="h-8 w-8 stroke-[1.5]" />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {t('facebookInbox.noConversations', 'لا توجد محادثات')}
                </p>
                {Boolean(searchQuery?.trim()) && (
                  !filters.searchInMessages ? (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, searchInMessages: true }))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 active:scale-[0.97] transition-all cursor-pointer"
                      >
                        <span>البحث في نصوص الرسائل (آخر 180 يوم)</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground/80 mt-1">
                      تم البحث في الأسماء وأرشيف نصوص الرسائل
                    </p>
                  )
                )}
              </>
            )}
          </div>
          )
        ) : (
          <div>
            {Array.from(
              new Map(
                filteredConversations.map((conv) => [
                  `${conv.companyId ?? ''}:${conv.id}`,
                  conv,
                ]),
              ).values(),
            ).map((conv) => (
              <ConversationItem
                key={`${conv.companyId ?? ''}:${conv.id}`}
                conversation={conv}
                showCompany={showCompany}
                isSelected={
                  selectedConversation?.id === conv.id &&
                  selectedConversation?.companyId === conv.companyId
                }
                isMultiSelected={selectedIds.has(conv.id)}
                onToggleSelection={(e) => {
                  e.stopPropagation();
                  toggleSelection(conv.id);
                }}
                onClick={() => onSelectConversation(conv)}
              />
            ))}

            {loading && conversations.length > 0 && (
              <div className="flex justify-center p-4">
                <div className="animate-spin rounded-full h-6 w-6 border-2 border-muted-foreground border-t-transparent" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Desktop Drag-to-Resize Handle */}
      {onResizeWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="تغيير عرض قائمة المحادثات"
          title="اسحب لتغيير العرض (ضغطتين لإرجاع الافتراضي)"
          onPointerDown={handleStartResize}
          onDoubleClick={() => onResizeWidth(null)}
          className="hidden md:block absolute inset-y-0 end-0 w-1.5 cursor-col-resize hover:bg-primary/40 active:bg-primary/60 transition-colors z-30"
        />
      )}
    </div>
  );
};

export default FacebookConversationSidebar;
