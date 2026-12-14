import React, { useState, useEffect, useRef, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Lock, Mail, Phone, User, Eye, EyeOff, Globe2, Briefcase, ChevronDown, Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuthSimple";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import { AuthNotice, AuthSurface } from "../../components/auth/AuthSurface";
import {
  trackPlatformSiteCompleteRegistration,
  trackPlatformSiteCustomEvent,
  trackPlatformSiteCustomEventWhenReady,
} from "../../utils/platformSiteMetaPixel";
import { getApiUrl } from "../../config/environment";
import {
  type BusinessSpecialty,
  type MarketplaceAppSummary,
  buildTrialDisclosure,
  extractMarketplaceApps,
  formatTrialAmount,
} from "./trialAppsDisclosure";

interface BusinessTypeSelectProps {
  specialties: BusinessSpecialty[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  label: string;
  isArabic: boolean;
  disabled?: boolean;
}

const BusinessTypeSelect: React.FC<BusinessTypeSelectProps> = ({
  specialties, value, onChange, placeholder, label, isArabic, disabled,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = specialties.find((s) => s.id === value);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div className="elite-input-group" ref={ref} style={{ position: "relative" }}>
      <label className="elite-label">{label}</label>
      <div className="elite-input-wrapper">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          style={{
            width: "100%",
            padding: "0.75rem 2.75rem",
            background: "var(--auth-input-bg)",
            border: `1px solid ${open ? "var(--auth-accent)" : "var(--auth-input-border)"}`,
            borderRadius: "0.875rem",
            fontSize: "0.9375rem",
            color: selected ? "var(--auth-text-main)" : "var(--auth-text-muted)",
            textAlign: isArabic ? "right" : "left",
            height: "2.875rem",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: open ? "0 0 0 4px rgba(184,26,26,0.1)" : "none",
            transition: "all 0.2s ease",
          }}
        >
          <span style={{ flex: 1, textAlign: isArabic ? "right" : "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {selected ? (isArabic ? selected.nameAr : selected.nameEn) : placeholder}
          </span>
          <ChevronDown
            size={16}
            style={{
              flexShrink: 0,
              marginInlineStart: "0.5rem",
              color: "var(--auth-text-muted)",
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform 0.2s ease",
            }}
          />
        </button>
        <Briefcase className="elite-input-icon" style={{ [isArabic ? "right" : "left"]: "1rem", pointerEvents: "none" }} />
      </div>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            zIndex: 999,
            marginTop: "0.375rem",
            background: "var(--auth-surface, #1a1a2e)",
            border: "1px solid var(--auth-input-border)",
            borderRadius: "0.875rem",
            boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
            maxHeight: "240px",
            overflowY: "auto",
            padding: "0.375rem",
          }}
        >
          {specialties.map((s) => {
            const isSelected = s.id === value;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => { onChange(s.id); setOpen(false); }}
                style={{
                  width: "100%",
                  padding: "0.625rem 0.875rem",
                  background: isSelected ? "rgba(184,26,26,0.15)" : "transparent",
                  border: "none",
                  borderRadius: "0.625rem",
                  color: isSelected ? "var(--auth-accent)" : "var(--auth-text-main)",
                  fontSize: "0.9rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  textAlign: isArabic ? "right" : "left",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.05)"; }}
                onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
              >
                <span>{isArabic ? s.nameAr : s.nameEn}</span>
                {isSelected && <Check size={14} style={{ flexShrink: 0, color: "var(--auth-accent)" }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const NEW_ACCOUNT_DESTINATION = "/company-dashboard";

const extractErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as any).response;
    if (response?.data?.errors?.length) return response.data.errors[0];
    if (response?.data?.message) return response.data.message;
  }
  return fallback;
};

const TRIAL_DAYS = 0;

const copyByLanguage = {
  ar: {
    eyebrow: "New Member Registration",
    footerText: "لديك حساب بالفعل؟",
    login: "تسجيل الدخول",
    visualTitle: <>قُد أعمالك <br /> نحو <span style={{ color: "var(--auth-accent)" }}>المستقبل</span></>,
    labels: {
      fullName: "الاسم بالكامل",
      companyName: "اسم الشركة",
      email: "البريد الإلكتروني",
      phone: "رقم الهاتف",
      password: "كلمة المرور",
      businessType: "نوع النشاط التجاري",
    },
    businessTypePlaceholder: "اختر نوع نشاطك التجاري",
    placeholders: {
      fullName: "أحمد محمد",
      companyName: "مؤسسة الأمل للتجارة",
      email: "name@company.com",
      phone: "01xxxxxxxxx",
    },
    errors: {
      fullName: "اكتب اسمك بالكامل",
      companyName: "اسم الشركة مطلوب",
      email: "البريد الإلكتروني مطلوب",
      password: "كلمة المرور مطلوبة",
      phoneRequired: "رقم الهاتف مطلوب",
      phone: "رقم الهاتف غير صحيح (01xxxxxxxxx)",
      register: "فشل في إنشاء الحساب",
    },
    submitLoading: "جاري الإنشاء...",
    errorTitle: "خطأ في التسجيل",
    languageButton: "English",
  },
  en: {
    eyebrow: "New Member Registration",
    footerText: "Already have an account?",
    login: "Log in",
    visualTitle: <>Run your business <br /> with a <span style={{ color: "var(--auth-accent)" }}>focused toolkit</span></>,
    labels: {
      fullName: "Full name",
      companyName: "Company name",
      email: "Email",
      phone: "Phone",
      password: "Password",
      businessType: "Business type",
    },
    businessTypePlaceholder: "Select your business type",
    placeholders: {
      fullName: "Ahmed Mohamed",
      companyName: "Al Amal Trading Est.",
      email: "name@company.com",
      phone: "01xxxxxxxxx",
    },
    errors: {
      fullName: "Enter your full name",
      companyName: "Company name is required",
      email: "Email is required",
      password: "Password is required",
      phoneRequired: "Phone number is required",
      phone: "Invalid Egyptian phone number (01xxxxxxxxx)",
      register: "Failed to create account",
    },
    submitLoading: "Creating...",
    errorTitle: "Registration error",
    languageButton: "العربية",
  },
};

const Register: React.FC = () => {
  const { t, i18n } = useTranslation();
  const language = i18n.language?.startsWith("en") ? "en" : "ar";
  const isArabic = language === "ar";
  const copy = {
    ...copyByLanguage[language],
    title: isArabic ? "تسجيل حساب جديد" : "New Account",
    description: isArabic
      ? "أنشئ حسابك وابدأ رحلة التحول الرقمي"
      : "Create your account and start your digital transformation journey",
    visualBadge: "Business OS",
    visualDescription: isArabic
      ? "منصة متكاملة تدير بها مبيعاتك، مخازنك، موظفيك، والتسويق — كل شيء في نظام واحد"
      : "An integrated platform to manage sales, inventory, HR, and marketing — all in one system",
    stats: [
      { label: isArabic ? "بدون بطاقة بنكية" : "No Card Required", value: isArabic ? "ابدأ فوراً" : "Start Now" },
      { label: isArabic ? "غير محدود" : "Unlimited", value: isArabic ? "موظفين" : "Employees" },
    ],
    submit: isArabic ? "إنشاء حساب" : "Create Account",
  };
  const [searchParams] = useSearchParams();
  const partnerCode = searchParams.get("partner") || undefined;
  const theme = searchParams.get("theme") || undefined;
  const landingBundle = searchParams.get("landingBundle") || undefined;
  // utm_* captured by the server-level middleware (maxp_utm cookie) — sent
  // back explicitly so the attribution survives even without cookies.
  const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
  const source = searchParams.get("source") || undefined;
  const utm: Record<string, string> = {};
  utmKeys.forEach((k) => {
    const v = searchParams.get(k);
    if (v) utm[k] = v;
  });

  const hasTrackedViewRef = useRef(false);
  useEffect(() => {
    if (hasTrackedViewRef.current) return;

    const payload = {
      source: source || null,
      landingBundle: landingBundle || null,
      utm_source: utm.utm_source || null,
    };

    const cleanup = trackPlatformSiteCustomEventWhenReady(
      "RegisterView",
      payload,
      "auth_register_view",
      6,
      500
    );

    hasTrackedViewRef.current = true;
    return cleanup;
  }, [source, landingBundle, utm.utm_source]);

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [specialties, setSpecialties] = useState<BusinessSpecialty[]>([]);
  const [defaultTrialDays, setDefaultTrialDays] = useState<number>(0);
  const [marketplaceApps, setMarketplaceApps] = useState<MarketplaceAppSummary[]>([]);
  const [marketplaceStatus, setMarketplaceStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [trialConsent, setTrialConsent] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    companyName: "",
    email: "",
    password: "",
    phone: "",
    businessSpecialtyId: "",
  });

  useEffect(() => {
    let active = true;

    fetch(`${getApiUrl()}/auth/business-specialties`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json) => {
        if (!active) return;
        const trialDaysValue = Number(json?.data?.defaultTrialDays);
        if (Number.isFinite(trialDaysValue) && trialDaysValue > 0) {
          setDefaultTrialDays(trialDaysValue);
        }
        if (json?.data?.items) {
          const items: BusinessSpecialty[] = json.data.items;
          setSpecialties(items);
          if (landingBundle) {
            const ecom = items.find((s) => s.slug === "ecommerce-retail" || s.slug === "retail" || s.slug === "store");
            if (ecom) {
              setFormData((prev) => ({ ...prev, businessSpecialtyId: ecom.id }));
            }
          }
        }
      })
      .catch(() => {});

    if (!landingBundle) {
      setMarketplaceStatus("loading");
      fetch(`${getApiUrl()}/marketplace/apps?limit=500`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((json) => {
          if (!active) return;
          const apps = extractMarketplaceApps(json);
          setMarketplaceApps(apps);
          setMarketplaceStatus(apps.length > 0 ? "ready" : "error");
        })
        .catch(() => {
          if (!active) return;
          setMarketplaceStatus("error");
        });
    }

    return () => {
      active = false;
    };
  }, [landingBundle]);

  const selectedSpecialty = useMemo(
    () => specialties.find((s) => s.id === formData.businessSpecialtyId) || null,
    [specialties, formData.businessSpecialtyId],
  );

  const trialDisclosure = useMemo(
    () =>
      buildTrialDisclosure(selectedSpecialty, marketplaceApps, {
        landingBundle,
        marketplaceFailed: marketplaceStatus === "error",
      }),
    [selectedSpecialty, marketplaceApps, landingBundle, marketplaceStatus],
  );

  const { register: registerUser } = useAuth();
  const navigate = useNavigate();

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    if (error) setError("");
  };

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!formData.fullName.trim()) errors.fullName = copy.errors.fullName;
    if (!formData.companyName.trim()) errors.companyName = copy.errors.companyName;
    if (!formData.email.trim()) errors.email = copy.errors.email;
    if (!formData.password) errors.password = copy.errors.password;
    if (!formData.phone.trim()) {
      errors.phone = copy.errors.phoneRequired;
    } else {
      const phoneClean = formData.phone.replace(/\s+/g, "");
      const egyptPhoneRegex = /^(\+20|0020|0)?1[0125][0-9]{8}$/;
      if (!egyptPhoneRegex.test(phoneClean)) errors.phone = copy.errors.phone;
    }
    if (trialDisclosure.requiresConsent && !trialConsent) {
      errors.trialConsent = t("auth.trialDisclosure.consentRequired");
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    trackPlatformSiteCustomEventWhenReady(
      "RegisterSubmit",
      {
        source: source || null,
        landingBundle: landingBundle || null,
        utm_source: utm.utm_source || null,
      },
      "auth_register_submit"
    );
    if (!validate()) {
      trackPlatformSiteCustomEventWhenReady(
        "RegisterError",
        { errorCode: "VALIDATION_ERROR" },
        "auth_register_error"
      );
      return;
    }
    try {
      setIsLoading(true);
      setError("");

      const nameParts = formData.fullName.trim().split(/\s+/);
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || firstName;

      const userData = await registerUser({
        firstName,
        lastName,
        companyName: formData.companyName,
        email: formData.email,
        password: formData.password,
        phone: formData.phone || undefined,
        partnerCode,
        businessSpecialtyId: formData.businessSpecialtyId || undefined,
        landingBundle,
        utm: Object.keys(utm).length > 0 ? utm : undefined,
      });
      const urlParams = new URLSearchParams(window.location.search);
      const redirectParam = urlParams.get("redirect");
      const source = urlParams.get("source");
      const action = urlParams.get("action");
      const postAuthDest =
        userData?.role === "MERCHANT"
          ? "/merchant-portal"
          : userData?.role === "AFFILIATE"
            ? "/affiliates/dashboard"
            : userData?.role === "SUPER_ADMIN"
              ? "/super-admin/dev-dashboard"
              : NEW_ACCOUNT_DESTINATION;

      const SOURCE_TO_BUNDLE: Record<string, string> = {
        messaging: "messaging-bundle",
        "ai-inbox": "ai-inbox-bundle",
        clothing: "store-complete-bundle",
        "store-complete-bundle": "store-complete-bundle",
        "complete-store-bundle": "store-complete-bundle",
      };

      const token = localStorage.getItem("accessToken");

      if (action === "free" && source && SOURCE_TO_BUNDLE[source] && token) {
        try {
          const res = await fetch(`${getApiUrl()}/platform-subscription/lp-activate`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ bundleSlug: SOURCE_TO_BUNDLE[source] }),
          });
          const data = await res.json();
          navigate(data.success ? "/admin/agent-profiles?tab=chat" : (redirectParam || postAuthDest || NEW_ACCOUNT_DESTINATION), { replace: true });
        } catch {
          navigate(postAuthDest || NEW_ACCOUNT_DESTINATION, { replace: true });
        }
      } else if (action === "paid" && source && SOURCE_TO_BUNDLE[source] && token) {
        try {
          const bundleSlug = SOURCE_TO_BUNDLE[source];
          const checkoutEndpoint = bundleSlug === "store-complete-bundle"
            ? `${getApiUrl()}/marketplace/bundles/${bundleSlug}/checkout`
            : `${getApiUrl()}/platform-subscription/lp-checkout`;
          const redirectSuccessUrl = `${window.location.origin}/subscription?status=success&bundle=${bundleSlug}`;
          const res = await fetch(checkoutEndpoint, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              bundleSlug,
              redirectUrl: redirectSuccessUrl,
            }),
          });
          const data = await res.json();
          const targetSessionUrl = data.sessionUrl || data.data?.sessionUrl;
          if (targetSessionUrl) {
            window.location.href = targetSessionUrl;
            return;
          }
          else navigate(postAuthDest || NEW_ACCOUNT_DESTINATION, { replace: true });
        } catch {
          navigate(postAuthDest || NEW_ACCOUNT_DESTINATION, { replace: true });
        }
      } else {
        const isValidRedirect = redirectParam && redirectParam !== "/" && (!redirectParam.startsWith("/lp/") || Boolean(landingBundle));
        const sourceRedirect = source === "ai-inbox" ? "/marketplace/bundle/ai-inbox-bundle" : null;
        const redirectPath = (isValidRedirect ? redirectParam : null) || sourceRedirect || postAuthDest || NEW_ACCOUNT_DESTINATION;
        const isInternalTestEmail = formData.email.trim().toLowerCase().endsWith("@maxp.online");
        if (!isInternalTestEmail) {
          trackPlatformSiteCompleteRegistration("auth_register", { destination: redirectPath, role: userData?.role || "UNKNOWN" });
        }
        setTimeout(() => navigate(redirectPath, { replace: true }), 100);
      }
    } catch (err: any) {
      const errorCode = err?.errorCode || (err?.message?.includes("التحقق") ? "VALIDATION_ERROR" : "REGISTRATION_FAILED");
      trackPlatformSiteCustomEventWhenReady(
        "RegisterError",
        { errorCode: String(errorCode) },
        "auth_register_error"
      );
      setError(extractErrorMessage(err, copy.errors.register));
    } finally {
      setIsLoading(false);
    }
  };

  const toggleLanguage = async () => {
    const nextLanguage = isArabic ? "en" : "ar";
    await i18n.changeLanguage(nextLanguage);
    localStorage.setItem("language", nextLanguage);
    document.documentElement.dir = nextLanguage === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = nextLanguage;
  };

  return (
    <AuthSurface
      title={copy.title}
      description={copy.description}
      eyebrow={copy.eyebrow}
      wide
      theme={theme}
      dir={isArabic ? "rtl" : "ltr"}
      footer={
        <div className="elite-form-link-row">
          <span>{copy.footerText}</span>
          <Link to="/auth/login" className="elite-form-link">{copy.login}</Link>
        </div>
      }
      visualTitle={copy.visualTitle}
      visualDescription={copy.visualDescription}
      visualBadge={copy.visualBadge}
      visualStats={[
        {
          label: copy.stats[0]?.label || "",
          value: copy.stats[0]?.value || "",
        },
        {
          label: copy.stats[1]?.label || "",
          value: copy.stats[1]?.value || "",
        },
      ]}
    >
      <div className="mb-5 flex justify-end">
        <button
          type="button"
          onClick={() => void toggleLanguage()}
          className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm font-semibold text-slate-300 transition hover:border-[var(--auth-accent)] hover:text-[var(--auth-accent)]"
        >
          <Globe2 size={16} />
          {copy.languageButton}
        </button>
      </div>

      {error && <AuthNotice variant="error" title={copy.errorTitle}>{error}</AuthNotice>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="elite-input-group">
          <label className="elite-label">{copy.labels.fullName}</label>
          <div className="elite-input-wrapper">
            <input name="fullName" type="text" value={formData.fullName} onChange={handleChange} required className={`elite-input ${fieldErrors.fullName ? "elite-input-error" : ""}`} placeholder={copy.placeholders.fullName} disabled={isLoading} />
            <User className="elite-input-icon" />
          </div>
          {fieldErrors.fullName && <p className="elite-field-error">{fieldErrors.fullName}</p>}
        </div>

        <div className="elite-input-group">
          <label className="elite-label">{copy.labels.companyName}</label>
          <div className="elite-input-wrapper">
            <input name="companyName" type="text" value={formData.companyName} onChange={handleChange} required className={`elite-input ${fieldErrors.companyName ? "elite-input-error" : ""}`} placeholder={copy.placeholders.companyName} disabled={isLoading} />
            <Building2 className="elite-input-icon" />
          </div>
          {fieldErrors.companyName && <p className="elite-field-error">{fieldErrors.companyName}</p>}
        </div>

        <div className="elite-input-group">
          <label className="elite-label">{copy.labels.email}</label>
          <div className="elite-input-wrapper">
            <input name="email" type="email" value={formData.email} onChange={handleChange} required className={`elite-input ${fieldErrors.email ? "elite-input-error" : ""}`} placeholder={copy.placeholders.email} disabled={isLoading} />
            <Mail className="elite-input-icon" />
          </div>
          {fieldErrors.email && <p className="elite-field-error">{fieldErrors.email}</p>}
        </div>

        <div className="elite-input-group">
          <label className="elite-label">{copy.labels.phone}</label>
          <div className="elite-input-wrapper">
            <input name="phone" type="tel" value={formData.phone} onChange={handleChange} required className={`elite-input ${fieldErrors.phone ? "elite-input-error" : ""}`} placeholder={copy.placeholders.phone} disabled={isLoading} />
            <Phone className="elite-input-icon" />
          </div>
          {fieldErrors.phone && <p className="elite-field-error">{fieldErrors.phone}</p>}
        </div>

        {specialties.length > 0 && !landingBundle && (
          <BusinessTypeSelect
            specialties={specialties}
            value={formData.businessSpecialtyId}
            onChange={(id) => {
              setFormData((prev) => ({ ...prev, businessSpecialtyId: id }));
              setTrialConsent(false);
              if (fieldErrors.trialConsent) {
                setFieldErrors((prev) => ({ ...prev, trialConsent: "" }));
              }
            }}
            placeholder={copy.businessTypePlaceholder}
            label={copy.labels.businessType}
            isArabic={isArabic}
            disabled={isLoading}
          />
        )}

        <div className="elite-input-group">
          <label className="elite-label">{copy.labels.password}</label>
          <div className="elite-input-wrapper">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              value={formData.password}
              onChange={handleChange}
              required
              className={`elite-input ${fieldErrors.password ? "elite-input-error" : ""}`}
              placeholder="••••••••"
              disabled={isLoading}
            />
            <button type="button" className="elite-input-password-toggle" onClick={() => setShowPassword(!showPassword)}>
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
            <Lock className="elite-input-icon" />
          </div>
          {fieldErrors.password && <p className="elite-field-error">{fieldErrors.password}</p>}
        </div>

        {trialDisclosure.shouldDisclose && (
          <section
            data-testid="trial-apps-disclosure"
            className="elite-input-group rounded-xl border p-3 sm:p-4 text-start"
            style={{
              background: "var(--auth-input-bg)",
              borderColor: fieldErrors.trialConsent
                ? "var(--auth-accent)"
                : "var(--auth-input-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <p className="text-sm font-semibold" style={{ color: "var(--auth-text-main)" }}>
                {t("auth.trialDisclosure.title", { count: trialDisclosure.appCount })}
              </p>
              {defaultTrialDays > 0 && (
                <span
                  className="rounded-full border border-white/10 px-2.5 py-0.5 text-xs tabular-nums"
                  style={{ color: "var(--auth-text-muted)" }}
                >
                  {t("auth.trialDisclosure.trialPeriod", { days: defaultTrialDays })}
                </span>
              )}
            </div>

            <div className="py-2.5 border-b border-white/10">
              {marketplaceStatus === "loading" ? (
                <p className="text-xs" style={{ color: "var(--auth-text-muted)" }}>
                  {t("auth.trialDisclosure.loading")}
                </p>
              ) : trialDisclosure.pricesAvailable ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                  <span style={{ color: "var(--auth-text-muted)" }}>
                    {t("auth.trialDisclosure.monthlyTotalLabel")}
                  </span>
                  <span
                    data-testid="trial-apps-monthly-total"
                    className="font-bold tabular-nums"
                    style={{ color: "var(--auth-text-main)" }}
                  >
                    {t("auth.trialDisclosure.pricePerMonth", {
                      price: formatTrialAmount(trialDisclosure.monthlyTotal),
                    })}
                  </span>
                </div>
              ) : (
                <p className="text-xs" style={{ color: "var(--auth-text-muted)" }}>
                  {t("auth.trialDisclosure.pricesUnavailable")}
                </p>
              )}
            </div>

            <ul className="max-h-44 overflow-y-auto divide-y divide-white/10 py-1">
              {trialDisclosure.apps.map((app) => (
                <li
                  key={app.slug}
                  data-testid={`trial-app-${app.slug}`}
                  className="flex items-center justify-between gap-2 py-1.5 text-xs"
                >
                  <span className="truncate" style={{ color: "var(--auth-text-main)" }}>
                    {app.name}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {app.isPayPerUse && (
                      <span
                        className="rounded-md border border-white/15 px-1.5 py-0.5 text-[11px]"
                        style={{ color: "var(--auth-accent-text)" }}
                      >
                        {t("auth.trialDisclosure.payPerUseBadge")}
                      </span>
                    )}
                    {app.priceKnown && (
                      <span className="tabular-nums" style={{ color: "var(--auth-text-muted)" }}>
                        {app.monthlyPrice > 0
                          ? t("auth.trialDisclosure.pricePerMonth", {
                              price: formatTrialAmount(app.monthlyPrice),
                            })
                          : !app.isPayPerUse
                            ? t("auth.trialDisclosure.freeLabel")
                            : null}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-2.5 pt-2.5 border-t border-white/10">
              <label
                htmlFor="trial-apps-consent"
                className="flex items-start gap-2.5 cursor-pointer text-xs sm:text-sm select-none"
                style={{ color: "var(--auth-text-main)" }}
              >
                <input
                  id="trial-apps-consent"
                  name="trialConsent"
                  type="checkbox"
                  checked={trialConsent}
                  onChange={(event) => {
                    setTrialConsent(event.target.checked);
                    if (fieldErrors.trialConsent) {
                      setFieldErrors((prev) => ({ ...prev, trialConsent: "" }));
                    }
                  }}
                  disabled={isLoading}
                  required
                  aria-invalid={Boolean(fieldErrors.trialConsent)}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer"
                  style={{ accentColor: "var(--auth-accent)" }}
                />
                <span>{t("auth.trialDisclosure.consentLabel")}</span>
              </label>
              {fieldErrors.trialConsent && (
                <p className="elite-field-error" role="alert">
                  {fieldErrors.trialConsent}
                </p>
              )}
            </div>
          </section>
        )}

        <button type="submit" disabled={isLoading} className="elite-submit-button">
          {isLoading ? (
            <>
              <LoadingSpinner size="sm" color="white" />
              <span>{copy.submitLoading}</span>
            </>
          ) : (
            copy.submit
          )}
        </button>
      </form>
    </AuthSurface>
  );
};

export default Register;
