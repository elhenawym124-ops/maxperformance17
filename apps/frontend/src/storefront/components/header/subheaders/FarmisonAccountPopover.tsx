import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { buildStorefrontPath } from '../../../utils/paths';
import { tokenManager } from '../../../../utils/tokenManager';
import { apiClient } from '../../../../services/apiClient';
import { pushNotificationService } from '../../../../services/pushNotificationService';
import { stopPortalPushOnLogout } from '../../../../services/portalPushService';

export interface FarmisonAccountPopoverProps {
  open: boolean;
  onClose: () => void;
  isRtl: boolean;
  locationPathname: string;
  locationSearch: string;
  shouldForceDocumentNavigation: boolean;
}

const PRESERVED_PORTAL_PARAMS = [
  'companyId',
  'previewTheme',
  'previewSource',
  'previewReleaseId',
  'previewToken',
  'previewAdminOrigin',
  'lang',
];

const resolveCompanyId = (search: string): string | null => {
  try {
    const fromQuery = new URLSearchParams(search).get('companyId');
    if (fromQuery?.trim()) return fromQuery.trim();
    if (typeof window !== 'undefined') {
      const fromStorage = window.localStorage.getItem('storefront_companyId');
      if (fromStorage?.trim()) return fromStorage.trim();
      const parts = window.location.hostname.split('.');
      if (parts.length >= 3 && parts[0] && parts[0] !== 'www') {
        return parts[0];
      }
    }
  } catch {
    // Ignore storage/URL parsing errors
  }
  return null;
};

const checkCustomerLoggedIn = (): boolean => {
  try {
    const token = tokenManager.getAccessToken();
    if (!token) return false;
    const payload = JSON.parse(atob(token.split('.')[1] || ''));
    return payload?.role === 'CUSTOMER';
  } catch {
    return false;
  }
};

export const FarmisonAccountPopover: React.FC<FarmisonAccountPopoverProps> = ({
  open,
  onClose,
  isRtl,
  locationPathname,
  locationSearch,
  shouldForceDocumentNavigation,
}) => {
  const navigate = useNavigate();
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => checkCustomerLoggedIn());
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      setIsLoggedIn(checkCustomerLoggedIn());
      setErrorMsg('');
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const buildPortalPath = (target: string, extraParams?: Record<string, string>) => {
    const params = new URLSearchParams(locationSearch);
    const next = new URLSearchParams();
    PRESERVED_PORTAL_PARAMS.forEach((key) => {
      const value = params.get(key);
      if (value) next.set(key, value);
    });
    if (extraParams) {
      Object.entries(extraParams).forEach(([k, v]) => {
        if (v) next.set(k, v);
      });
    }
    const qs = next.toString();
    return `${target}${qs ? `?${qs}` : ''}`;
  };

  const registerPath = buildPortalPath('/auth/customer-register');
  const portalHomePath = buildPortalPath('/account');
  const profilePath = buildPortalPath('/account/profile');
  const cashbackPath = buildPortalPath('/account/cashback');
  const recipesPath = buildStorefrontPath(locationPathname, '/collections', locationSearch);
  const shopPath = buildStorefrontPath(locationPathname, '/shop', locationSearch);

  const handleQuickLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      setErrorMsg(isRtl ? 'يرجى إدخال رقم الهاتف' : 'Please enter your phone number');
      return;
    }

    const companyId = resolveCompanyId(locationSearch);
    if (!companyId) {
      // Fall back smoothly to customer-register screen
      onClose();
      navigate(buildPortalPath('/auth/customer-register', { phone: cleanPhone }));
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg('');

      if (!needsPassword) {
        const hasPwRes = await apiClient.get('/public/customers/has-password', {
          params: { phone: cleanPhone, companyId },
        });
        if (hasPwRes.data?.data?.hasPassword && !password.trim()) {
          setNeedsPassword(true);
          setSubmitting(false);
          return;
        }
      }

      const res = await apiClient.post(
        `/public/customers/login-phone?companyId=${encodeURIComponent(companyId)}`,
        {
          phone: cleanPhone,
          password: password.trim() || undefined,
          marketingOptIn,
        },
      );

      if (res.data?.success && res.data?.data?.token) {
        tokenManager.setAccessToken(res.data.data.token);
        setIsLoggedIn(true);
        onClose();
        navigate(portalHomePath);
        return;
      }

      setErrorMsg(
        res.data?.message ||
          (isRtl ? 'تعذر تسجيل الدخول، جرب صفحة الدخول الكاملة' : 'Could not sign in'),
      );
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message ||
          (isRtl ? 'تعذر إتمام الدخول حاليًا' : 'Unable to sign in right now'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    void stopPortalPushOnLogout('customer');
    void pushNotificationService.unregisterOnLogout();
    tokenManager.clearTokens();
    setIsLoggedIn(false);
    onClose();
  };

  const navItems = [
    {
      label: isRtl ? 'الطلبات' : 'Orders',
      to: isLoggedIn ? portalHomePath : registerPath,
      reloadDoc: false,
    },
    {
      label: isRtl ? 'الملف الشخصي' : 'Profile',
      to: isLoggedIn ? profilePath : registerPath,
      reloadDoc: false,
    },
    {
      label: isRtl ? 'مزايا ونقاط الولاء' : "Lahma's Loyalty",
      to: isLoggedIn ? cashbackPath : registerPath,
      reloadDoc: false,
    },
    {
      label: isRtl ? 'الوصفات' : 'Recipes',
      to: recipesPath,
      reloadDoc: shouldForceDocumentNavigation,
    },
    {
      label: isRtl ? 'العودة للمتجر' : 'Back to Shop',
      to: shopPath,
      reloadDoc: shouldForceDocumentNavigation,
    },
  ];

  return (
    <div
      role="dialog"
      aria-label={isRtl ? 'حساب العميل' : 'Customer account'}
      className="absolute end-0 top-full z-[60] mt-2.5 w-[308px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[#E6E2D8] bg-white p-5 text-[#1C2B45] shadow-[0_24px_56px_-14px_rgba(28,43,69,0.24)] sm:w-[340px]"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-[16px] font-bold text-[#1C2B45]">
          {isLoggedIn
            ? isRtl
              ? 'مرحبًا بك في حسابك'
              : 'Welcome back'
            : isRtl
              ? 'تسجيل الدخول أو إنشاء حساب'
              : 'Sign in or create account'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F1EFE9] text-[#1C2B45] transition-colors hover:bg-[#E4DFD4]"
          aria-label={isRtl ? 'إغلاق' : 'Close'}
        >
          <X className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </div>

      {isLoggedIn ? (
        <div className="mt-4 space-y-2.5">
          <Link
            to={portalHomePath}
            onClick={onClose}
            className="flex h-11 w-full items-center justify-center rounded-lg bg-[#1C2B45] px-4 font-heading text-sm font-bold text-white transition-colors hover:bg-[#273A5C]"
          >
            {isRtl ? 'فتح حسابي ولوحة التحكم' : 'Open My Account'}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex h-9 w-full items-center justify-center rounded-lg border border-[#D8D1C4] bg-white px-4 text-xs font-semibold text-[#945D5E] transition-colors hover:bg-[#F9F9F8]"
          >
            {isRtl ? 'تسجيل الخروج' : 'Sign out'}
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <Link
            to={registerPath}
            onClick={onClose}
            className="flex h-11 w-full items-center justify-center rounded-lg bg-[#5433EB] px-4 font-heading text-sm font-bold text-white transition-colors hover:bg-[#4629CC]"
          >
            {isRtl ? 'تسجيل الدخول السريع' : 'Quick Sign In'}
          </Link>

          <div className="my-3.5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-[#8C857B]">
            <span className="h-px flex-1 bg-[#EAE5DC]" />
            <span>{isRtl ? 'أو' : 'OR'}</span>
            <span className="h-px flex-1 bg-[#EAE5DC]" />
          </div>

          <form onSubmit={handleQuickLogin} className="space-y-2.5">
            <div className="relative flex items-center">
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setNeedsPassword(false);
                }}
                placeholder={isRtl ? 'رقم الهاتف' : 'Phone number'}
                className="h-11 w-full rounded-lg border border-[#D8D1C4] bg-white pe-12 ps-3.5 text-sm text-[#1C2B45] outline-none placeholder:text-[#7E8898] focus:border-[#1C2B45]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="absolute end-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-[#1C2B45] transition-colors hover:bg-[#F1EFE9] disabled:opacity-45"
                aria-label={isRtl ? 'متابعة' : 'Continue'}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                >
                  {isRtl ? (
                    <>
                      <line x1="19" y1="12" x2="5" y2="12" />
                      <polyline points="12 19 5 12 12 5" />
                    </>
                  ) : (
                    <>
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </>
                  )}
                </svg>
              </button>
            </div>

            {needsPassword ? (
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRtl ? 'كلمة المرور' : 'Password'}
                className="h-10 w-full rounded-lg border border-[#D8D1C4] bg-white px-3.5 text-sm text-[#1C2B45] outline-none focus:border-[#1C2B45]"
              />
            ) : null}

            {errorMsg ? (
              <p className="text-xs font-medium text-[#945D5E]">{errorMsg}</p>
            ) : null}

            <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-[#465368]">
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#B4A893] accent-[#1C2B45]"
              />
              <span>
                {isRtl
                  ? 'أرسل لي أحدث العروض والوصفات'
                  : 'Email me with news and offers'}
              </span>
            </label>
          </form>
        </div>
      )}

      {/* Bordered Grouped Account Links (matching Farmison screenshot) */}
      <div className="mt-4 overflow-hidden rounded-xl border border-[#E6E2D8] divide-y divide-[#EAE5DC]">
        {navItems.map((item) => (
          <Link
            key={item.label}
            to={item.to}
            reloadDocument={item.reloadDoc}
            onClick={onClose}
            className="block bg-white px-4 py-3 text-[15px] text-[#1C2B45] transition-colors hover:bg-[#F9F9F8] hover:text-[#945D5E]"
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
};

export default FarmisonAccountPopover;
