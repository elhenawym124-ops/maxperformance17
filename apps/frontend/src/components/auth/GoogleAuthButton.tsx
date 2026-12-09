import React, { useEffect, useRef, useState } from "react";
import { getApiUrl, isCapacitorNative } from "../../config/environment";

/**
 * زر «المتابعة بجوجل» عبر Google Identity Services.
 *
 * - الـ Client ID بيجي من الباك إند (`/public/platform/google-auth`).
 *   مش مضبوط؟ الزر بيختفي بالكامل — مفيش زر ميت ولا أخطاء كونسول.
 * - جوه تطبيق Capacitor (WebView) جوجل بترفض OAuth → الزر بيختفي.
 */

type GoogleCredentialResponse = { credential?: string };

interface GoogleAccountsId {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: "popup" | "redirect";
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: "standard" | "icon";
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      shape?: "rectangular" | "pill" | "circle" | "square";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      logo_alignment?: "left" | "center";
      width?: number;
      locale?: string;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

let gisPromise: Promise<void> | null = null;

const loadGoogleScript = (): Promise<void> => {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisPromise = null;
        reject(new Error("تعذر تحميل جوجل"));
      };
      document.head.appendChild(script);
    });
  }
  return gisPromise;
};

interface GoogleAuthButtonProps {
  onCredential: (credential: string) => void;
  text?: "signin_with" | "signup_with" | "continue_with";
  locale?: string;
}

const GoogleAuthButton: React.FC<GoogleAuthButtonProps> = ({
  onCredential,
  text = "continue_with",
  locale = "ar",
}) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [buttonWidth, setButtonWidth] = useState(320);
  const onCredentialRef = useRef(onCredential);

  onCredentialRef.current = onCredential;

  // جوجل بترسم الزر بعرض ثابت (حد أقصى 400) — بنقيس عرض الحاوية فعلياً
  // عشان الزر ميلعبش بره الفورم على الموبايل.
  useEffect(() => {
    if (!clientId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const measure = () => {
      const slot = slotRef.current;
      if (!slot) return;
      const available = slot.parentElement?.clientWidth || slot.clientWidth || 320;
      const next = Math.max(220, Math.min(400, Math.floor(available) - 1));
      setButtonWidth((current) => (Math.abs(current - next) > 8 ? next : current));
    };

    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(measure, 150);
    };

    measure();
    window.addEventListener("resize", onResize);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [clientId]);

  useEffect(() => {
    if (isCapacitorNative()) return;
    let alive = true;

    fetch(`${getApiUrl()}/public/platform/google-auth`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const nextClientId = payload?.data?.enabled ? payload?.data?.clientId : null;
        if (alive && typeof nextClientId === "string" && nextClientId) {
          setClientId(nextClientId);
        }
      })
      .catch(() => {
        /* الزر بيفضل مخفي لو الإعدادات مش متاحة */
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!clientId || !slotRef.current) return;
    let alive = true;
    const slot = slotRef.current;

    loadGoogleScript()
      .then(() => {
        const googleId = window.google?.accounts?.id;
        if (!alive || !googleId) return;

        googleId.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) onCredentialRef.current(response.credential);
          },
          ux_mode: "popup",
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        slot.innerHTML = "";
        googleId.renderButton(slot, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text,
          logo_alignment: "center",
          width: buttonWidth,
          locale,
        });
      })
      .catch(() => {
        /* فشل تحميل سكربت جوجل (حجب/إنترنت) — الزر يفضل مخفي */
      });

    return () => {
      alive = false;
    };
  }, [clientId, text, locale, buttonWidth]);

  if (!clientId) return null;

  return (
    <>
      <div className="elite-auth-divider">أو</div>
      <div className="elite-google-slot">
        <div ref={slotRef} />
      </div>
    </>
  );
};

export default GoogleAuthButton;
