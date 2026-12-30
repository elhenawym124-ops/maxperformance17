import React from "react";
import { useTranslation } from "react-i18next";
import { Navigate } from "react-router-dom";
import { useMyCompanies } from "../../hooks/useMyCompanies";
import { MyCompaniesOrdersTab } from "../hr/my-companies-dashboard/MyCompaniesOrdersTab";

const MyWorkOrdersPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = Boolean(i18n.language?.startsWith("en"));
  const { companies } = useMyCompanies();
  if (!companies.length) return <Navigate to="/" replace />;
  return (
    <div dir={isEn ? "ltr" : "rtl"} className="min-h-screen bg-card text-foreground">
      <header className="border-b border-border/70 px-3 py-4 sm:px-6">
        <h1 className="text-lg font-bold">{isEn ? "Orders of all companies" : "طلبات كل الشركات"}</h1>
      </header>
      <div className="sm:p-6">
        <MyCompaniesOrdersTab companies={companies.map(({ id, name }) => ({ company: { id, name, logo: null } }))} />
      </div>
    </div>
  );
};

export default MyWorkOrdersPage;
