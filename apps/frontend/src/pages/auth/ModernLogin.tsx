import { useTranslation } from 'react-i18next';
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuthSimple";
import { AuthNotice, AuthSurface } from "../../components/auth/AuthSurface";
import { trackPlatformSiteLogin } from "../../utils/platformSiteMetaPixel";
import { getPostAuthDestination } from "../../utils/authRouting";
import { Lock, Mail, Eye, EyeOff, Smartphone } from "lucide-react";
import { resolvePostAuthDestination } from "../../utils/postAuthRouting";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import { AppInstallActions } from "../../components/common/AppInstallActions";
import GoogleAuthButton from "../../components/auth/GoogleAuthButton";

interface LoginFormData {
  email: string;
  password: string;
  rememberMe: boolean;
}

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  disabled: "تسجيل الدخول بجوجل غير مفعّل حاليًا",
  access_denied: "تم إلغاء الدخول بجوجل",
  user_inactive: "الحساب غير مفعل",
  no_company: "الحساب غير مرتبط بشركة",
  company_inactive: "حساب الشركة غير مفعل",
  two_factor_required:
    "هذا الحساب محمي بالتحقق بخطوتين — سجّل الدخول بالبريد الإلكتروني وكلمة المرور",
};

const googleErrorMessage = (code: string) =>
  GOOGLE_ERROR_MESSAGES[code] || "تعذر إتمام الدخول بجوجل، جرّب تاني";

interface ModernLoginProps {
  /** Shows the same sign-in as a portal's own page, without the options meant for company staff. */
  portal?: Omit<React.ComponentProps<typeof AuthSurface>, "children">;
}

const ModernLogin: React.FC<ModernLoginProps> = ({ portal }) => {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [formData, setFormData] = useState<LoginFormData>({
    email: "",
    password: "",
    rememberMe: false,
  });

  const { login, isAuthenticated, isLoading: isAuthLoading, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const nextParam = searchParams.get("next");
  const stateFrom = location.state?.from;
  const stateFromStr = stateFrom
    ? typeof stateFrom === "string"
      ? stateFrom
      : `${stateFrom.pathname || ""}${stateFrom.search || ""}${stateFrom.hash || ""}`
    : null;
  const rawFrom = stateFromStr || nextParam || null;
  const fromPath =
    rawFrom &&
    rawFrom.startsWith("/") &&
    !rawFrom.startsWith("//") &&
    !rawFrom.startsWith("/\\")
      ? rawFrom
      : null;
  const hasNavigatedRef = useRef(false);

  // Single navigation target after login. Guarded by hasNavigatedRef so the
  // effect and handleSubmit can never compete for the redirect.
  useEffect(() => {
    if (hasNavigatedRef.current) return;
    if (!isAuthLoading && isAuthenticated && user) {
      hasNavigatedRef.current = true;
      const dest = resolvePostAuthDestination(user, fromPath);
      navigate(dest, { replace: true });
    }
  }, [isAuthenticated, isAuthLoading, navigate, user, fromPath]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    if (error) setError("");
    if (success) setSuccess("");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!formData.email || !formData.password) {
      setError("يرجى ملء جميع الحقول المطلوبة");
      return;
    }
    if (twoFactorRequired && !twoFactorCode.trim()) {
      setError("اكتب كود التحقق من تطبيق المصادقة");
      return;
    }

    try {
      setIsLoading(true);
      setError("");
      setSuccess("جاري تأكيد بيانات الدخول…");

      const userData = await login({
        ...formData,
        ...(twoFactorRequired ? { twoFactorCode: twoFactorCode.trim() } : {}),
      });
      hasNavigatedRef.current = true;
      const redirectPath = resolvePostAuthDestination(userData, fromPath);

      setSuccess("تم تسجيل الدخول بنجاح، يتم تحويلك الآن…");
      trackPlatformSiteLogin({
        destination: redirectPath,
        role: userData?.role || "UNKNOWN",
      });
      setTimeout(() => navigate(redirectPath, { replace: true }), 800);
    } catch (err: any) {
      const errorCode = err?.code;
      if (errorCode === "TWO_FACTOR_REQUIRED" || errorCode === "TWO_FACTOR_INVALID") {
        setTwoFactorRequired(true);
        setTwoFactorCode("");
      }
      setError(
        err.message ||
          "فشل في تسجيل الدخول. يرجى التحقق من البيانات والمحاولة مرة أخرى",
      );
      setSuccess("");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const code = new URLSearchParams(location.search).get("google_error");
    if (code) setError(googleErrorMessage(code));
  }, [location.search]);

  if (isAuthLoading || (isAuthenticated && user)) {
    return (
      <AuthSurface
        title="جاري التحقق من الجلسة"
        description="نراجع حالة الحساب ونجهّز مساحة العمل المناسبة لك."
        eyebrow={t("auth.sessionCheck")}
        visualTitle="نحن نؤمّن بياناتك"
        visualDescription="تشفير عالي المستوى وأمان فائق لضمان سلامة بيانات شركتك في كل مرة تسجل فيها الدخول."
      >
        <div className="elite-form-content text-center py-12">
          <LoadingSpinner size="lg" color="primary" />
          <p className="mt-6 text-sm text-[color:var(--auth-text-muted)]">ثوانٍ قليلة ويتم توجيهك تلقائيًا.</p>
        </div>
      </AuthSurface>
    );
  }

  return (
    <AuthSurface
      title="الدخول إلى مساحة العمل"
      description="أدخل بريدك وكلمة المرور للوصول إلى لوحة التشغيل الخاصة بك."
      eyebrow={t("auth.secureSignIn")}
      footer={
        portal ? undefined : (
          <div className="elite-form-link-row">
            <span>ليس لديك حساب؟</span>
            <Link to="/auth/register" className="elite-form-link">إنشاء حساب جديد</Link>
          </div>
        )
      }
      {...portal}
    >
      {success ? (
        <AuthNotice variant="success" title="تم التحقق">
          {success}
        </AuthNotice>
      ) : null}

      {error ? (
        <AuthNotice variant="error" title="تعذر تسجيل الدخول">
          {error}
        </AuthNotice>
      ) : null}

      <form onSubmit={handleSubmit} className="elite-form-content">
        <div className="elite-input-group">
          <label htmlFor="email" className="elite-label">
            البريد الإلكتروني
          </label>
          <div className="elite-input-wrapper">
            <input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              spellCheck={false}
              required
              className="elite-input"
              placeholder="name@company.com"
              disabled={isLoading}
            />
            <Mail className="elite-input-icon" />
          </div>
        </div>

        <div className="elite-input-group">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="password" className="elite-label !mb-0">كلمة المرور</label>
            {/* A company's own link serves its store under /auth, so portals go to the platform for this. */}
            <Link
              to={portal ? "https://maxp.online/auth/forgot-password" : "/auth/forgot-password"}
              className="text-sm font-semibold text-[color:var(--auth-accent-text)] hover:underline"
            >
              نسيت كلمة المرور؟
            </Link>
          </div>
          <div className="elite-input-wrapper">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              value={formData.password}
              onChange={handleChange}
              autoComplete="current-password"
              required
              className="elite-input"
              placeholder="••••••••"
              disabled={isLoading}
            />
            <button
              type="button"
              className="elite-input-password-toggle"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
            <Lock className="elite-input-icon" />
          </div>
        </div>

        {twoFactorRequired ? (
          <div className="elite-input-group">
            <label htmlFor="twoFactorCode" className="elite-label">
              كود التحقق
            </label>
            <div className="elite-input-wrapper">
              <input
                id="twoFactorCode"
                name="twoFactorCode"
                type="text"
                autoComplete="one-time-code"
                dir="ltr"
                value={twoFactorCode}
                onChange={(event) => {
                  setTwoFactorCode(event.target.value);
                  if (error) setError("");
                }}
                autoFocus
                required
                className="elite-input"
                placeholder="123456"
                disabled={isLoading}
              />
              <Smartphone className="elite-input-icon" />
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-start mb-6">
          <label htmlFor="remember-me" className="inline-flex items-center gap-2 cursor-pointer text-sm text-[color:var(--auth-text-muted)] select-none">
            <input
              id="remember-me"
              name="rememberMe"
              type="checkbox"
              checked={formData.rememberMe}
              onChange={handleChange}
              className="size-4 rounded border-border accent-[var(--auth-accent)] cursor-pointer"
            />
            <span>تذكرني</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isLoading || !formData.email || !formData.password}
          className="elite-submit-button"
        >
          {isLoading ? (
            <>
              <LoadingSpinner size="sm" color="white" />
              <span>جاري الدخول...</span>
            </>
          ) : (
            portal ? "دخول" : "دخول إلى النظام"
          )}
        </button>
      </form>

      {portal ? null : (
        <>
          <GoogleAuthButton nextPath={fromPath || undefined} />
          <AppInstallActions />
        </>
      )}
    </AuthSurface>
  );
};

export default ModernLogin;
