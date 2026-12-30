import React from "react";
import { useSearchParams } from "react-router-dom";
import { RecordCompanyProvider } from "../../contexts/RecordCompany";
import { useAuth } from "../../hooks/useAuthSimple";

/**
 * A page opened for an order of another of the person's companies (`?co=`) works in that company.
 * Nothing is asked before it is known: the open company may have an order with the same number.
 */
export const InOrderCompany: React.FC<{ children: React.ReactNode; notFound?: React.ReactNode }> = ({ children, notFound = null }) => {
  const [searchParams] = useSearchParams();
  const { user, isLoading } = useAuth();
  const companyId = searchParams.get("co");
  if (!companyId || companyId === user?.companyId) return <>{children}</>;
  if (user?.companies?.some(({ id }) => id === companyId)) {
    return <RecordCompanyProvider key={companyId} companyId={companyId}>{children}</RecordCompanyProvider>;
  }
  return <>{isLoading ? null : notFound}</>;
};
