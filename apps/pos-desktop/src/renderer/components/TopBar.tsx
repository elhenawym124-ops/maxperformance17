import type { ReactNode } from 'react';
import { ChartNoAxesColumn, Clock, LogOut, Settings, Tag, Undo2 } from 'lucide-react';
import type { Sync } from '../lib/useSync';
import type { CommonOpen } from './CommonDialogs';
import { SyncBadge } from './SyncDialog';
import { Button } from './ui';

export function TopBar({ who, sync, canManage, onOpen, onLogout, children }: {
  who: string; sync: Sync; canManage: boolean; onOpen: (open: CommonOpen) => void; onLogout: () => void; children: ReactNode;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
      {children}
      <div className="ms-auto flex shrink-0 items-center gap-1 text-[13px]">
        <SyncBadge sync={sync} onOpen={() => onOpen({ name: 'sync' })} />
        <span className="mx-2 truncate text-muted-foreground">{who}</span>
        <Button variant="ghost" className="px-3" onClick={() => onOpen({ name: 'return' })}><Undo2 className="size-4" />مرتجع</Button>
        <Button variant="ghost" className="px-3" onClick={() => onOpen({ name: 'shift' })}><Clock className="size-4" />الوردية</Button>
        <Button variant="ghost" className="px-2.5" aria-label="ملصقات المنتجات" title="ملصقات المنتجات" onClick={() => onOpen({ name: 'labels' })}><Tag className="size-4" /></Button>
        {canManage && <Button variant="ghost" className="px-2.5" aria-label="التقارير" onClick={() => onOpen({ name: 'reports' })}><ChartNoAxesColumn className="size-4" /></Button>}
        <Button variant="ghost" className="px-2.5" aria-label="الإعدادات" onClick={() => onOpen({ name: 'settings' })}><Settings className="size-4" /></Button>
        <Button variant="ghost" className="px-2.5" aria-label="خروج" onClick={onLogout}><LogOut className="size-4" /></Button>
      </div>
    </header>
  );
}
