import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Home,
  LayoutGrid,
  MessageSquare,
  Bell,
  Clock,
  User,
} from 'lucide-react';
import { useAuth } from '../../../hooks/useAuthSimple';
import type { SidebarSection } from '../../../types/layout';

interface AdminBottomNavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  matchPaths?: string[];
  badge?: number;
}

interface AdminBottomNavProps {
  /** Sections this user can open; a tab whose section is hidden is dropped instead of leading nowhere. */
  sections: SidebarSection[];
  /** Show notification badge (e.g. unread count from /notifications). */
  notificationCount?: number;
  /** Custom labels to override i18n defaults. */
  labels?: Partial<Record<'home' | 'attendance' | 'apps' | 'whatsapp' | 'notifications' | 'account', string>>;
}

const MANAGEMENT_ROLES = ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'MANAGER'];

const canOpen = (sections: SidebarSection[], id: string, to?: string): boolean =>
  sections.some(
    (section) =>
      section.id === id &&
      !section.hidden &&
      section.items.some((item) => !item.hidden && (!to || item.to === to)),
  );

const buildItems = (
  labels: AdminBottomNavProps['labels'],
  notificationCount: number | undefined,
  sections: SidebarSection[],
  isManagement: boolean,
): AdminBottomNavItem[] => {
  const hasAccount = canOpen(sections, 'my-account');
  // Staff clock in from here every day, so attendance takes the first tab instead of the business dashboard.
  const staffAttendance = !isManagement && canOpen(sections, 'my-account', '/my-attendance');

  return [
    ...(staffAttendance
      ? [{
          key: 'attendance',
          label: labels?.attendance ?? 'حضوري',
          href: '/my-attendance',
          icon: Clock,
          matchPaths: ['/my-attendance'],
        }]
      : canOpen(sections, 'main')
        ? [{
            key: 'home',
            label: labels?.home ?? 'الرئيسية',
            href: '/apps/main',
            icon: Home,
            matchPaths: ['/apps/main', '/company-dashboard'],
          }]
        : []),
    {
      key: 'apps',
      label: labels?.apps ?? 'التطبيقات',
      href: '/apps',
      icon: LayoutGrid,
    },
    ...(canOpen(sections, 'whatsapp')
      ? [{
          key: 'whatsapp',
          label: labels?.whatsapp ?? 'الواتساب',
          href: '/apps/whatsapp',
          icon: MessageSquare,
          matchPaths: ['/apps/whatsapp', '/apps/messaging-automation', '/whatsapp'],
        }]
      : []),
    {
      key: 'notifications',
      label: labels?.notifications ?? 'الإشعارات',
      href: '/notifications',
      icon: Bell,
      matchPaths: ['/notifications', '/apps/notifications'],
      badge: notificationCount && notificationCount > 0 ? notificationCount : undefined,
    },
    {
      key: 'account',
      label: labels?.account ?? 'حسابي',
      href: hasAccount ? '/apps/my-account' : '/profile',
      icon: User,
      matchPaths: ['/apps/my-account', '/apps/company', '/apps/settings', '/my-dashboard', '/profile'],
    },
  ];
};

const isActive = (item: AdminBottomNavItem, pathname: string): boolean => {
  if (item.matchPaths) {
    return item.matchPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
  return pathname === item.href;
};

const AdminBottomNav: React.FC<AdminBottomNavProps> = ({ sections, notificationCount, labels }) => {
  const { user } = useAuth();
  const isManagement = MANAGEMENT_ROLES.includes(user?.role ?? '');
  const { i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar') ?? false;
  const location = useLocation();
  const items = React.useMemo(
    () => buildItems(labels, notificationCount, sections, isManagement),
    [labels, notificationCount, sections, isManagement],
  );

  return (
    <nav
      aria-label="التنقل السفلي للتاجر"
      className="admin-bottom-nav lg:hidden border-t border-border/70 bg-card/95 backdrop-blur-md"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <ul className="admin-bottom-nav-list" role="list">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item, location.pathname);
          return (
            <li key={item.key} className="admin-bottom-nav-item">
              <Link
                to={item.href}
                className={`admin-bottom-nav-link${active ? ' admin-bottom-nav-link--active' : ''}`}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span className="admin-bottom-nav-icon-wrap">
                  <Icon className="admin-bottom-nav-icon" aria-hidden="true" />
                  {item.badge ? (
                    <span className="admin-bottom-nav-badge font-mono tabular-nums" aria-label={`${item.badge} جديد`}>
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="admin-bottom-nav-label">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default AdminBottomNav;
