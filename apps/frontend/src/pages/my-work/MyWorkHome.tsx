import React, { useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuthSimple";
import { useWorkScope } from "../../hooks/useWorkCompanies";
import { workPages } from "./workPages";

/** The app opens on the first page the person works on, with every company shown. */
const MyWorkHome: React.FC = () => {
  const { user } = useAuth();
  const { mine, setScope } = useWorkScope();
  useEffect(() => setScope(""), [setScope]);
  const first = workPages(user?.companies).find(({ open }) => open);
  return <Navigate to={mine.length && first ? first.to : "/"} replace />;
};

export default MyWorkHome;
