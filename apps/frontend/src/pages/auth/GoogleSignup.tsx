import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, Phone } from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";
import { AuthNotice, AuthSurface } from "../../components/auth/AuthSurface";
import { getApiUrl } from "../../config/environment";
import { resolvePostAuthDestination } from "../../utils/postAuthRouting";
import { trackPlatformSiteLogin } from "../../utils/platformSiteMetaPixel";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

interface Specialty {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
}

interface GoogleSignupState {
  idToken?: string;
  profile?: {
    email: string;
    firstName: string;
    lastName: string;
    picture?: string | null;
  };
}

const readSignupProfile = (token: string | null) => {
  if (!token) return null;
  try {
    const payloadBase64 = token.split(".")[1];
    if (!payloadBase64) return null;
    const base64 = payloadBase64.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64)) as Record<string, unknown>;
    if (!payload?.email) return null;
    return {
      email: String(payload.email),
      firstName: String(payload.firstName || ""),
      lastName: String(payload.lastName || ""),
      picture: (payload.picture as string | null) || null,
    };
  } catch {
    return null;
  }
};

/**
 * تسجيل تاجر جديد بجوجل: البريد والاسم جايين موثّقين من جوجل،
 * فبنطلب بس اسم الشركة + الموبايل + النشاط (اختياري) قبل ما ننشئ الشركة والتجربة.
 */
const GoogleSignup: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { registerWithGoogle } = useAuth();

  const state = (location.state || null) as GoogleSignupState | null;
  const searchParams = new URLSearchParams(location.search);
  const signupToken = searchParams.get("signup");
  // تدفّق الـ redirect بيبعت signup token في الرابط؛ الـ state.idToken باقي من تدفّق الـ ID token
  const credential = signupToken || state?.idToken || null;
  const profile = state?.profile || (signupToken ? readSignupProfile(signupToken) : null);

  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [specialtySlug, setSpecialtySlug] = useState("");
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!credential) {
      navigate("/auth/login", { replace: true });
    }
  }, [credential, navigate]);

  useEffect(() => {
    let alive = true;
    fetch(`${getApiUrl()}/auth/business-specialties`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (alive && Array.isArray(payload?.data?.items)) {
          setSpecialties(payload.data.items);
        }
      })
      .catch(() => {
        /* النشاط اختياري — لو فشل التحميل الفورم بيفضل شغال */
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!credential || isLoading) return;

    if (!companyName.trim() || !phone.trim()) {
      setError("اسم الشركة ورقم الموبايل مطلوبين");
      return;
    }

    try {
      setIsLoading(true);
      setError("");

      const user = await registerWithGoogle({
        signupToken: credential,
        companyName: companyName.trim(),
        phone: phone.trim(),
        businessSpecialtySlug: specialtySlug || undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });

      const destination = resolvePostAuthDestination(user);
      trackPlatformSiteLogin({
        destination,
        role: user?.role || "UNKNOWN",
      });
      navigate(destination, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "فشل إنشاء الحساب، جرّب تاني",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const displayName = [profile?.firstName, profile?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return (
    <AuthSurface
      title="أنشئ مساحة عملك بجوجل"
      description="اسم الشركة ورقم الموبايل لإتمام التسجيل."
      eyebrow={t("auth.secureSignIn")}
      footer={
        <div className="elite-form-link-row">
          <span>عندك حساب بالفعل؟</span>
          <Link to="/auth/login" className="elite-form-link">
            سجّل الدخول
          </Link>
        </div>
      }
    >
      {error ? (
        <AuthNotice variant="error" title="تعذر إنشاء الحساب">
          {error}
        </AuthNotice>
      ) : null}

      {profile?.email ? (
        <div className="elite-google-identity">
          {profile.picture ? (
            <img src={profile.picture} alt={displayName || profile.email} referrerPolicy="no-referrer" />
          ) : (
            <span className="elite-google-identity-initial" aria-hidden="true">
              {(displayName || profile.email).charAt(0)}
            </span>
          )}
          <div className="min-w-0">
            {displayName ? <p className="elite-google-identity-name">{displayName}</p> : null}
            <p className="elite-google-identity-email">{profile.email}</p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="elite-form-content">
        <div className="elite-input-group">
          <label htmlFor="companyName" className="elite-label">
            اسم الشركة
          </label>
          <div className="elite-input-wrapper">
            <input
              id="companyName"
              name="companyName"
              type="text"
              value={companyName}
              onChange={(event) => {
                setCompanyName(event.target.value);
                if (error) setError("");
              }}
              required
              disabled={isLoading}
              className="elite-input"
              placeholder="مثال: متجر نور"
            />
            <Building2 className="elite-input-icon" />
          </div>
        </div>

        <div className="elite-input-group">
          <label htmlFor="phone" className="elite-label">
            رقم الموبايل
          </label>
          <div className="elite-input-wrapper">
            <input
              id="phone"
              name="phone"
              type="tel"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                if (error) setError("");
              }}
              required
              disabled={isLoading}
              className="elite-input"
              placeholder="01xxxxxxxxx"
              autoComplete="tel"
            />
            <Phone className="elite-input-icon" />
          </div>
        </div>

        {specialties.length > 0 ? (
          <div className="elite-input-group">
            <label htmlFor="specialtySlug" className="elite-label">
              نشاط الشركة
            </label>
            <select
              id="specialtySlug"
              name="specialtySlug"
              className="elite-select"
              value={specialtySlug}
              onChange={(event) => setSpecialtySlug(event.target.value)}
              disabled={isLoading}
            >
              <option value="">اختياري — أحدده بعدين</option>
              {specialties.map((specialty) => (
                <option key={specialty.id} value={specialty.slug}>
                  {specialty.nameAr || specialty.nameEn}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <button
          type="submit"
          className="elite-submit-button"
          disabled={isLoading || !companyName.trim() || !phone.trim()}
        >
          {isLoading ? (
            <>
              <LoadingSpinner size="sm" color="white" />
              <span>جاري إنشاء الحساب...</span>
            </>
          ) : (
            "إنشاء الحساب"
          )}
        </button>
      </form>
    </AuthSurface>
  );
};

export default GoogleSignup;
