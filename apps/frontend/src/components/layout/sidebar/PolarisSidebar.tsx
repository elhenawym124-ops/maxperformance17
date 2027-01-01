import React, { useId, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  XMarkIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  Cog6ToothIcon,
  Bars3Icon,
} from "@heroicons/react/24/outline";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { SidebarSection, SidebarItem } from "../../../types/layout";
import { useAuth } from "../../../hooks/useAuthSimple";
import { isSidebarPathActive } from "./matchSidebarPath";
import { useSidebarNavLink } from "./useSidebarNavLink";
import { CompanyLogo } from "../../ui/CompanyLogo";

export interface PolarisSidebarProps {
  isCollapsed: boolean;
  mobileMode?: boolean;
  toggleSidebar: () => void;
  sections: SidebarSection[];
  collapsedSections: Record<string, boolean>;
  toggleSection: (id: string) => void;
  currentPath: string;
  t: (key: string) => string;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
}

interface PolarisNavItemProps {
  item: SidebarItem;
  currentPath: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: any;
  isCollapsed: boolean;
  onClick?: () => void;
}

const PolarisNavItem: React.FC<PolarisNavItemProps> = ({
  item,
  currentPath,
  user,
  isCollapsed,
  onClick,
}) => {
  const { isActive, href, prefetch } = useSidebarNavLink({
    to: item.to,
    external: item.external,
    currentPath,
    user,
  });

  const content = (
    <div
      className={`group flex items-center ${
        isCollapsed ? "justify-center px-2" : "justify-between px-2.5"
      } py-1.5 rounded-lg transition-all duration-150 text-[13px] font-medium active:scale-[0.98] ${
        isActive
          ? "bg-primary/10 text-primary font-semibold"
          : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
      }`}
      title={isCollapsed ? item.label : undefined}
      onMouseEnter={() => prefetch(item.to)}
      onClick={onClick}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`flex-shrink-0 transition-colors ${
            isActive
              ? "text-primary"
              : "text-muted-foreground group-hover:text-foreground"
          }`}
        >
          {React.isValidElement(item.icon) &&
            React.cloneElement(item.icon as React.ReactElement<{ className?: string }>, {
              className: "h-4 w-4",
            })}
        </span>
        {!isCollapsed && <span className="truncate">{item.label}</span>}
      </div>

      {!isCollapsed && item.badge && (
        <span
          dir="ltr"
          className="ms-2 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-primary/10 text-primary tabular-nums"
        >
          {item.badge}
        </span>
      )}
    </div>
  );

  if (item.external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="block no-underline rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      to={item.to}
      aria-current={isActive ? "page" : undefined}
      className="block no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
    >
      {content}
    </Link>
  );
};

export const PolarisSidebar: React.FC<PolarisSidebarProps> = ({
  isCollapsed,
  mobileMode = false,
  toggleSidebar,
  sections,
  collapsedSections,
  toggleSection,
  currentPath,
  t,
  searchQuery,
  setSearchQuery,
}) => {
  const { user } = useAuth();
  const searchInputId = useId();

  const currentCompany = useMemo(
    () => (user?.companies ?? []).find((c) => c.isCurrent) || user?.company,
    [user],
  );

  const isSearching = searchQuery.trim().length > 0;
  const visibleSections = useMemo(
    () => sections.filter((s) => !s.hidden && s.items.some((i) => !i.hidden)),
    [sections],
  );

  const settingsActive =
    currentPath === "/settings" ||
    (currentPath.startsWith("/settings/") && !currentPath.startsWith("/settings/store"));

  return (
    <aside
      className={`polaris-sidebar flex flex-col h-full bg-card border-inline-end border-border/70 select-none transition-all duration-200 ${
        mobileMode ? "w-full" : isCollapsed ? "w-16" : "w-60"
      }`}
      aria-label={t("sidebar.navigation") || "Polaris Navigation"}
    >
      {/* Sidebar Header: Company / Store Identity + Collapse / Mobile Close */}
      <div className="flex items-center justify-between h-13 px-3 border-b border-border/70 shrink-0 gap-2">
        <Link
          to="/company-dashboard"
          onClick={mobileMode ? toggleSidebar : undefined}
          className={`flex items-center gap-2.5 min-w-0 no-underline ${isCollapsed ? "mx-auto" : ""}`}
          title={currentCompany?.name || "MaxP"}
        >
          <CompanyLogo
            src={currentCompany?.logo}
            alt={currentCompany?.name || "MaxP"}
            className="w-7 h-7 rounded-lg object-cover border border-border/70 shrink-0"
            companyName={currentCompany?.name}
          >
            <div className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs relative flex-shrink-0 shadow-xs">
              {currentCompany?.name?.charAt(0) || "M"}
              <span className="absolute -top-0.5 -end-0.5 w-2 h-2 rounded-full bg-accent ring-1 ring-card" />
            </div>
          </CompanyLogo>
          {!isCollapsed && (
            <div className="flex flex-col min-w-0 leading-tight">
              <span className="text-xs font-bold text-foreground truncate">
                {currentCompany?.name || "MaxP"}
              </span>
              <span className="text-[10px] text-muted-foreground font-mono truncate">
                {currentCompany?.plan ? `${currentCompany.plan}` : "Operations OS"}
              </span>
            </div>
          )}
        </Link>

        {mobileMode ? (
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors active:scale-95"
            aria-label={t("sidebar.close") || "إغلاق القائمة"}
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        ) : !isCollapsed ? (
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors active:scale-95 shrink-0"
            aria-label={t("sidebar.collapse") || "طي القائمة"}
            title={t("sidebar.collapse") || "طي القائمة"}
          >
            <PanelLeftClose className="w-4 h-4 rtl:rotate-180" />
          </button>
        ) : null}
      </div>

      {/* Expand button when collapsed on desktop */}
      {!mobileMode && isCollapsed && (
        <div className="px-2 pt-2 flex justify-center shrink-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-10 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors active:scale-95"
            aria-label={t("sidebar.expand") || "توسيع القائمة"}
            title={t("sidebar.expand") || "توسيع القائمة"}
          >
            <PanelLeftOpen className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>
      )}

      {/* Filter / Search Bar (Polaris Compact) */}
      {!isCollapsed && (
        <div className="p-2 border-b border-border/70 shrink-0">
          <div className="relative">
            <MagnifyingGlassIcon className="absolute top-1/2 start-2.5 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              id={searchInputId}
              type="text"
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("sidebar.search") || "تصفية القائمة..."}
              aria-label={t("sidebar.search") || "تصفية القائمة"}
              className="w-full h-8 ps-8 pe-7 text-xs bg-muted/30 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("sidebar.clearSearch") || "مسح البحث"}
                className="absolute top-1/2 end-2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav
        aria-label={t("sidebar.navigation") || "Navigation"}
        className="flex-1 overflow-y-auto polaris-sidebar-scroll px-2 pt-2.5 pb-20 space-y-3"
      >
        {visibleSections.length === 0 ? (
          !isCollapsed ? (
            <div className="py-10 px-3 text-center space-y-2">
              <Bars3Icon className="w-6 h-6 text-muted-foreground/50 mx-auto" />
              <p className="text-xs text-muted-foreground">
                {t("sidebar.noSearchResults") !== "sidebar.noSearchResults"
                  ? t("sidebar.noSearchResults")
                  : "لا توجد عناصر مطابقة للبحث"}
              </p>
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {t("sidebar.clearSearch") !== "sidebar.clearSearch"
                    ? t("sidebar.clearSearch")
                    : "مسح التصفية"}
                </button>
              )}
            </div>
          ) : null
        ) : (
          visibleSections.map((section) => {
            const visibleItems = section.items.filter((i) => !i.hidden);
            const isSectionCollapsed =
              !isSearching && !isCollapsed && Boolean(collapsedSections[section.id]);

            return (
              <div key={section.id} className="space-y-1">
                {!isCollapsed && section.title && (
                  <button
                    type="button"
                    aria-expanded={!isSectionCollapsed}
                    onClick={() => toggleSection(section.id)}
                    className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors rounded-md"
                  >
                    <span className="truncate">{section.title}</span>
                    <ChevronDownIcon
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        isSectionCollapsed ? "-rotate-90 rtl:rotate-90" : ""
                      }`}
                    />
                  </button>
                )}

                {!isSectionCollapsed && (
                  <div className="space-y-0.5">
                    {visibleItems.map((item) => {
                      const visibleChildren =
                        item.children?.filter((child) => !child.hidden) ?? [];
                      return (
                        <div key={item.itemId || item.to}>
                          <PolarisNavItem
                            item={item}
                            currentPath={currentPath}
                            user={user}
                            isCollapsed={isCollapsed}
                            onClick={mobileMode ? toggleSidebar : undefined}
                          />
                          {!isCollapsed && visibleChildren.length > 0 && (
                            <div className="ms-5 mt-0.5 mb-1 ps-2.5 border-s border-border/70 space-y-0.5">
                              {visibleChildren.map((child) => {
                                const isChildActive = isSidebarPathActive(
                                  currentPath,
                                  child.to,
                                );
                                return (
                                  <Link
                                    key={child.to}
                                    to={child.to}
                                    aria-current={isChildActive ? "page" : undefined}
                                    onClick={mobileMode ? toggleSidebar : undefined}
                                    className={`block px-2 py-1 rounded-md text-xs font-medium truncate transition-colors no-underline ${
                                      isChildActive
                                        ? "bg-primary/10 text-primary font-semibold"
                                        : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                                    }`}
                                  >
                                    {child.label}
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Pinned Bottom Navigation (Settings) */}
      <div className="p-2 border-t border-border/70 bg-card shrink-0">
        <Link
          to="/settings"
          onClick={mobileMode ? toggleSidebar : undefined}
          aria-current={settingsActive ? "page" : undefined}
          className={`group flex items-center ${
            isCollapsed ? "justify-center px-2" : "justify-between px-2.5"
          } py-1.5 rounded-lg transition-all duration-150 text-[13px] font-medium active:scale-[0.98] no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            settingsActive
              ? "bg-primary/10 text-primary font-semibold"
              : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
          }`}
          title={isCollapsed ? t("sidebar.settings") || "الإعدادات" : undefined}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`flex-shrink-0 transition-colors ${
                settingsActive
                  ? "text-primary"
                  : "text-muted-foreground group-hover:text-foreground"
              }`}
            >
              <Cog6ToothIcon className="h-4 w-4" />
            </span>
            {!isCollapsed && (
              <span className="truncate">{t("sidebar.settings") || "الإعدادات"}</span>
            )}
          </div>
        </Link>
      </div>
    </aside>
  );
};

export default PolarisSidebar;
