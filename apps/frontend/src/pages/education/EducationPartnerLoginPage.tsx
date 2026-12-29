import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, User } from "lucide-react";
import { AuthNotice, AuthSurface } from "../../components/auth/AuthSurface";
import PortalCompanyPicker from "../../components/auth/PortalCompanyPicker";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import { useCompanyBranding } from "../../hooks/useCompanyBranding";
import { portalLoginError, useExistingPortalSession } from "../../hooks/useExistingPortalSession";
import { buildApiUrl } from "../../utils/urlHelper";
import { portalSessionManager, type PortalCompanyOption } from "../../utils/portalSessionManager";

const HOME = "/education/partner";

export default function EducationPartnerLoginPage() {
  const branding = useCompanyBranding();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [companies, setCompanies] = useState<PortalCompanyOption[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);

  useExistingPortalSession("partner", HOME);

  const signIn = async (chosenCompany?: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(buildApiUrl("education/partner-portal/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...portalSessionManager.getPortalSubdomainHeaders() },
        body: JSON.stringify({ username, password, ...(chosenCompany ? { companyId: chosenCompany } : {}) }),
      });
      const json = await res.json().catch(() => ({}));
      if (json?.requiresCompanySelection) {
        const options = portalSessionManager.normalizePortalCompanyOptions(json.companies);
        if (options.length > 0) {
          setCompanies(options);
          setCompanyId(null);
          return;
        }
      }
      if (!res.ok || !json?.success || !json.data?.token) {
        // The rate limiter answers with an object in `error`.
        throw new Error(json?.message || json?.error?.message || "تعذر تسجيل الدخول");
      }
      const { token, company, partner } = json.data;
      portalSessionManager.savePortalSession({
        role: "partner",
        token,
        companyId: company?.id ?? null,
        companySlug: company?.slug ?? null,
        companyName: company?.name ?? null,
        profile: { username: json.data.username, name: partner?.name ?? null },
      });
      navigate(HOME, { replace: true });
    } catch (err: unknown) {
      setError(portalLoginError(err));
    } finally {
      setLoading(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void signIn();
  };

  return (
    <AuthSurface
      title="بوابة الشريك"
      description="ادخل باسم المستخدم وكلمة المرور"
      eyebrow="تسجيل دخول الشركاء"
      visualBadge="بوابة الشريك"
      visualTitle="حسابك مع المركز"
      visualDescription="طلابك وعمولاتك وروابط الحجز في صفحة واحدة."
      companyLogo={branding.logo}
      companyName={branding.name || null}
      companyAccent={branding.accent || undefined}
    >
      {error ? (
        <AuthNotice variant="error" title="تعذر تسجيل الدخول">
          {error}
        </AuthNotice>
      ) : null}

      {companies.length > 0 ? (
        <PortalCompanyPicker
          variant="auth-surface"
          companies={companies}
          selectedCompanyId={companyId}
          loading={loading}
          onSelect={(id) => {
            setCompanyId(id);
            void signIn(id);
          }}
          onBack={() => {
            setCompanies([]);
            setCompanyId(null);
            setError("");
          }}
        />
      ) : (
        <form onSubmit={submit} className="elite-form-content">
          <div className="elite-input-group">
            <label htmlFor="partner-username" className="elite-label">
              اسم المستخدم
            </label>
            <div className="elite-input-wrapper">
              <input
                id="partner-username"
                name="username"
                type="text"
                dir="ltr"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="elite-input"
                disabled={loading}
                required
              />
              <User className="elite-input-icon" aria-hidden="true" />
            </div>
          </div>
          <div className="elite-input-group">
            <label htmlFor="partner-password" className="elite-label">
              كلمة المرور
            </label>
            <div className="elite-input-wrapper">
              <input
                id="partner-password"
                name="password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="elite-input"
                disabled={loading}
                required
              />
              <button
                type="button"
                className="elite-input-password-toggle"
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                onClick={() => setShowPassword((shown) => !shown)}
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
              <Lock className="elite-input-icon" aria-hidden="true" />
            </div>
          </div>
          <button type="submit" disabled={loading || !username.trim() || !password} className="elite-submit-button">
            {loading ? (
              <>
                <LoadingSpinner size="sm" color="white" />
                <span>جاري الدخول…</span>
              </>
            ) : (
              "دخول"
            )}
          </button>
        </form>
      )}
    </AuthSurface>
  );
}
