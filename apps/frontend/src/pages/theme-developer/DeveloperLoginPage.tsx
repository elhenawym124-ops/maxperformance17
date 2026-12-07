import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Code2, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../hooks/useAuthSimple";
import { themeMarketplaceService } from "../../services/themeMarketplaceService";
import { tokenManager } from "../../utils/tokenManager";

export default function DeveloperLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isLoading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const searchParams = new URLSearchParams(location.search);
  const rawNext = searchParams.get("next");
  const nextPath =
    rawNext &&
    rawNext.startsWith("/") &&
    !rawNext.startsWith("//") &&
    (rawNext.startsWith("/developer") || rawNext.startsWith("/theme-developer")) &&
    !rawNext.startsWith("/developer/login") &&
    !rawNext.startsWith("/developer/register")
      ? rawNext
      : "/developer/themes";

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      navigate(nextPath, { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate, nextPath]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("أدخل البريد الإلكتروني وكلمة المرور");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await themeMarketplaceService.loginDeveloperAccount({
        email: email.trim(),
        password,
      });
      if (result.refreshToken) {
        tokenManager.setRefreshToken(result.refreshToken);
      }
      await login(result.user as unknown as Parameters<typeof login>[0], result.token);
      toast.success("تم تسجيل الدخول إلى بوابة المطورين");
      navigate(nextPath, { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "تعذر تسجيل الدخول، تأكد من البريد وكلمة المرور",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="flex min-h-screen flex-col bg-muted/25">
      <header className="border-b border-white/10 bg-petrol text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/developer" className="flex items-center gap-2 text-sm font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-white/10 text-emerald-300">
              <Code2 className="size-4" />
            </span>
            <span>
              MaxP <span className="font-normal text-white/70">partners</span>
            </span>
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <Link to="/developer/docs" className="text-white/80 hover:text-white">
              التوثيق
            </Link>
            <Link
              to="/developer/register"
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
            >
              إنشاء حساب مطور
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10">
        <div className="w-full rounded-2xl border border-border/70 bg-card p-6 shadow-sm md:p-8">
          <h1 className="text-xl font-bold text-foreground">دخول بوابة المطورين</h1>
          <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
            سجّل دخولك بحساب المطور المستقل — أو بحسابك الحالي على MaxP — لرفع القوالب ومتابعة المراجعة.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="dev-login-email" className="mb-1.5 block text-xs font-medium">
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="dev-login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="developer@studio.com"
                  className="w-full rounded-xl border border-border bg-background py-2.5 pe-3 ps-9 text-sm outline-none focus:border-petrol"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="dev-login-password" className="text-xs font-medium">
                  كلمة المرور
                </label>
                <Link
                  to="/auth/forgot-password?from=developer"
                  className="text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  نسيت كلمة المرور؟
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="dev-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-border bg-background py-2.5 pe-9 ps-9 text-sm outline-none focus:border-petrol"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? "جارٍ تسجيل الدخول…" : "دخول لبوابة المطورين"}
            </button>
          </form>

          <div className="mt-5 border-t border-border/70 pt-4 text-center text-xs text-muted-foreground">
            <span>
              جديد في{" "}
              <span dir="ltr" className="inline-block font-medium text-foreground">
                MaxP Partners
              </span>
              ؟
            </span>{" "}
            <Link to="/developer/register" className="font-medium text-emerald-700 hover:underline">
              أنشئ حساب مطور مستقل
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
