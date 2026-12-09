import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getApiUrl, isCapacitorNative } from "../../config/environment";

/**
 * زر «المتابعة بجوجل» — تدفّق OAuth redirect (مش GIS popup).
 *
 * جوجل بترفض الـ popup لو الـ origin مش مسجّل على الـ OAuth client
 * (`The given origin is not allowed for the given client ID`)، بينما تدفّق
 * الـ redirect بيحتاج Redirect URI مسجّل فقط. الزر بيختفي لو الإعداد ناقص
 * أو لو شغالين جوه WebView (جوجل بترفضه).
 */

interface GoogleAuthConfig {
  enabled?: boolean;
  startUrl?: string | null;
}

interface GoogleAuthButtonProps {
  /** المسار اللي المستخدم يرجعلو بعد الدخول (اختياري) */
  nextPath?: string;
  label?: string;
}

const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  nextPath,
  label = "المتابعة باستخدام Google",
}) => {
  const location = useLocation();
  const [startUrl, setStartUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isCapacitorNative()) return;
    let alive = true;

    fetch(`${getApiUrl()}/public/platform/google-auth`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const config: GoogleAuthConfig = payload?.data || {};
        if (alive && config.enabled && typeof config.startUrl === "string" && config.startUrl) {
          setStartUrl(config.startUrl);
        }
      })
      .catch(() => {
        /* الزر بيفضل مخفي لو الإعدادات مش متاحة */
      });

    return () => {
      alive = false;
    };
  }, []);

  if (!startUrl) return null;

  const handleClick = () => {
    const target = nextPath || `${location.pathname}${location.search}`;
    const safeTarget = target.startsWith("/") && !target.startsWith("//") ? target : "";
    const query = safeTarget ? `?next=${encodeURIComponent(safeTarget)}` : "";
    window.location.assign(`${getApiUrl()}${startUrl}${query}`);
  };

  return (
    <>
      <div className="elite-auth-divider">أو</div>
      <button type="button" className="elite-google-button" onClick={handleClick}>
        {label}
      </button>
    </>
  );
};

export default GoogleAuthButton;
