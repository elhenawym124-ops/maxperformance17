import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { buildApiUrl } from "../../utils/urlHelper";
import { clearPortalSession, getActivePortalToken } from "../../utils/portalSessionManager";
import type { PortalData } from "./partnerPortalTypes";

export const PARTNER_LOGIN_PATH = "/education/partner/login";

/** The partner's page data: by the private link when there is a token, otherwise by their sign-in. */
export function usePartnerPortal(linkToken?: string) {
  const navigate = useNavigate();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(false);

  const signOut = useCallback(() => {
    clearPortalSession("partner");
    navigate(PARTNER_LOGIN_PATH, { replace: true });
  }, [navigate]);

  const load = useCallback(async () => {
    const session = linkToken ? null : getActivePortalToken("partner");
    if (!linkToken && !session) {
      signOut();
      return;
    }
    setLoading(true);
    setNotFound(false);
    setError(false);
    try {
      const res = linkToken
        ? await fetch(buildApiUrl(`education/partner-portal/${encodeURIComponent(linkToken)}`))
        : await fetch(buildApiUrl("education/partner-portal/me"), { headers: { Authorization: `Bearer ${session}` } });
      if (!linkToken && res.status === 401) {
        signOut();
        return;
      }
      if (res.status === 404) {
        setNotFound(true);
        setData(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as { success?: boolean; data?: PortalData } | null;
      if (!res.ok || !json?.success || !json.data) {
        setError(true);
        return;
      }
      setData(json.data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [linkToken, signOut]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, notFound, error, load, signOut };
}
