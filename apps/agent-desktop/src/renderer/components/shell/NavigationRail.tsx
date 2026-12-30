import React from 'react';
import {
  CalendarClock,
  ChevronsLeft,
  ChevronsRight,
  Columns2,
  FileText,
  History,
  Layers,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type { LayoutMode } from '@shared/contract';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import type { View } from './Sidebar';

export type RailScreen = Exclude<View, 'chat' | 'settings' | 'agent-hub'>;

export interface NavigationRailProps {
  view: View;
  layoutMode: LayoutMode;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  pendingApprovals: number;
  unreadRoutines: number;
  libraryCount: number;
  knowledgeCount?: number;
  teamRunning?: boolean;
  splitActive?: boolean;
  connectionProblem?: string | null;
  updateVersion?: string;
  onOpenView: (view: RailScreen) => void;
  onOpenSplit?: (view: RailScreen) => void;
  onOpenSettings: () => void;
  onInstallUpdate?: () => void;
}

const RAIL_ITEMS: ReadonlyArray<{
  view: RailScreen;
  label: string;
  fullLabel: string;
  shortcut: string;
  icon: React.ElementType;
  proOnly?: boolean;
}> = [
  { view: 'today', label: 'اليوم', fullLabel: 'اليوم', shortcut: 'Ctrl 1', icon: Sun },
  { view: 'approvals', label: 'الموافقات', fullLabel: 'الموافقات', shortcut: 'Ctrl 2', icon: ShieldCheck },
  { view: 'schedules', label: 'المجدول', fullLabel: 'المهام المجدولة', shortcut: 'Ctrl 3', icon: CalendarClock },
  { view: 'reports', label: 'التقارير', fullLabel: 'التقارير', shortcut: 'Ctrl 4', icon: FileText },
  { view: 'team', label: 'الفريق', fullLabel: 'غرفة الفريق', shortcut: 'Ctrl 5', icon: Users },
  { view: 'library', label: 'المكتبة', fullLabel: 'المكتبة', shortcut: 'Ctrl 7', icon: Layers },
  { view: 'knowledge', label: 'المعرفة', fullLabel: 'خريطة المعرفة والذاكرة', shortcut: 'Ctrl 8', icon: Network },
  { view: 'activity', label: 'النشاط', fullLabel: 'نشاط الوكلاء على هذا الجهاز', shortcut: 'Ctrl 6', icon: History, proOnly: true },
];

/**
 * Outer-canvas global navigation rail (v4.0): sits on the deep frame canvas beside the floating workspace card,
 * with instant hover paint, collapsible label mode, and zero OS tooltip lag.
 */
export const NavigationRail: React.FC<NavigationRailProps> = ({
  view,
  layoutMode,
  sidebarCollapsed,
  onToggleSidebar,
  expanded = false,
  onToggleExpanded,
  pendingApprovals,
  unreadRoutines,
  libraryCount,
  knowledgeCount = 0,
  teamRunning = false,
  splitActive = false,
  connectionProblem,
  updateVersion,
  onOpenView,
  onOpenSplit,
  onOpenSettings,
  onInstallUpdate,
}) => {
  const visibleItems = RAIL_ITEMS.filter((item) => layoutMode === 'pro' || !item.proOnly);
  const ToggleIcon = sidebarCollapsed ? PanelRightOpen : PanelRightClose;

  const wrapTip = (label: string, shortcut: string | undefined, el: React.ReactElement) =>
    expanded ? (
      el
    ) : (
      <Tip label={label} shortcut={shortcut} side="end">
        {el}
      </Tip>
    );

  return (
    <nav
      aria-label="الشاشات"
      className={cn(
        'flex shrink-0 flex-col bg-transparent py-2 select-none',
        expanded ? 'w-[178px] px-2.5' : 'w-[62px] items-center px-1',
      )}
    >
      <div className={cn('app-drag flex h-9 w-full items-center', expanded ? 'justify-between px-1' : 'justify-center')}>
        {wrapTip(
          sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية',
          'Ctrl B',
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? 'توسيع القائمة' : 'طي القائمة'}
            aria-expanded={!sidebarCollapsed}
            className="app-no-drag instant-hover inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground cursor-pointer hover:bg-surface-hover/80 hover:text-foreground active:scale-[0.97]"
          >
            <ToggleIcon className="size-[17px]" />
          </button>,
        )}
        {expanded && onToggleExpanded && (
          <Tip label="تصغير الشريط" side="end">
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-label="تصغير الشريط"
              className="app-no-drag instant-hover inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground cursor-pointer hover:bg-surface-hover/80 hover:text-foreground"
            >
              <ChevronsRight className="size-4" />
            </button>
          </Tip>
        )}
      </div>

      <div className={cn('mt-2 flex flex-1 flex-col gap-1 overflow-y-auto', !expanded && 'items-center')}>
        {visibleItems.map(({ view: screen, label, fullLabel, shortcut, icon: Icon }) => {
          const current = view === screen;
          const badge =
            screen === 'approvals'
              ? pendingApprovals
              : screen === 'schedules'
                ? unreadRoutines
                : screen === 'library'
                  ? libraryCount
                  : screen === 'knowledge'
                    ? knowledgeCount
                    : 0;
          const ariaLabel =
            screen === 'approvals' && pendingApprovals > 0
              ? `موافقات بانتظارك: ${pendingApprovals}`
              : screen === 'schedules' && unreadRoutines > 0
                ? `${fullLabel} (${unreadRoutines} جديد)`
                : fullLabel;

          const btn = (
            <button
              type="button"
              onClick={() => onOpenView(screen)}
              onContextMenu={(event) => {
                if (!onOpenSplit) return;
                event.preventDefault();
                onOpenSplit(screen);
              }}
              aria-current={current ? 'page' : undefined}
              aria-label={ariaLabel}
              className={cn(
                'instant-hover relative flex items-center rounded-xl border border-transparent cursor-pointer active:scale-[0.97]',
                expanded
                  ? 'h-9 w-full gap-2.5 px-2.5 text-[13px]'
                  : 'h-[46px] w-[52px] flex-col justify-center gap-0.5 text-[10px] leading-none',
                current
                  ? 'border-border/70 bg-frame-stage font-semibold text-petrol shadow-2xs'
                  : 'text-muted-foreground hover:bg-surface-hover/75 hover:text-foreground',
              )}
            >
              <Icon className="size-[17px] shrink-0" />
              <span className={cn(expanded ? 'min-w-0 flex-1 truncate text-start' : 'max-w-full truncate px-0.5')}>
                {label}
              </span>
              {badge > 0 && screen !== 'library' && screen !== 'knowledge' && (
                <span
                  className={cn(
                    'min-w-[17px] rounded-full bg-persimmon-ink px-1 text-center font-mono text-[10px] font-semibold leading-[17px] tabular-nums text-on-persimmon',
                    !expanded && 'absolute -end-0.5 -top-0.5 ring-2 ring-frame-canvas',
                  )}
                >
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
              {(screen === 'library' || screen === 'knowledge') && badge > 0 && (
                expanded ? (
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{badge}</span>
                ) : (
                  <span className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-petrol" aria-hidden="true" />
                )
              )}
              {screen === 'team' && teamRunning && (
                <span className="absolute start-1.5 top-1.5 size-2 animate-pulse rounded-full bg-petrol" aria-hidden="true" />
              )}
            </button>
          );

          return (
            <React.Fragment key={screen}>
              {wrapTip(fullLabel, shortcut, btn)}
            </React.Fragment>
          );
        })}
      </div>

      <div className={cn('flex flex-col gap-1 border-t border-border/50 pt-2', !expanded && 'items-center')}>
        {!expanded && onToggleExpanded && (
          <Tip label="توسيع شريط التنقل" side="end">
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-label="توسيع شريط التنقل"
              className="instant-hover inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground cursor-pointer hover:bg-surface-hover/75 hover:text-foreground active:scale-[0.97]"
            >
              <ChevronsLeft className="size-4" />
            </button>
          </Tip>
        )}
        {onOpenSplit &&
          wrapTip(
            'العرض المقسّم',
            undefined,
            <button
              type="button"
              onClick={() => onOpenSplit(view === 'approvals' ? 'reports' : 'approvals')}
              aria-label="العرض المقسّم"
              aria-pressed={splitActive}
              className={cn(
                'instant-hover inline-flex items-center rounded-xl cursor-pointer active:scale-[0.97]',
                expanded ? 'h-9 w-full gap-2.5 px-2.5 text-[13px]' : 'size-9 justify-center',
                splitActive
                  ? 'bg-petrol-tint font-medium text-petrol'
                  : 'text-muted-foreground hover:bg-surface-hover/75 hover:text-foreground',
              )}
            >
              <Columns2 className="size-4 shrink-0" />
              {expanded && <span className="truncate">العرض المقسّم</span>}
            </button>,
          )}
        {updateVersion &&
          onInstallUpdate &&
          wrapTip(
            `تثبيت الإصدار ${updateVersion}`,
            undefined,
            <button
              type="button"
              onClick={onInstallUpdate}
              aria-label={`تثبيت الإصدار ${updateVersion}`}
              className={cn(
                'instant-hover relative inline-flex items-center rounded-xl bg-petrol-tint text-petrol cursor-pointer hover:bg-petrol-tint-2',
                expanded ? 'h-9 w-full gap-2.5 px-2.5 text-[13px] font-medium' : 'size-9 justify-center',
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full bg-petrol" />
              {expanded && <span className="truncate">تحديث {updateVersion}</span>}
            </button>,
          )}
        {wrapTip(
          'الإعدادات',
          'Ctrl ,',
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="الإعدادات"
            aria-current={view === 'settings' ? 'page' : undefined}
            className={cn(
              'instant-hover inline-flex items-center rounded-xl cursor-pointer active:scale-[0.97]',
              expanded ? 'h-9 w-full gap-2.5 px-2.5 text-[13px]' : 'size-9 justify-center',
              view === 'settings'
                ? 'bg-frame-stage font-semibold text-petrol shadow-2xs'
                : 'text-muted-foreground hover:bg-surface-hover/75 hover:text-foreground',
              connectionProblem && 'text-destructive',
            )}
          >
            <Settings className="size-[18px] shrink-0" />
            {expanded && <span className="truncate">الإعدادات</span>}
          </button>,
        )}
      </div>
    </nav>
  );
};
