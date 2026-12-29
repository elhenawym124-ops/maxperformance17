import React from "react";
import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../../hooks/useAuthSimple";

export const ManagedByAgencyBadge: React.FC = () => {
  const { user } = useAuth();
  const currentCompany =
    user?.companies?.find((c) => c.isCurrent) || user?.company;
  const managed = currentCompany?.managedByAgency;

  if (!managed || managed.status !== "ACTIVE" || !managed.agencyName) {
    return null;
  }

  return (
    <Link
      to="/settings/agency-partnership"
      title={`هذه الشركة تحت إدارة وكالة ${managed.agencyName} — اضغط لعرض الصلاحيات وسجل التدقيق`}
      className="inline-flex items-center gap-1.5 rounded-full border border-indigo-300/70 bg-indigo-50/90 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 shadow-2xs transition-colors hover:bg-indigo-100 dark:border-indigo-700/60 dark:bg-indigo-950/40 dark:text-indigo-200 dark:hover:bg-indigo-900/60 no-underline shrink-0"
      dir="rtl"
    >
      <ShieldCheck className="size-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
      <span className="truncate max-w-[160px] sm:max-w-[220px]">
        تحت إدارة وكالة {managed.agencyName}
      </span>
    </Link>
  );
};

export default ManagedByAgencyBadge;
