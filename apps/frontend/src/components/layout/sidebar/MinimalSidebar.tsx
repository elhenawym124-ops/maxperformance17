import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronRightIcon,
  ArrowRightOnRectangleIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

import { SidebarSection } from "../../../types/layout";
import { useAuth } from "../../../hooks/useAuthSimple";
import { isSidebarPathActive } from "./matchSidebarPath";
import { CompanyLogo } from "../../ui/CompanyLogo";
import { useRoutePrefetch } from "../../../hooks/useRoutePrefetch";
import { useSidebarNavLink } from "./useSidebarNavLink";

interface MinimalSidebarProps {
  isCollapsed: boolean;
  mobileMode?: boolean;
  toggleSidebar: () => void;
  sections: SidebarSection[];
  collapsedSections: Record<string, boolean>;
  toggleSection: (id: string) => void;
  currentPath: string;
  t: (key: string) => string;
  searchQuery?: string;
  setSearchQuery?: (query: string) => void;
}

const MinimalSidebar: React.FC<MinimalSidebarProps> = ({
  sections,
  currentPath,
  t,
  mobileMode = false,
  toggleSidebar,
  collapsedSections = {},
  toggleSection,
  searchQuery = "",
  setSearchQuery,
}) => {
  const { user, logout } = useAuth();
  const currentCompany = useMemo(
    () => (user?.companies ?? []).find((c) => c.isCurrent) || user?.company,
    [user],
  );
  const navigate = useNavigate();
  const [hoveredSection, setHoveredSection] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const prefetch = useRoutePrefetch();
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const searchBtnRef = useRef<HTMLButtonElement>(null);
  const [dir, setDir] = useState("rtl");

  const [sectionPopupPos, setSectionPopupPos] = useState<{ top: number; edge: number } | null>(null);
  const [searchPopupPos, setSearchPopupPos] = useState<{ top: number; edge: number } | null>(null);

  const visibleSections = useMemo(
    () => sections.filter((s) => !s.hidden && s.items.some((i) => !i.hidden)),
    [sections],
  );

  const isSearching = searchQuery.trim().length > 0;

  const NavLink: React.FC<{
    to: string;
    icon: React.ReactNode;
    children: React.ReactNode;
    external?: boolean;
    badge?: string;
    onSelect?: () => void;
  }> = ({ to, icon, children, external, badge, onSelect }) => {
    const { isActive, href, prefetch: prefetchNav } = useSidebarNavLink({
      to,
      external,
      currentPath,
      user,
    });

    const handleClick = () => {
      onSelect?.();
      if (mobileMode) toggleSidebar();
    };

    if (external) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center px-3 py-2 rounded-lg transition-colors duration-150 group text-foreground/80 hover:bg-muted/70 hover:text-foreground no-underline"
          onClick={handleClick}
        >
          <span className="text-muted-foreground group-hover:text-foreground me-2.5 shrink-0">
            {React.isValidElement(icon) &&
              React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
                className: "h-4 w-4",
              })}
          </span>
          <span className="text-[13px] font-medium truncate flex-1">{children}</span>
        </a>
      );
    }

    return (
      <Link
        to={to}
        aria-current={isActive ? "page" : undefined}
        className={`flex items-center px-3 py-2 rounded-lg transition-colors duration-150 group no-underline ${
          isActive
            ? "bg-primary/10 text-primary font-semibold"
            : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
        }`}
        onMouseEnter={() => prefetchNav(to)}
        onClick={handleClick}
      >
        <span
          className={`me-2.5 shrink-0 ${
            isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
          }`}
        >
          {React.isValidElement(icon) &&
            React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
              className: "h-4 w-4",
            })}
        </span>
        <span className="text-[13px] font-medium truncate flex-1">{children}</span>
        {badge && (
          <span className="ms-2 px-1.5 py-0.5 text-[10px] font-mono tabular-nums bg-primary/10 text-primary rounded-full">
            {badge}
          </span>
        )}
      </Link>
    );
  };

  // Close mobile on Escape
  useEffect(() => {
    if (!mobileMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggleSidebar();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileMode, toggleSidebar]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchQuery?.(e.target.value);
    },
    [setSearchQuery],
  );

  const clearSearch = useCallback(() => {
    setSearchQuery?.("");
  }, [setSearchQuery]);

  // Close search popup on Escape
  useEffect(() => {
    if (!searchOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setSearchPopupPos(null);
        clearSearch();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [searchOpen, clearSearch]);

  // Focus search input when opened
  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [searchOpen]);

  const openPopup = (sectionId: string) => {
    setHoveredSection(sectionId);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = undefined;
    }
    const btn = sectionRefs.current[sectionId];
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const isRtl = document.documentElement.dir === "rtl";
      setDir(isRtl ? "rtl" : "ltr");
      const popupHeight = 320;
      const top = Math.min(rect.top, window.innerHeight - popupHeight - 8);
      setSectionPopupPos({
        top: Math.max(8, top),
        edge: isRtl ? window.innerWidth - rect.left + 4 : rect.left + rect.width + 4,
      });
    }
  };

  const closePopup = useCallback(() => {
    searchTimeoutRef.current = setTimeout(() => {
      setHoveredSection(null);
      setSectionPopupPos(null);
    }, 180);
  }, []);

  const closePopupImmediate = useCallback(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = undefined;
    }
    setHoveredSection(null);
    setSectionPopupPos(null);
  }, []);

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

          <div className="business-sidebar-mobile-groups">
            {visibleSections.map((section) => {
              const hasActiveItem = section.items.some((item) =>
                isSidebarPathActive(currentPath, item.to),
              );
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
                    className="business-sidebar-mobile-group-trigger"
                    aria-expanded={isExpanded}
                    onClick={() => toggleSection(section.id)}
                  >
                    <span className="business-sidebar-mobile-group-copy">
                      <span className="business-sidebar-mobile-group-icon">
                        {React.isValidElement(section.icon) &&
                          React.cloneElement(section.icon as React.ReactElement<{ className?: string }>, {
                            className: "h-4 w-4",
                          })}
                      </span>
                      <span className="business-sidebar-mobile-group-text">
                        <strong>{section.title}</strong>
                        <small className="font-mono tabular-nums">
                          {section.items.filter((i) => !i.hidden).length}
                        </small>
                      </span>
                    </span>
                    <ChevronRightIcon className="business-sidebar-mobile-group-chevron h-4 w-4 rtl:rotate-180" />
                  </button>
                  {isExpanded ? (
                    <div className="business-sidebar-mobile-group-items">
                      {section.items
                        .filter((i) => !i.hidden)
                        .map((item) => (
                          <div key={item.to}>
                            <NavLink
                              to={item.to}
                              icon={item.icon}
                              external={!!item.external}
                              {...(item.badge ? { badge: item.badge } : {})}
                            >
                              {item.label}
                            </NavLink>
                            {item.children ? (
                              <div className="business-sidebar-children">
                                {item.children
                                  .filter((c) => !c.hidden)
                                  .map((child) => (
                                    <Link
                                      key={child.to}
                                      to={child.to}
                                      className="business-sidebar-child-link"
                                      data-active={isSidebarPathActive(currentPath, child.to)}
                                      onMouseEnter={() => prefetch(child.to)}
                                      onClick={toggleSidebar}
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
            })}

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

  return (
    <aside
      aria-label={t("sidebar.navigation") || "Minimal Navigation"}
      className="flex flex-col w-[72px] h-full bg-card text-card-foreground border-inline-end border-border/70 py-3.5 z-30 select-none"
    >
      {/* Company Logo */}
      <Link
        to="/company-dashboard"
        className="flex items-center justify-center mb-4 no-underline"
        onMouseEnter={() => prefetch("/company-dashboard")}
        title={currentCompany?.name || "MaxP"}
      >
        <CompanyLogo
          src={currentCompany?.logo}
          alt={currentCompany?.name}
          className="h-10 w-10 rounded-xl object-cover border border-border/70"
          title={currentCompany?.name}
          companyName={currentCompany?.name}
        >
          <div
            className="h-10 w-10 bg-primary text-primary-foreground rounded-xl flex items-center justify-center font-bold text-base shadow-xs"
            title={currentCompany?.name}
          >
            {currentCompany?.name?.charAt(0) || "M"}
          </div>
        </CompanyLogo>
      </Link>

      {/* Search Icon */}
      <div className="px-2.5 mb-2 relative">
        <button
          ref={searchBtnRef}
          type="button"
          onClick={() => {
            if (searchOpen) {
              setSearchOpen(false);
              setSearchPopupPos(null);
              return;
            }
            setSearchOpen(true);
            const btn = searchBtnRef.current;
            if (btn) {
              const rect = btn.getBoundingClientRect();
              const isRtl = document.documentElement.dir === "rtl";
              setDir(isRtl ? "rtl" : "ltr");
              setSearchPopupPos({
                top: rect.top,
                edge: isRtl ? window.innerWidth - rect.left + 4 : rect.left + rect.width + 4,
              });
            }
          }}
          className={`w-full aspect-square rounded-xl flex items-center justify-center transition-all duration-150 relative active:scale-95 ${
            searchOpen || isSearching
              ? "bg-primary/10 text-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
          }`}
          title={t("sidebar.search")}
          aria-label={t("sidebar.search") || "بحث في القائمة"}
        >
          <MagnifyingGlassIcon className="h-5 w-5" />
        </button>

        {searchOpen && searchPopupPos && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => {
                setSearchOpen(false);
                setSearchPopupPos(null);
              }}
            />
            <div
              className="fixed bg-card text-card-foreground rounded-xl shadow-lg border border-border/70 p-2 z-50"
              style={{
                [dir === "rtl" ? "right" : "left"]: `${searchPopupPos.edge}px`,
                top: `${searchPopupPos.top}px`,
                width: "17rem",
              }}
            >
              <div className="relative">
                <MagnifyingGlassIcon className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={t("sidebar.searchInMenu") || "بحث في القائمة..."}
                  aria-label={t("sidebar.searchInMenu") || "بحث في القائمة"}
                  value={searchQuery}
                  onChange={handleSearchChange}
                  className="w-full ps-9 pe-8 py-2 bg-muted/40 border border-border/70 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
                {isSearching && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label={t("sidebar.clearSearch") || "مسح البحث"}
                    className="absolute end-2 top-1/2 -translate-y-1/2 p-0.5 hover:bg-muted rounded text-muted-foreground hover:text-foreground"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isSearching && (
                <div className="mt-2 max-h-72 overflow-y-auto space-y-1 border-t border-border/60 pt-2">
                  {visibleSections.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      {t("sidebar.noSearchResults") !== "sidebar.noSearchResults"
                        ? t("sidebar.noSearchResults")
                        : "لا توجد عناصر مطابقة"}
                    </p>
                  ) : (
                    visibleSections.flatMap((sec) =>
                      sec.items
                        .filter((i) => !i.hidden)
                        .map((item) => (
                          <NavLink
                            key={`${sec.id}-${item.to}`}
                            to={item.to}
                            icon={item.icon}
                            external={!!item.external}
                            badge={item.badge}
                            onSelect={() => {
                              setSearchOpen(false);
                              setSearchPopupPos(null);
                              clearSearch();
                            }}
                          >
                            {item.label}
                          </NavLink>
                        )),
                    )
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Section Icon Buttons */}
      <nav
        aria-label={t("sidebar.rail") || "Sidebar Rail"}
        className="flex-1 min-h-0 w-full px-2.5 overflow-y-auto space-y-1.5 scrollbar-none"
      >
        {visibleSections.map((section) => {
          const isActive = section.items.some(
            (item) =>
              isSidebarPathActive(currentPath, item.to) ||
              item.children?.some((child) => isSidebarPathActive(currentPath, child.to)),
          );

          return (
            <div
              key={section.id}
              ref={(el) => {
                sectionRefs.current[section.id] = el;
              }}
              onMouseEnter={() => openPopup(section.id)}
              onMouseLeave={closePopup}
            >
              <button
                type="button"
                aria-label={section.title}
                title={section.title}
                onClick={() => {
                  const firstItem = section.items.find((i) => !i.hidden && !i.external);
                  if (firstItem) navigate(firstItem.to);
                }}
                className={`w-full aspect-square rounded-xl flex flex-col items-center justify-center transition-all duration-150 relative active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                }`}
              >
                {React.isValidElement(section.icon) &&
                  React.cloneElement(section.icon as React.ReactElement<{ className?: string }>, {
                    className: "h-5 w-5",
                  })}
                {isActive && (
                  <div className="absolute end-0 top-1/2 -translate-y-1/2 w-1 h-7 bg-primary rounded-s-full" />
                )}
              </button>
            </div>
          );
        })}
      </nav>

      {/* Flyout Popup — rendered at sidebar root level, outside scroll container */}
      {hoveredSection &&
        sectionPopupPos &&
        (() => {
          const section = visibleSections.find((s) => s.id === hoveredSection);
          if (!section) return null;
          return (
            <div
              className="fixed bg-card text-card-foreground rounded-xl shadow-lg border border-border/70 p-2 z-50"
              style={{
                [dir === "rtl" ? "right" : "left"]: `${sectionPopupPos.edge}px`,
                top: `${sectionPopupPos.top}px`,
                width: "16rem",
              }}
              onMouseEnter={() => openPopup(section.id)}
              onMouseLeave={closePopup}
            >
              <div className="px-2.5 py-2 border-b border-border/60 mb-1.5">
                <h3 className="text-xs font-bold text-foreground truncate">{section.title}</h3>
              </div>
              <div className="max-h-80 overflow-y-auto space-y-0.5">
                {section.items
                  .filter((i) => !i.hidden)
                  .map((item) => (
                    <div key={item.to} className="space-y-0.5">
                      <NavLink
                        to={item.to}
                        icon={item.icon}
                        external={!!item.external}
                        onSelect={closePopupImmediate}
                        {...(item.badge ? { badge: item.badge } : {})}
                      >
                        {item.label}
                      </NavLink>
                      {item.children && (
                        <div className="ms-7 mt-0.5 space-y-0.5 border-s border-border/70 ps-2">
                          {item.children
                            .filter((c) => !c.hidden)
                            .map((child) => {
                              const isChildActive = isSidebarPathActive(currentPath, child.to);
                              return (
                                <Link
                                  key={child.to}
                                  to={child.to}
                                  onClick={closePopupImmediate}
                                  onMouseEnter={() => prefetch(child.to)}
                                  className={`block px-2 py-1 text-xs font-medium rounded-md transition-colors no-underline ${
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
                      )}
                    </div>
                  ))}
              </div>
            </div>
          );
        })()}
    </aside>
  );
};

export default MinimalSidebar;
