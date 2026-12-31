import React, { useEffect, useId, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bars3Icon,
  XMarkIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  ArrowRightOnRectangleIcon,
} from "@heroicons/react/24/outline";
import { SidebarSection } from "../../../types/layout";
import { useAuth } from "../../../hooks/useAuthSimple";
import { isSidebarPathActive } from "./matchSidebarPath";
import { CompanyLogo } from "../../ui/CompanyLogo";
import { useRoutePrefetch } from "../../../hooks/useRoutePrefetch";
import { useSidebarNavLink } from "./useSidebarNavLink";

interface ClassicSidebarProps {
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

interface NavLinkProps {
  to: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  external?: boolean;
  badge?: string;
  isCollapsed: boolean;
  currentPath: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: any;
  onClick?: () => void;
}

const NavLink: React.FC<NavLinkProps> = ({
  to,
  icon,
  children,
  external,
  badge,
  isCollapsed,
  currentPath,
  user,
  onClick,
}) => {
  const { isActive, href, prefetch } = useSidebarNavLink({
    to,
    external,
    currentPath,
    user,
  });

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex items-center ${
          isCollapsed ? "justify-center px-2" : "px-3"
        } py-2 rounded-lg transition-all duration-150 group text-foreground/80 hover:bg-muted/70 hover:text-foreground active:scale-[0.98] no-underline`}
        title={isCollapsed ? (children as string) : undefined}
        onClick={onClick}
      >
        <span
          className={`text-muted-foreground group-hover:text-foreground transition-colors shrink-0 ${
            isCollapsed ? "me-0" : "me-2.5"
          }`}
        >
          {React.isValidElement(icon) &&
            React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
              className: "h-4.5 w-4.5",
            })}
        </span>
        {!isCollapsed && (
          <span className="text-[13px] font-medium truncate flex items-center gap-2 flex-1 min-w-0">
            <span className="truncate">{children}</span>
            {badge && (
              <span className="ms-auto px-1.5 py-0.5 text-[10px] font-mono tabular-nums bg-primary/10 text-primary rounded-full">
                {badge}
              </span>
            )}
          </span>
        )}
      </a>
    );
  }

  return (
    <Link
      to={to}
      aria-current={isActive ? "page" : undefined}
      className={`flex items-center ${
        isCollapsed ? "justify-center px-2" : "px-3"
      } py-2 rounded-lg transition-all duration-150 group active:scale-[0.98] no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        isActive
          ? "bg-primary text-primary-foreground shadow-xs font-semibold"
          : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
      }`}
      title={isCollapsed ? (children as string) : undefined}
      onMouseEnter={() => prefetch(to)}
      onClick={onClick}
    >
      <span
        className={`shrink-0 transition-colors ${
          isActive
            ? "text-primary-foreground"
            : "text-muted-foreground group-hover:text-foreground"
        } ${isCollapsed ? "me-0" : "me-2.5"}`}
      >
        {React.isValidElement(icon) &&
          React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
            className: "h-4.5 w-4.5",
          })}
      </span>
      {!isCollapsed && (
        <span className="text-[13px] font-medium truncate flex items-center gap-2 flex-1 min-w-0">
          <span className="truncate">{children}</span>
          {badge && (
            <span
              className={`ms-auto px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded-full ${
                isActive
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-primary/10 text-primary"
              }`}
            >
              {badge}
            </span>
          )}
        </span>
      )}
    </Link>
  );
};

const ClassicSidebar: React.FC<ClassicSidebarProps> = ({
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
  const { user, logout } = useAuth();
  const currentCompany = useMemo(
    () => (user?.companies ?? []).find((c) => c.isCurrent) || user?.company,
    [user],
  );
  const navigate = useNavigate();
  const searchInputId = useId();
  const prefetch = useRoutePrefetch();

  const processedSections = useMemo(
    () => sections.filter((s) => !s.hidden && s.items.some((i) => !i.hidden)),
    [sections],
  );

  const activeSectionIds = useMemo(() => {
    const set = new Set<string>();
    for (const section of processedSections) {
      if (
        section.items.some(
          (item) =>
            isSidebarPathActive(currentPath, item.to) ||
            item.children?.some((child) =>
              isSidebarPathActive(currentPath, child.to),
            ),
        )
      ) {
        set.add(section.id);
      }
    }
    return set;
  }, [processedSections, currentPath]);

  // Close mobile on Escape
  useEffect(() => {
    if (!mobileMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggleSidebar();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileMode, toggleSidebar]);

  const isSearching = searchQuery.trim().length > 0;

  // Mobile accordion rendering
  if (mobileMode) {
    return (
      <div className="business-sidebar-shell" data-mobile="true">
        <div
          className="business-sidebar-panel"
          style={{ width: "100%", border: "none", background: "transparent", backdropFilter: "none" }}
        >
          <div className="business-sidebar-panel-header">
            <div className="business-sidebar-company">
              <div className="business-brand-glyph business-brand-glyph--small">
                {currentCompany?.name?.charAt(0) || "M"}
              </div>
              <div className="business-sidebar-company-copy">
                <h2>{currentCompany?.name || t("sidebar.navigation") || "القائمة"}</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleSidebar}
              className="business-sidebar-mobile-close"
              aria-label={t("sidebar.close") || "إغلاق"}
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="px-3 pt-2.5 pb-1">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <input
                id={searchInputId}
                type="text"
                autoComplete="off"
                aria-label={t("sidebar.search")}
                placeholder={t("sidebar.search")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full ps-9 pe-8 py-2 bg-muted/40 border border-border/70 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={t("sidebar.clearSearch")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 p-1 rounded text-muted-foreground hover:text-foreground"
                >
                  <XMarkIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="business-sidebar-mobile-groups">
            {processedSections.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                {t("sidebar.noSearchResults") !== "sidebar.noSearchResults"
                  ? t("sidebar.noSearchResults")
                  : "لا توجد عناصر مطابقة للبحث"}
              </div>
            ) : (
              processedSections.map((section) => {
                const hasActiveItem = activeSectionIds.has(section.id);
                const isExpanded = isSearching
                  ? true
                  : collapsedSections[section.id] !== undefined
                    ? !collapsedSections[section.id]
                    : hasActiveItem;

                return (
                  <section
                    key={section.id}
                    className="business-sidebar-mobile-group"
                    data-active={hasActiveItem}
                    data-expanded={isExpanded}
                  >
                    <button
                      type="button"
                      className={`business-sidebar-mobile-group-trigger ${
                        hasActiveItem
                          ? "bg-primary/10 border border-primary/20"
                          : "bg-card hover:bg-muted/50 border border-border/70"
                      }`}
                      aria-expanded={isExpanded}
                      onClick={() => toggleSection(section.id)}
                    >
                      <span className="business-sidebar-mobile-group-copy">
                        <span className="business-sidebar-mobile-group-icon">
                          {React.isValidElement(section.icon) &&
                            React.cloneElement(section.icon as React.ReactElement<{ className?: string }>, {
                              className: "h-4.5 w-4.5",
                            })}
                        </span>
                        <span className="business-sidebar-mobile-group-text">
                          <strong className="text-sm font-semibold text-foreground">{section.title}</strong>
                          <small className="text-xs text-muted-foreground ms-2 font-mono tabular-nums">
                            {section.items.filter((i) => !i.hidden).length}
                          </small>
                        </span>
                      </span>
                      <ChevronRightIcon className="business-sidebar-mobile-group-chevron h-4 w-4 text-muted-foreground rtl:rotate-180" />
                    </button>
                    {isExpanded ? (
                      <div className="business-sidebar-mobile-group-items mt-2 space-y-1">
                        {section.items
                          .filter((i) => !i.hidden)
                          .map((item) => (
                            <div key={item.to} className="space-y-1">
                              <NavLink
                                to={item.to}
                                icon={item.icon}
                                external={!!item.external}
                                isCollapsed={false}
                                currentPath={currentPath}
                                user={user}
                                onClick={toggleSidebar}
                                {...(item.badge ? { badge: item.badge } : {})}
                              >
                                {item.label}
                              </NavLink>
                              {item.children ? (
                                <div className="ms-7 mt-1 space-y-0.5 ps-3 border-s border-border/70">
                                  {item.children
                                    .filter((c) => !c.hidden)
                                    .map((child) => (
                                      <Link
                                        key={child.to}
                                        to={child.to}
                                        onMouseEnter={() => prefetch(child.to)}
                                        onClick={toggleSidebar}
                                        className={`block px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors no-underline ${
                                          isSidebarPathActive(currentPath, child.to)
                                            ? "text-primary bg-primary/10 font-semibold"
                                            : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                        }`}
                                      >
                                        {child.label}
                                      </Link>
                                    ))}
                                </div>
                              ) : null}
                            </div>
                          ))}
                      </div>
                    ) : null}
                  </section>
                );
              })
            )}

            {/* Mobile Profile */}
            <div className="business-sidebar-mobile-profile">
              <div className="business-sidebar-mobile-profile-info">
                <div className="business-sidebar-mobile-avatar">
                  {`${user?.firstName?.charAt(0) || ""}${user?.lastName?.charAt(0) || ""}`.trim() || "MP"}
                </div>
                <div className="business-sidebar-mobile-profile-text">
                  <span className="business-sidebar-mobile-profile-name">
                    {user?.firstName || t("sidebar.profile")}
                  </span>
                  <small className="business-sidebar-mobile-profile-role">
                    {user?.role || "Operator"}
                  </small>
                </div>
              </div>
              <div className="business-sidebar-mobile-profile-actions">
                <Link
                  to="/profile"
                  className="business-sidebar-mobile-profile-link"
                  onMouseEnter={() => prefetch("/profile")}
                  onClick={toggleSidebar}
                >
                  {t("sidebar.profile")}
                </Link>
                <Link
                  to="/settings"
                  className="business-sidebar-mobile-profile-link"
                  onMouseEnter={() => prefetch("/settings")}
                  onClick={toggleSidebar}
                >
                  {t("sidebar.settings")}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate("/auth/login");
                  }}
                  className="business-sidebar-mobile-profile-link"
                  data-variant="danger"
                >
                  <ArrowRightOnRectangleIcon className="h-4 w-4" />
                  {t("sidebar.logout")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Desktop rendering
  return (
    <aside
      className={`${
        isCollapsed ? "w-[72px]" : "w-68"
      } h-full bg-card text-card-foreground flex flex-col overflow-hidden transition-all duration-200 ease-out border-inline-end border-border/70 select-none`}
    >
      {/* Header */}
      <div className="flex-shrink-0 px-3.5 py-3 border-b border-border/70">
        <div className="flex items-center justify-between gap-2">
          {!isCollapsed && (
            <Link
              to="/company-dashboard"
              className="flex items-center gap-2.5 flex-1 min-w-0 no-underline"
              onMouseEnter={() => prefetch("/company-dashboard")}
            >
              <CompanyLogo
                src={currentCompany?.logo}
                alt={currentCompany?.name}
                className="h-9 w-9 rounded-lg object-cover shrink-0 border border-border/70"
                companyName={currentCompany?.name}
              >
                <div className="h-9 w-9 bg-primary text-primary-foreground rounded-lg shrink-0 flex items-center justify-center shadow-xs">
                  <span className="font-bold text-base">
                    {currentCompany?.name?.charAt(0) || "M"}
                  </span>
                </div>
              </CompanyLogo>
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground leading-tight truncate">
                  {currentCompany?.name || t("sidebar.platformName")}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  {t("sidebar.platformName")}
                </p>
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={isCollapsed ? t("sidebar.expand") : t("sidebar.collapse")}
            className={`p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors active:scale-95 shrink-0 ${
              isCollapsed ? "mx-auto" : ""
            }`}
            title={isCollapsed ? t("sidebar.expand") : t("sidebar.collapse")}
          >
            {isCollapsed ? (
              <Bars3Icon className="h-5 w-5" />
            ) : (
              <XMarkIcon className="h-5 w-5" />
            )}
          </button>
        </div>
        {isCollapsed && (
          <Link
            to="/company-dashboard"
            className="mt-3 flex justify-center"
            onMouseEnter={() => prefetch("/company-dashboard")}
          >
            <CompanyLogo
              src={currentCompany?.logo}
              alt={currentCompany?.name}
              className="h-9 w-9 rounded-lg object-cover border border-border/70"
              companyName={currentCompany?.name}
            >
              <div
                className="h-9 w-9 bg-primary text-primary-foreground rounded-lg flex items-center justify-center shadow-xs"
                title={currentCompany?.name}
              >
                <span className="font-bold text-base">
                  {currentCompany?.name?.charAt(0) || "M"}
                </span>
              </div>
            </CompanyLogo>
          </Link>
        )}
      </div>

      {!isCollapsed && (
        <div className="px-3 py-2.5 border-b border-border/60 shrink-0">
          <div className="relative">
            <MagnifyingGlassIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              id={searchInputId}
              name="sidebarSearch"
              type="text"
              autoComplete="off"
              aria-label={t("sidebar.search")}
              placeholder={t("sidebar.search")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full ps-9 pe-8 py-1.5 bg-muted/40 border border-border/70 rounded-lg text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("sidebar.clearSearch")}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-muted rounded text-muted-foreground hover:text-foreground"
              >
                <XMarkIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Navigation */}
      <nav
        aria-label={t("sidebar.navigation") || "Navigation"}
        className="flex-1 overflow-y-auto py-3 px-2.5 space-y-2 scrollbar-thin"
      >
        {processedSections.length === 0 ? (
          !isCollapsed ? (
            <div className="py-10 px-3 text-center space-y-2">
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
                    : "مسح البحث"}
                </button>
              )}
            </div>
          ) : null
        ) : (
          processedSections.map((section) => {
            const isSectionCollapsed = collapsedSections[section.id] !== false;
            const hasActiveItem = activeSectionIds.has(section.id);
            const showItems = !isSectionCollapsed || isCollapsed || isSearching;
            return (
              <div key={section.id} className="space-y-1">
                {!isCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={showItems}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-all duration-150 group active:scale-[0.99] ${
                      hasActiveItem
                        ? "bg-primary/10 text-primary border border-primary/20"
                        : "bg-transparent hover:bg-muted/60 border border-transparent text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`shrink-0 ${
                          hasActiveItem ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                        }`}
                      >
                        {React.isValidElement(section.icon) &&
                          React.cloneElement(section.icon as React.ReactElement<{ className?: string }>, {
                            className: "h-4.5 w-4.5",
                          })}
                      </span>
                      <span className="text-[13px] font-semibold truncate">
                        {section.title}
                      </span>
                    </div>
                    <ChevronRightIcon
                      className={`h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-150 ${
                        showItems ? "rotate-90" : "rtl:rotate-180"
                      }`}
                    />
                  </button>
                )}

                {showItems && (
                  <div className={`${isCollapsed ? "space-y-1" : "space-y-0.5 ps-1"}`}>
                    {section.items
                      .filter((i) => !i.hidden)
                      .map((item) => (
                        <div key={item.to} className="space-y-0.5">
                          <NavLink
                            to={item.to}
                            icon={item.icon}
                            external={!!item.external}
                            isCollapsed={isCollapsed}
                            currentPath={currentPath}
                            user={user}
                            {...(item.badge ? { badge: item.badge } : {})}
                          >
                            {item.label}
                          </NavLink>
                          {!isCollapsed && item.children ? (
                            <div className="ms-8 mt-1 space-y-0.5 ps-2.5 border-s border-border/70">
                              {item.children
                                .filter((c) => !c.hidden)
                                .map((child) => {
                                  const isChildActive = isSidebarPathActive(currentPath, child.to);
                                  return (
                                    <Link
                                      key={child.to}
                                      to={child.to}
                                      aria-current={isChildActive ? "page" : undefined}
                                      onMouseEnter={() => prefetch(child.to)}
                                      className={`block px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors no-underline ${
                                        isChildActive
                                          ? "text-primary bg-primary/10 font-semibold"
                                          : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                                      }`}
                                    >
                                      {child.label}
                                    </Link>
                                  );
                                })}
                            </div>
                          ) : null}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>
    </aside>
  );
};

export default ClassicSidebar;
