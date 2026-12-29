import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { envConfig } from "../../../config/environment";
import tokenManager from "../../../utils/tokenManager";
import type { AffectedCompany } from "./types";

const MAX_SHOWN_PAGES = 3;

const describeCompany = ({ companyName, pages }: AffectedCompany): string => {
  if (pages.length === 0) return companyName;
  const rest = pages.length - MAX_SHOWN_PAGES;
  return `${companyName} (${pages.slice(0, MAX_SHOWN_PAGES).join("، ")}${rest > 0 ? ` و${rest} أخرى` : ""})`;
};

/** A failed load counts as "nobody else": the warning must never block a login. */
const fetchAffectedCompanies = async (companyId: string): Promise<AffectedCompany[]> => {
  try {
    const response = await fetch(
      `${envConfig.apiUrl}/facebook-oauth/login-impact?companyId=${companyId}`,
      { headers: tokenManager.createAuthHeaders({ "Content-Type": "application/json" }) },
    );
    const data = await response.json();
    return data?.success && Array.isArray(data.affectedCompanies) ? data.affectedCompanies : [];
  } catch {
    return [];
  }
};

/**
 * Meta keeps one grant per person: a login that picks fewer pages cuts off the other
 * companies behind it. Names them before the redirect.
 */
export function useFacebookLoginWarning(companyId?: string | null) {
  const [warning, setWarning] = useState<{ text: string; start: () => void } | null>(null);
  /** null while loading. */
  const loadedRef = useRef<AffectedCompany[] | null>(null);
  const loadingRef = useRef<Promise<AffectedCompany[]>>(Promise.resolve([]));

  useEffect(() => {
    let current = true;
    const load = () => {
      loadingRef.current = companyId ? fetchAffectedCompanies(companyId) : Promise.resolve([]);
      void loadingRef.current.then((companies) => {
        if (current) loadedRef.current = companies;
      });
    };
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === "facebook-oauth-callback") load();
    };

    loadedRef.current = null;
    load();
    window.addEventListener("message", handleMessage);
    return () => {
      current = false;
      window.removeEventListener("message", handleMessage);
    };
  }, [companyId]);

  const guardLogin = useCallback(async (start: () => void) => {
    // No await once loaded: `start` opens a popup, which browsers allow only inside the click.
    const companies = loadedRef.current ?? (await loadingRef.current);
    if (companies.length === 0) {
      start();
      return;
    }
    setWarning({
      text: `اترك كل الصفحات محددة في نافذة فيسبوك. أي صفحة تُلغي تحديدها تتوقف رسائلها: ${companies.map(describeCompany).join("، ")}`,
      start,
    });
  }, []);

  const loginWarningDialog = (
    <ConfirmDialog
      open={warning !== null}
      title="لا تُلغِ تحديد صفحات الشركات الأخرى"
      content={warning?.text ?? ""}
      confirmLabel="متابعة إلى فيسبوك"
      confirmColor="warning"
      onCancel={() => setWarning(null)}
      onConfirm={() => {
        setWarning(null);
        warning?.start();
      }}
    />
  );

  return { guardLogin, loginWarningDialog };
}
