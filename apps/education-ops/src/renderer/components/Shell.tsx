import { useState } from 'react';
import {
  CalendarDays,
  ContactRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Wallet,
} from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { personName } from '../lib/format';
import { ROLE_LABELS } from '../lib/labels';
import { TodayPage } from '../pages/TodayPage';
import { ReceptionPage } from '../pages/ReceptionPage';
import { SessionsPage } from '../pages/SessionsPage';
import { PaymentsPage } from '../pages/PaymentsPage';
import { FollowUpsPage } from '../pages/FollowUpsPage';

const PAGES = [
  { key: 'today', label: 'لوحة اليوم', icon: LayoutDashboard },
  { key: 'reception', label: 'الاستقبال', icon: ContactRound },
  { key: 'sessions', label: 'الحصص', icon: CalendarDays },
  { key: 'payments', label: 'التحصيل', icon: Wallet },
  { key: 'followups', label: 'المتابعات', icon: ListChecks },
] as const;

type PageKey = (typeof PAGES)[number]['key'];

export function Shell({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const [page, setPage] = useState<PageKey>('today');
  const [followupsTab, setFollowupsTab] = useState<'enrollments' | 'groups'>('enrollments');

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-52 shrink-0 flex-col border-e border-line bg-surface">
          <div className="border-b border-line-subdued px-4 py-4">
            <p className="text-[10px] font-medium text-muted">المركز التعليمي</p>
            <p className="mt-0.5 truncate text-sm font-bold" title={user.company?.name}>
              {user.company?.name || '—'}
            </p>
          </div>

          <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {PAGES.map((item) => {
              const Icon = item.icon;
              const active = page === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'followups') setFollowupsTab('enrollments');
                    setPage(item.key);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-semibold transition-all active:scale-[0.98] ${
                    active ? 'bg-petrol text-white' : 'text-muted hover:bg-hover hover:text-ink'
                  }`}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-line-subdued p-3">
            <p className="truncate text-xs font-semibold">
              {personName(user.firstName, user.lastName) || user.email}
            </p>
            <p className="mt-0.5 text-[10px] text-muted">{ROLE_LABELS[user.role] || user.role}</p>
            <button
              type="button"
              onClick={onLogout}
              className="btn btn-ghost mt-2 w-full justify-start !px-2 text-danger hover:bg-danger/10"
            >
              <LogOut size={14} />
              تسجيل الخروج
            </button>
          </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto bg-canvas">
        {page === 'today' && (
          <TodayPage
            user={user}
            onNavigate={(nextPage, tab) => {
              if (nextPage === 'followups' && tab) setFollowupsTab(tab);
              setPage(nextPage);
            }}
          />
        )}
        {page === 'reception' && <ReceptionPage user={user} />}
        {page === 'sessions' && <SessionsPage user={user} />}
        {page === 'payments' && <PaymentsPage />}
        {page === 'followups' && <FollowUpsPage user={user} initialTab={followupsTab} />}
      </main>
    </div>
  );
}
