import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Settings,
  UploadCloud,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import {
  themeMarketplaceService,
  type ThemeDeveloperProfile,
} from "../../services/themeMarketplaceService";

type DeveloperPortalLayoutProps = {
  children: ReactNode;
  profile?: ThemeDeveloperProfile | null;
  skipProfileFetch?: boolean;
  hideStatusBanner?: boolean;
};

const NAV_ITEMS = [
  { to: "/developer", label: "نظرة عامة", icon: LayoutDashboard, exact: true, requiresAuth: false },
  { to: "/developer/themes", label: "قوالبي", icon: Palette, exact: false, requiresAuth: true },
  { to: "/developer/submit", label: "تقديم قالب", icon: UploadCloud, exact: false, requiresAuth: true },
  { to: "/developer/docs", label: "التوثيق", icon: BookOpen, exact: false, requiresAuth: false },
  { to: "/developer/payouts", label: "الأرباح", icon: Wallet, exact: false, requiresAuth: true },
  { to: "/developer/settings", label: "الإعدادات", icon: Settings, exact: false, requiresAuth: true },
] as const;

export default function DeveloperPortalLayout({
  children,
  profile: externalProfile,
  skipProfileFetch = false,
  hideStatusBanner = false,
}: DeveloperPortalLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuth();
  const [loadedProfile, setLoadedProfile] = useState<ThemeDeveloperProfile | null | undefined>(
    undefined,
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const shouldFetchProfile = isAuthenticated && !skipProfileFetch && externalProfile === undefined;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!shouldFetchProfile) return;
    let cancelled = false;
    themeMarketplaceService
      .getDeveloperProfile()
      .then((data) => {
        if (!cancelled) setLoadedProfile(data);
      })
      .catch(() => {
        if (!cancelled) setLoadedProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shouldFetchProfile]);

  const profile = externalProfile !== undefined ? externalProfile : loadedProfile;
  const visibleNavItems = NAV_ITEMS.filter((item) => isAuthenticated || !item.requiresAuth);
  const displayName =
    profile?.displayName ||
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.email ||
    "Developer";
  const initial = displayName.charAt(0).toUpperCase();
  const isStandaloneDev = user?.role === "THEME_DEVELOPER";
  const backToPlatformPath =
    user?.role === "SUPER_ADMIN" ? "/super-admin/dashboard" : "/company-dashboard";

  const handleLogout = async () => {
    await logout();
    navigate("/developer/login", { replace: true });
  };

  const isNavItemActive = (item: (typeof NAV_ITEMS)[number]) =>
    item.exact
      ? location.pathname === item.to
      : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);

  return (
    <div dir="rtl" className="flex min-h-screen flex-col bg-muted/25 text-foreground">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-petrol text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-4 2xl:px-6">
          <div className="flex min-w-0 items-center gap-2 xl:gap-3">
            <Link
              to="/developer"
              className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-emerald-300">
                <Code2 className="size-4" />
              </span>
              <span dir="ltr" className="whitespace-nowrap">
                MaxP <span className="font-normal text-white/70">partners</span>
              </span>
              <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-normal text-white/80 2xl:inline-block">
                بوابة المطورين
              </span>
            </Link>

            <nav className="hidden flex-wrap items-center gap-0.5 text-xs lg:flex">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 transition-colors 2xl:gap-1.5 2xl:px-2.5 ${
                      active
                        ? "bg-white/15 font-medium text-white"
                        : "text-white/75 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            <div className="hidden items-center gap-1.5 lg:flex 2xl:gap-2">
              {isAuthenticated && (
                <Link
                  to="/developer/submit"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-2 py-1.5 font-medium text-white shadow-sm hover:bg-emerald-400 2xl:px-2.5"
                >
                  <UploadCloud className="size-3.5" />
                  <span>رفع قالب</span>
                </Link>
              )}
              <Link
                to="/themes"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 px-2 py-1.5 text-white/85 hover:bg-white/10 hover:text-white 2xl:px-2.5"
              >
                <span>معرض القوالب</span>
                <ExternalLink className="size-3" />
              </Link>

              {isAuthenticated ? (
                <>
                  {!isStandaloneDev && (
                    <Link
                      to={backToPlatformPath}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-white/15 px-2 py-1.5 text-white/85 hover:bg-white/10 hover:text-white 2xl:px-2.5"
                    >
                      العودة للمنصة
                    </Link>
                  )}

                  {profile?.status === "ACTIVE" && (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-200">
                      <CheckCircle2 className="size-3" />
                      معتمد
                    </span>
                  )}
                  {profile?.status === "PENDING" && (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-500/20 px-2 py-1 text-[11px] text-amber-200">
                      <Clock className="size-3" />
                      قيد التفعيل
                    </span>
                  )}
                  {profile?.status === "SUSPENDED" && (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-red-500/20 px-2 py-1 text-[11px] text-red-200">
                      <AlertTriangle className="size-3" />
                      موقوف
                    </span>
                  )}

                  <div className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1">
                    <span className="max-w-[92px] truncate text-white/90 2xl:max-w-[120px]">{displayName}</span>
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/15 text-[11px] font-semibold">
                      {initial}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    title="تسجيل الخروج"
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 px-2 py-1.5 text-white/85 hover:bg-white/10 hover:text-white 2xl:px-2.5"
                  >
                    <LogOut className="size-3.5" />
                    <span>خروج</span>
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/developer/login"
                    className="whitespace-nowrap rounded-lg px-3 py-1.5 text-white/85 hover:bg-white/10 hover:text-white"
                  >
                    تسجيل الدخول
                  </Link>
                  <Link
                    to="/developer/register"
                    className="whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                  >
                    إنشاء حساب مطور
                  </Link>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 lg:hidden">
              {isAuthenticated ? (
                <Link
                  to="/developer/submit"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-2.5 py-1.5 font-medium text-white hover:bg-emerald-400"
                >
                  <UploadCloud className="size-3.5" />
                  <span>رفع قالب</span>
                </Link>
              ) : (
                <Link
                  to="/developer/login"
                  className="whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 font-medium text-white hover:bg-emerald-500"
                >
                  دخول
                </Link>
              )}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
                aria-expanded={mobileMenuOpen}
                aria-controls="developer-mobile-drawer"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10"
              >
                {mobileMenuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
              </button>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div
            id="developer-mobile-drawer"
            data-testid="mobile-nav-drawer"
            className="border-t border-white/15 bg-petrol px-4 py-3 text-xs shadow-lg lg:hidden"
          >
            <nav className="grid grid-cols-2 gap-1.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 transition-colors ${
                      active
                        ? "bg-white/15 font-medium text-white"
                        : "text-white/80 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/themes"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-white/85 hover:bg-white/10"
                >
                  <span>معرض القوالب</span>
                  <ExternalLink className="size-3" />
                </Link>
                {isAuthenticated && !isStandaloneDev && (
                  <Link
                    to={backToPlatformPath}
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 text-white/85 hover:bg-white/10"
                  >
                    العودة للمنصة
                  </Link>
                )}
              </div>

              {isAuthenticated ? (
                <div className="flex items-center gap-2">
                  <span className="max-w-[140px] truncate text-white/90">{displayName}</span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1.5 text-white/90 hover:bg-white/10"
                  >
                    <LogOut className="size-3.5" />
                    <span>خروج</span>
                  </button>
                </div>
              ) : (
                <Link
                  to="/developer/register"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                >
                  إنشاء حساب مطور
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {isAuthenticated && !hideStatusBanner && profile !== undefined && (
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 md:px-6">
          {profile === null ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span>
                لم تكمل ملف المطور بعد — أضف اسم الاستوديو وبريد الدعم حتى تتمكن من رفع قوالبك للمراجعة.
              </span>
              <Link
                to="/developer/settings"
                className="rounded-lg bg-amber-900 px-3 py-1.5 font-medium text-white"
              >
                إعداد ملف المطور
              </Link>
            </div>
          ) : profile.status === "PENDING" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span>
                حساب المطور الخاص بك قيد المراجعة والاعتماد من إدارة المنصة. فور التفعيل ستتمكن من رفع القوالب مباشرة.
              </span>
              <Link to="/developer/docs" className="font-medium underline">
                راجع دليل بناء القوالب
              </Link>
            </div>
          ) : profile.status === "SUSPENDED" ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              تم إيقاف حساب المطور مؤقتاً. تواصل مع دعم المنصة لمراجعة الحالة.
            </div>
          ) : null}
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-6">{children}</main>

      <footer className="border-t border-border/70 bg-card/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between md:px-6">
          <span>MaxP Partners · بوابة مطوري القوالب المستقلة</span>
          <div className="flex items-center gap-4">
            <Link to="/developer/docs" className="hover:text-foreground">
              مواصفات القوالب (JSON Spec)
            </Link>
            <Link to="/themes" className="hover:text-foreground">
              متجر القوالب العام
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
