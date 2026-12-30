import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Building2,
  ChevronLeft,
  CircleUser,
  Clock,
  Globe,
  ListOrdered,
  MonitorSmartphone,
  Paintbrush,
  ShieldCheck,
  Store,
  Terminal,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../../hooks/useAuthSimple';

interface SettingsLink {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Omitted = everyone. Mirrors the role checks of the section's own API. */
  roles?: string[];
}

export const COMPANY_ADMIN_ROLES = ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN'];

/** `/settings` with no section: every settings page this user can use. */
export const SettingsIndex: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const isEn = i18n.language === 'en';

  const links: SettingsLink[] = [
    { to: '/profile?tab=personal', label: t('settings.tabProfile', 'الملف الشخصي'), icon: CircleUser },
    { to: '/settings/security', label: t('settings.tabSecurity', 'الأمان'), icon: ShieldCheck },
    { to: '/notification-settings', label: t('settings.notificationSettings', 'إعدادات الإشعارات'), icon: Bell },
    { to: '/settings/sidebar', label: t('settings.tabSidebar', 'القائمة الجانبية'), icon: ListOrdered },
    { to: '/settings/company', label: t('settings.companySettings', 'إعدادات الشركة'), icon: Building2, roles: COMPANY_ADMIN_ROLES },
    { to: '/settings/agency-partnership', label: isEn ? 'Agency Partnerships' : 'طلبات الشراكة والوكالات', icon: ShieldCheck, roles: [...COMPANY_ADMIN_ROLES, 'ADMIN'] },
    { to: '/settings/appearance', label: t('sidebar.appearanceSettings', 'إعدادات المظهر'), icon: Paintbrush, roles: COMPANY_ADMIN_ROLES },
    { to: '/settings/store', label: t('settings.storeSettings', 'إعدادات المتجر'), icon: Store, roles: COMPANY_ADMIN_ROLES },
    { to: '/settings/custom-domain', label: t('settings.tabCustomDomain', 'النطاق المخصص'), icon: Globe, roles: COMPANY_ADMIN_ROLES },
    { to: '/settings/devices', label: isEn ? 'Authorized devices' : 'الأجهزة المعتمدة', icon: MonitorSmartphone, roles: [...COMPANY_ADMIN_ROLES, 'ADMIN'] },
    { to: '/settings/overtime', label: isEn ? 'Overtime shifts' : 'الورديات الإضافية', icon: Clock, roles: [...COMPANY_ADMIN_ROLES, 'MANAGER'] },
    { to: '/settings/developer', label: isEn ? 'Developer' : 'المطورون', icon: Terminal, roles: COMPANY_ADMIN_ROLES },
  ];

  const visible = links.filter((link) => !link.roles || link.roles.includes(user?.role ?? ''));

  return (
    <ul className="overflow-hidden rounded-xl border border-border/70 bg-card divide-y divide-border/70">
      {visible.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          <Link
            to={to}
            className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
          >
            <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-start">{label}</span>
            <ChevronLeft className="size-4 shrink-0 text-muted-foreground ltr:rotate-180" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
};
