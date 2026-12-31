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
import appIcon from '../favicon.png';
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
  const [followupsTab, setFollowupsTab] = useState<'enrollments' | 'groups' | 'promises' | 'issues'>('enrollments');
  const displayName = personName(user.firstName, user.lastName) || user.email;
  const initials =
    `${(user.firstName || '').trim().charAt(0)}${(user.lastName || '').trim().charAt(0)}`.trim() ||
    user.email.charAt(0).toUpperCase();

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-52 shrink-0 flex-col border-e border-line bg-surface">
          <div className="flex items-center gap-2.5 border-b border-line-subdued px-4 py-4">
            <img src={appIcon} alt="" className="h-8 w-8 shrink-0 rounded-lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold" title={user.company?.name}>
                {user.company?.name || '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">المركز التعليمي</p>
            </div>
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
                  className={`relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
                    active ? 'bg-petrol-tint text-petrol' : 'text-muted hover:bg-hover hover:text-ink'
                  }`}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                  {active && <span className="absolute start-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent" />}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 border-t border-line-subdued p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-petrol-tint text-[11px] font-bold text-petrol">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{displayName}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted">{ROLE_LABELS[user.role] || user.role}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="btn btn-ghost !px-2 text-danger hover:bg-danger/10"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut size={15} />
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
        {page === 'payments' && <PaymentsPage user={user} />}
        {page === 'followups' && <FollowUpsPage user={user} initialTab={followupsTab} />}
      </main>
    </div>
  );
}
