// @vitest-environment jsdom
/**
 * Shipping Client Portal Shell (SHIP-W2C)
 * Internal navigation - No top navbar (NAV-1 Law compliant)
 */
import React, { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PortalPushToggle } from '../../components/common/PortalPushToggle';
import { pushNotificationService } from '../../services/pushNotificationService';
import { stopPortalPushOnLogout } from '../../services/portalPushService';
import { tokenManager } from '../../utils/tokenManager';

const NAV_ITEMS = [
  { to: '/client-portal/shipping', label: 'لوحة التحكم', end: true },
  { to: '/client-portal/shipping/shipments', label: 'شحناتي' },
  { to: '/client-portal/shipping/new', label: 'شحنة جديدة' },
  { to: '/client-portal/shipping/pickups', label: 'البيكاب' },
  { to: '/client-portal/shipping/settlements', label: 'التسويات والكشوف' },
  { to: '/client-portal/shipping/bulk', label: 'رفع مجمّع' },
];

export default function ClientPortalShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // On phones the open page's tab can sit outside the scrolling row
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  const handleLogout = () => {
    void stopPortalPushOnLogout('client');
    void pushNotificationService.unregisterOnLogout();
    try {
      tokenManager.clearTokens();
    } catch {}
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('accessToken');
    } catch {}
    navigate('/client-portal/login');
  };

  return (
    <div className="min-h-screen bg-muted flex flex-col" dir="rtl">
      {/* Top bar */}
      <header className="bg-card border-b border-border px-4 py-3 flex items-center justify-between gap-2">
        <span className="font-semibold text-foreground text-base">بوابة العميل - الشحن</span>
        <div className="flex items-center gap-2">
          <PortalPushToggle portal="client" />
          <button
            onClick={handleLogout}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            تسجيل الخروج
          </button>
        </div>
      </header>

      <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        {/* Scrolling tabs on phones, sidebar from md up */}
        <nav ref={navRef} className="flex shrink-0 overflow-x-auto scrollbar-none bg-white border-b border-border px-1 md:w-48 md:flex-col md:gap-1 md:overflow-x-visible md:border-b-0 md:border-e md:px-0 md:py-4">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap px-3 py-3 md:px-4 md:py-2.5 text-sm font-medium rounded-none transition-colors ${
                  isActive
                    ? 'text-primary border-b-2 border-primary md:bg-blue-50 md:border-b-0 md:border-s-2'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Main content */}
        <main className="flex-1 min-w-0 overflow-auto p-4 sm:p-6 w-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
