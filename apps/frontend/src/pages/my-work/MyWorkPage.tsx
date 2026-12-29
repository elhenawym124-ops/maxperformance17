import React from "react";
import { Archive, ListChecks, MessageSquare, RefreshCw, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, NavLink } from "react-router-dom";
import { useMyCompanies, type MyCompany } from "../../hooks/useMyCompanies";
import { cn } from "../../lib/utils";
import { MyCompaniesOrdersTab } from "../hr/my-companies-dashboard/MyCompaniesOrdersTab";
import { workTexts, type WorkTexts } from "./texts";
import { useWorkSection } from "./useWorkSection";
import WorkSection from "./WorkSection";

const Header: React.FC<{ t: WorkTexts; children?: React.ReactNode }> = ({ t, children }) => (
  <header className="border-b border-border/70 px-3 pt-4 sm:px-6">
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-lg font-bold">{t.title}</h1>
      {children}
    </div>
    <nav className="mt-2 flex gap-5">
      {[
        { to: "/my-work", label: t.waiting },
        { to: "/my-work/orders", label: t.orders },
      ].map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            cn("-mb-px flex min-h-11 items-center border-b-2 text-sm font-medium transition-colors", isActive ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  </header>
);

const Waiting: React.FC<{ t: WorkTexts; isEn: boolean }> = ({ t, isEn }) => {
  const messages = useWorkSection("messages");
  const orders = useWorkSection("orders");
  const approvals = useWorkSection("approvals");
  const tasks = useWorkSection("tasks");
  const sections = [
    { name: "messages" as const, icon: MessageSquare, state: messages, showAll: "/unified-inbox?folder=unreplied" },
    { name: "orders" as const, icon: Archive, state: orders, showAll: "/my-work/orders?status=PENDING" },
    { name: "approvals" as const, icon: ShieldCheck, state: approvals, showAll: "/admin/agent-approvals" },
    { name: "tasks" as const, icon: ListChecks, state: tasks },
  ];
  const shown = sections.filter(({ state }) => state.data?.allowed !== false);
  const loading = sections.some(({ state }) => state.loading);

  return (
    <>
      <Header t={t}>
        <button
          type="button"
          onClick={() => sections.forEach(({ state }) => void state.refresh())}
          disabled={loading}
          aria-label={t.refresh}
          title={t.refresh}
          className="flex size-11 items-center justify-center rounded-lg border border-border/70 transition-all hover:bg-muted active:scale-[0.97] disabled:opacity-50 sm:size-9"
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
        </button>
      </Header>
      {shown.map((section) => (
        <WorkSection key={section.name} {...section} t={t} isEn={isEn} />
      ))}
      {!shown.length && <p className="px-3 py-12 text-center text-sm text-muted-foreground sm:px-6">{t.noAccess}</p>}
    </>
  );
};

const Orders: React.FC<{ t: WorkTexts; companies: MyCompany[] }> = ({ t, companies }) => (
  <>
    <Header t={t} />
    <div className="sm:p-6">
      <MyCompaniesOrdersTab companies={companies.map(({ id, name }) => ({ company: { id, name, logo: null } }))} />
    </div>
  </>
);

/** Everything that waits for one person in all their companies. Each company shows only what their role there allows. */
const MyWorkPage: React.FC<{ tab?: "waiting" | "orders" }> = ({ tab = "waiting" }) => {
  const { i18n } = useTranslation();
  const isEn = Boolean(i18n.language?.startsWith("en"));
  const t = workTexts(isEn);
  const { companies } = useMyCompanies();
  if (!companies.length) return <Navigate to="/" replace />;

  return (
    <div dir={isEn ? "ltr" : "rtl"} className="min-h-screen bg-card text-foreground">
      {tab === "orders" ? <Orders t={t} companies={companies} /> : <Waiting t={t} isEn={isEn} />}
    </div>
  );
};

export default MyWorkPage;
