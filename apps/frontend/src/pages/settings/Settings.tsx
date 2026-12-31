import React, { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUpLeft,
  Building2,
  Clock,
  Globe,
  ListOrdered,
  Palette,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Terminal,
  User,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuthSimple';

import CustomDomainPage from './CustomDomainPage';
import SidebarSettings from './SidebarSettings';
import AuthorizedDevicesTab from './AuthorizedDevicesTab';
import OvertimeManagementTab from './OvertimeManagementTab';
import DeveloperHubPage from './developer/DeveloperHubPage';
import {
  COMPANY_ADMIN_ROLES,
  ProfileSettingsRedirect,
  SecuritySettings,
  SettingsIndex,
  StoreSettingsRedirect,
  type SettingsTab,
} from './settings-hub';

const DEFAULT_TAB = 'security';

interface HubTabItem extends SettingsTab {
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
  hiddenInNav?: boolean;
}

const EmbeddedSidebarSettings: React.FC = () => <SidebarSettings isEmbedded />;

const Settings: React.FC = () => {
  const navigate = useNavigate();
  const { tab } = useParams<{ tab?: string }>();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const isEn = i18n?.language?.startsWith('en') ?? false;
  const userRole = user?.role ?? '';

  const tabs: HubTabItem[] = [
    {
      id: 'security',
      name: t('settings.tabSecurity', 'الأمان'),
      icon: ShieldCheck,
      component: SecuritySettings,
    },
    {
      id: 'sidebar',
      name: t('settings.tabSidebar', 'القائمة الجانبية'),
      icon: ListOrdered,
      component: EmbeddedSidebarSettings,
    },
    {
      id: 'devices',
      name: t('settings.tabDevices', isEn ? 'Authorized Devices' : 'الأجهزة المعتمدة'),
      icon: Smartphone,
      roles: [...COMPANY_ADMIN_ROLES, 'ADMIN'],
      component: AuthorizedDevicesTab,
    },
    {
      id: 'custom-domain',
      name: t('settings.tabCustomDomain', 'النطاق المخصص'),
      icon: Globe,
      roles: COMPANY_ADMIN_ROLES,
      component: CustomDomainPage,
    },
    {
      id: 'overtime',
      name: t('settings.tabOvertime', isEn ? 'Overtime Shifts' : 'الورديات الإضافية'),
      icon: Clock,
      roles: [...COMPANY_ADMIN_ROLES, 'MANAGER'],
      component: OvertimeManagementTab,
    },
    {
      id: 'developer',
      name: isEn ? 'Developer' : 'المطورون',
      icon: Terminal,
      roles: COMPANY_ADMIN_ROLES,
      component: DeveloperHubPage,
    },
    {
      id: 'profile',
      name: t('settings.tabProfile', 'الملف الشخصي'),
      icon: User,
      component: ProfileSettingsRedirect,
      hiddenInNav: true,
    },
    {
      id: 'store',
      name: t('settings.tabStore', 'إعدادات المتجر'),
      icon: Store,
      component: StoreSettingsRedirect,
      hiddenInNav: true,
    },
  ];

  const isCompanyAdmin = COMPANY_ADMIN_ROLES.includes(userRole);
  const relatedLinks = [
    { to: '/profile?tab=personal', label: t('settings.tabProfile', 'الملف الشخصي'), icon: User, visible: true },
    { to: '/settings/company?tab=appearance', label: t('sidebar.appearanceSettings', isEn ? 'Appearance' : 'إعدادات المظهر'), icon: Palette, visible: isCompanyAdmin },
    { to: '/settings/company', label: isEn ? 'Company Settings' : 'إعدادات الشركة', icon: Building2, visible: isCompanyAdmin },
    { to: '/settings/store', label: t('settings.tabStore', 'إعدادات المتجر'), icon: Store, visible: isCompanyAdmin },
    { to: '/settings/orders', label: isEn ? 'Order Settings' : 'إعدادات الطلبات', icon: ShoppingBag, visible: isCompanyAdmin },
  ].filter((link) => link.visible);

  const validTabIds = tabs.map((item) => item.id);
  const navTabs = tabs.filter(
    (item) => !item.hiddenInNav && (!item.roles || item.roles.includes(userRole)),
  );

  useEffect(() => {
    if (tab === 'billing') {
      navigate('/marketplace', { replace: true });
      return;
    }

    if (tab === 'appearance') {
      navigate('/settings/company?tab=appearance', { replace: true });
      return;
    }

    if (tab && !validTabIds.includes(tab)) {
      navigate(`/settings/${DEFAULT_TAB}`, { replace: true });
    }
  }, [navigate, tab, validTabIds]);

  const activeTab = tab && validTabIds.includes(tab) ? tab : DEFAULT_TAB;
  const activeTabConfig = tabs.find((item) => item.id === activeTab) ?? tabs[0]!;
  const ActiveComponent = activeTabConfig.component;

  return (
    <div className="w-full space-y-5 pb-8" dir={isEn ? 'ltr' : 'rtl'}>
      {/* Executive Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-border/70">
        {tab ? (
          <Link
            to="/settings"
            className="flex items-center gap-2.5 rounded-lg text-foreground hover:text-primary transition-colors no-underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card text-muted-foreground hover:text-primary transition-colors">
              <ArrowRight className="size-4 ltr:rotate-180" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {t('settings.title', 'الإعدادات')}
              </h1>
              <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
                {t('settings.pageDescription', 'إدارة تفضيلات الحساب والمتجر والأمان')}
              </p>
            </div>
          </Link>
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              <SettingsIcon className="size-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {t('settings.title', 'الإعدادات')}
              </h1>
              <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
                {t('settings.pageDescription', 'إدارة تفضيلات الحساب والمتجر والأمان')}
              </p>
            </div>
          </div>
        )}
      </div>

      {!tab ? (
        <SettingsIndex />
      ) : (
        <>
          {/* Mobile Horizontal Scrollable Navigation Pills */}
          <nav
            aria-label={t('settings.title', 'الإعدادات')}
            className="flex lg:hidden items-center gap-1.5 overflow-x-auto scrollbar-none pb-1"
          >
            {navTabs.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(`/settings/${item.id}`)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.98] ${
                    isActive
                      ? 'border-primary/30 bg-primary/10 text-primary'
                      : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span>{item.name}</span>
                </button>
              );
            })}
          </nav>

          {/* Desktop Side-Rail + MOB-015 Single-Depth Content Surface */}
          <div className="flex flex-col lg:flex-row gap-5 items-start">
            <aside className="hidden lg:flex lg:w-60 shrink-0 flex-col gap-4 sticky top-4">
              <div className="rounded-xl border border-border/70 bg-card p-2 shadow-xs space-y-0.5">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                  {isEn ? 'Account & Workspace' : 'الحساب وبيئة العمل'}
                </div>
                <nav aria-label={t('settings.title', 'الإعدادات')} className="space-y-0.5">
                  {navTabs.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(`/settings/${item.id}`)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-[13px] font-medium transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'text-foreground/80 hover:bg-muted/60 hover:text-foreground'
                        }`}
                      >
                        <Icon
                          className={`size-4 shrink-0 ${
                            isActive ? 'text-primary' : 'text-muted-foreground'
                          }`}
                        />
                        <span className="truncate">{item.name}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {relatedLinks.length > 0 && (
                <div className="rounded-xl border border-border/70 bg-card p-2 shadow-xs space-y-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                    {isEn ? 'Specialized Settings' : 'إعدادات متخصصة'}
                  </div>
                  {relatedLinks.map((link) => {
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.to}
                        to={link.to}
                        className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-foreground/80 hover:bg-muted/60 hover:text-foreground transition-colors no-underline"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{link.label}</span>
                        </span>
                        <ArrowUpLeft className="size-3.5 shrink-0 text-muted-foreground/70 ltr:rotate-90" />
                      </Link>
                    );
                  })}
                </div>
              )}
            </aside>

            <div
              className={`w-full flex-1 min-w-0 md:rounded-xl md:border md:border-border/70 md:bg-card md:shadow-xs ${
                activeTab === 'profile' || activeTab === 'security' ? 'xl:max-w-4xl' : ''
              }`}
            >
              <ActiveComponent />
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Settings;
