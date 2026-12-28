import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getApiUrl } from "../config/environment";
import {
  getActivePortalToken,
  syncPortalSessionWithHost,
  type PortalSessionRole,
} from "../utils/portalSessionManager";

/**
 * The portal apps always open on the sign-in page. Someone who is still signed in goes straight to their portal,
 * after a session that belongs to another company's address has been put aside.
 */
export function useExistingPortalSession(role: PortalSessionRole, home: string): void {
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    void syncPortalSessionWithHost(role, getApiUrl()).then(() => {
      if (active && getActivePortalToken(role)) navigate(home, { replace: true });
    });
    return () => {
      active = false;
    };
  }, [role, home, navigate]);
}

/** fetch() reports a lost connection in English. */
export const portalLoginError = (error: unknown): string => {
  if (error instanceof TypeError) return "تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى";
  return error instanceof Error && error.message ? error.message : "فشل في تسجيل الدخول";
};
