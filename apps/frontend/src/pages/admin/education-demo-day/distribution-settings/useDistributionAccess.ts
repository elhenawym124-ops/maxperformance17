import { useEffect, useState } from "react";
import { checkDistributionManageAccess } from "./api";

/**
 * The frontend has no shared helper dedicated to `education.demoday.manage`,
 * so visibility follows the confirmation queue's `isSupervisor` answer.
 * The settings GET itself is never called here; it stays inside the tab view.
 */
export function useDistributionAccess(): { allowed: boolean; checking: boolean } {
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let alive = true;
    checkDistributionManageAccess()
      .then((value) => {
        if (!alive) return;
        setAllowed(Boolean(value));
        setChecking(false);
      })
      .catch(() => {
        if (!alive) return;
        setAllowed(false);
        setChecking(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  return { allowed, checking };
}
