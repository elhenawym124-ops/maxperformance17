import React from 'react';
import {
  CalendarClock,
  Columns2,
  FileText,
  History,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type { LayoutMode } from '@shared/contract';
import { cn } from '@/lib/cn';
import type { View } from './Sidebar';

export type RailScreen = Exclude<View, 'chat' | 'settings' | 'agent-hub'>;

export interface NavigationRailProps {
  view: View;
  layoutMode: LayoutMode;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  pendingApprovals: number;
  unreadRoutines: number;
  libraryCount: number;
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
  { view: 'team', label: 'تنسيق', fullLabel: 'غرفة الفريق', shortcut: 'Ctrl 5', icon: Users },
  { view: 'library', label: 'المكتبة', fullLabel: 'المكتبة', shortcut: 'Ctrl 7', icon: Layers },
  { view: 'activity', label: 'النشاط', fullLabel: 'نشاط الوكلاء على هذا الجهاز', shortcut: 'Ctrl 6', icon: History, proOnly: true },
];

/** Permanent global navigation rail inspired by modern multi-agent workspaces; stays visible even when the sidebar is collapsed. */
export const NavigationRail: React.FC<NavigationRailProps> = ({
  view,
  layoutMode,
  sidebarCollapsed,
  onToggleSidebar,
  pendingApprovals,
  unreadRoutines,
  libraryCount,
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

  return (
    <nav
      aria-label="الشاشات"
      className="flex w-[64px] shrink-0 flex-col items-center border-e border-border/70 bg-canvas py-1.5 select-none"
    >
      <div className="app-drag flex h-9 w-full items-center justify-center">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? 'توسيع القائمة' : 'طي القائمة'}
          title={sidebarCollapsed ? 'توسيع القائمة (Ctrl B)' : 'طي القائمة (Ctrl B)'}
          className="app-no-drag inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-[background-color,transform] cursor-pointer hover:bg-surface-hover hover:text-foreground active:scale-[0.97]"
        >
          <ToggleIcon className="size-[18px]" />
        </button>
      </div>

      <div className="mt-1 flex flex-1 flex-col items-center gap-1 overflow-y-auto px-1">
        {visibleItems.map(({ view: screen, label, fullLabel, shortcut, icon: Icon }) => {
          const current = view === screen;
          const badge =
            screen === 'approvals'
              ? pendingApprovals
              : screen === 'schedules'
                ? unreadRoutines
                : screen === 'library'
                  ? libraryCount
                  : 0;
          const ariaLabel =
            screen === 'approvals' && pendingApprovals > 0
              ? `موافقات بانتظارك: ${pendingApprovals}`
              : screen === 'schedules' && unreadRoutines > 0
                ? `${fullLabel} (${unreadRoutines} جديد)`
                : fullLabel;

          return (
            <button
              key={screen}
              type="button"
              onClick={() => onOpenView(screen)}
              onContextMenu={(event) => {
                if (!onOpenSplit) return;
                event.preventDefault();
                onOpenSplit(screen);
              }}
              aria-current={current ? 'page' : undefined}
              aria-label={ariaLabel}
              title={`${fullLabel} (${shortcut}) — كليك يمين للعرض المقسّم`}
              className={cn(
                'relative flex h-12 w-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-transparent text-[10.5px] leading-none transition-[background-color,border-color,transform] cursor-pointer active:scale-[0.97]',
                current
                  ? 'border-border/70 bg-surface font-medium text-petrol shadow-2xs'
                  : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <Icon className="size-[17px]" />
              <span className="max-w-full truncate px-0.5">{label}</span>
              {badge > 0 && screen !== 'library' && (
                <span className="absolute end-0.5 top-0.5 min-w-[16px] rounded-full bg-persimmon-ink px-1 text-center font-mono text-[10px] font-semibold leading-[16px] tabular-nums text-on-persimmon">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
              {screen === 'library' && badge > 0 && (
                <span className="absolute end-1 top-1 size-1.5 rounded-full bg-petrol" aria-hidden="true" />
              )}
              {screen === 'team' && teamRunning && (
                <span className="absolute start-1 top-1 size-2 animate-pulse rounded-full bg-petrol" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-1 border-t border-border/60 pt-2">
        {onOpenSplit && (
          <button
            type="button"
            onClick={() => onOpenSplit(view === 'approvals' ? 'reports' : 'approvals')}
            aria-label="العرض المقسّم"
            aria-pressed={splitActive}
            title="العرض المقسّم (شاشتان جنبًا إلى جنب)"
            className={cn(
              'inline-flex size-9 items-center justify-center rounded-xl transition-[background-color,transform] cursor-pointer active:scale-[0.97]',
              splitActive ? 'bg-petrol-tint text-petrol' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
            )}
          >
            <Columns2 className="size-4" />
          </button>
        )}
        {updateVersion && onInstallUpdate && (
          <button
            type="button"
            onClick={onInstallUpdate}
            aria-label={`تثبيت الإصدار ${updateVersion}`}
            title={`الإصدار ${updateVersion} جاهز للتثبيت`}
            className="relative inline-flex size-9 items-center justify-center rounded-xl bg-petrol-tint text-petrol transition-colors cursor-pointer hover:bg-petrol-tint-2"
          >
            <span className="size-2.5 rounded-full bg-petrol" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="الإعدادات"
          title="الإعدادات (Ctrl ,)"
          aria-current={view === 'settings' ? 'page' : undefined}
          className={cn(
            'inline-flex size-9 items-center justify-center rounded-xl transition-[background-color,transform] cursor-pointer active:scale-[0.97]',
            view === 'settings'
              ? 'bg-surface text-petrol shadow-2xs'
              : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
            connectionProblem && 'text-destructive',
          )}
        >
          <Settings className="size-[18px]" />
        </button>
      </div>
    </nav>
  );
};
