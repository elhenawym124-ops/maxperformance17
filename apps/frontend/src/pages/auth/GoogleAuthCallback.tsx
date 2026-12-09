import React, { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuthSimple";
import { AuthSurface } from "../../components/auth/AuthSurface";
import { refreshSessionTokens } from "../../utils/sessionRefresh";
import { resolvePostAuthDestination } from "../../utils/postAuthRouting";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

/**
 * رجوع تدفّق جوجل (redirect): السيرفر بيحط refresh cookie httpOnly
 * وبيرجّع هنا — الصفحة بتستبدل الكوكي بتوكن وصول ثم بتكمّل للمسار الصح.
 */
const GoogleAuthCallback: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshUser } = useAuth();
  const hasRun = useRef(false);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    const complete = async () => {
      const refreshResult = await refreshSessionTokens();
      if (!refreshResult.ok) {
        navigate("/auth/login?google_error=session_failed", { replace: true });
        return;
      }

      const user = await refreshUser();
      if (!user) {
        navigate("/auth/login?google_error=session_failed", { replace: true });
        return;
      }

      navigate(
        resolvePostAuthDestination(user, searchParams.get("next")),
        { replace: true },
      );
    };

    void complete();
  }, [navigate, refreshUser, searchParams]);

  return (
    <AuthSurface
      title="جاري إتمام الدخول"
      description="لحظات ونوجّهك لمساحة العمل."
      eyebrow={t("auth.sessionCheck")}
    >
      <div className="elite-form-content text-center py-12">
        <LoadingSpinner size="lg" color="primary" />
      </div>
    </AuthSurface>
  );
};

export default GoogleAuthCallback;
