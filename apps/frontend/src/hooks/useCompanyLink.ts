import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { extractCompanyIdFromToken } from "../utils/portalSessionManager";
import { tokenManager } from "../utils/tokenManager";
import { useAuth } from "./useAuthSimple";

const PARAM = "switchCompany";

/**
 * Alerts link to a page in the company they are about (`inCompany` on the server adds the parameter).
 * True while the app moves there: the page must not open, or be answered from, in the company that was open.
 */
export function useCompanyLink(): boolean {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, switchCompany } = useAuth();
  const handledRef = useRef<string | null>(null);
  const target = new URLSearchParams(search).get(PARAM);
  const waiting = Boolean(target && isAuthenticated && user);

  useEffect(() => {
    if (!target) handledRef.current = null;
    if (!waiting || !target || !user || handledRef.current === target) return;
    handledRef.current = target;
    const params = new URLSearchParams(search);
    params.delete(PARAM);
    const rest = params.toString();
    const page = { pathname, search: rest ? `?${rest}` : "", hash };
    // Tabs share the saved user, so it can name another tab's company: requests go where the token says.
    const tokenCompanyId = extractCompanyIdFromToken(tokenManager.getAccessToken()) || user.companyId;
    if (target === user.companyId && target === tokenCompanyId) {
      navigate(page, { replace: true });
      return;
    }
    void switchCompany(target).then((moved) => {
      if (moved) {
        const name = user.companies?.find((company) => company.id === target)?.name;
        if (name) toast.success(`أنت الآن في شركة ${name}`);
        navigate(page, { replace: true });
      } else {
        toast.error("تعذر فتح الرابط: ليس لديك وصول إلى شركته الآن");
        navigate("/", { replace: true });
      }
    });
  }, [hash, navigate, pathname, search, switchCompany, target, user, waiting]);

  return waiting;
}
