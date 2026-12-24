import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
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
  const movingRef = useRef(false);
  const target = new URLSearchParams(search).get(PARAM);
  const waiting = Boolean(target && isAuthenticated && user);

  useEffect(() => {
    if (!waiting || !target || !user || movingRef.current) return;
    const params = new URLSearchParams(search);
    params.delete(PARAM);
    const rest = params.toString();
    const page = { pathname, search: rest ? `?${rest}` : "", hash };
    if (target === user.companyId) {
      navigate(page, { replace: true });
      return;
    }
    movingRef.current = true;
    void switchCompany(target).then((moved) => {
      movingRef.current = false;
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
