import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Bars3Icon,
  MagnifyingGlassIcon,
  BuildingStorefrontIcon,
  ShieldCheckIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Cpu, CornerDownLeft, Search } from "lucide-react";
import ThemeToggle from "../ui/theme-toggle";
import LanguageSwitcher from "../common/LanguageSwitcher";
import NotificationDropdown from "../notifications/NotificationDropdown";
import CompanySwitcher from "../common/CompanySwitcher";
import ManagedByAgencyBadge from "../common/ManagedByAgencyBadge";
import HeaderWalletShortcut from "../wallet/HeaderWalletShortcut";
import TrialCountdownBadge from "../trial/TrialCountdownBadge";
import { toggleMerchantCopilot } from "../merchant-copilot";
import type { SidebarSection } from "../../types/layout";

export interface PolarisHeaderProps {
  isMobile: boolean;
  handleMobileToggle: () => void;
  mobileMenuLabel?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  currentCompany: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: any;
  isSuperAdmin: boolean;
  isExternalPortalUser: boolean;
  hasStore: boolean;
  hasEcommerce?: boolean;
  storeUrl?: string;
  profileMenu: React.ReactNode;
  menuSections?: SidebarSection[];
}

interface CommandItem {
  id: string;
  label: string;
  sectionTitle: string;
  to: string;
  external?: boolean;
  icon?: React.ReactNode;
}

export const PolarisHeader: React.FC<PolarisHeaderProps> = ({
  isMobile,
  handleMobileToggle,
  mobileMenuLabel = "القائمة",
  currentCompany,
  user,
  isSuperAdmin,
  isExternalPortalUser,
  hasStore,
  hasEcommerce = false,
  storeUrl,
  profileMenu,
  menuSections = [],
}) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isEn = i18n.language?.startsWith("en") ?? false;

  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);

  const allCommands = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const seen = new Set<string>();
    for (const sec of menuSections) {
      if (sec.hidden) continue;
      for (const item of sec.items) {
        if (item.hidden) continue;
        const key = `${item.to}::${item.label}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            id: key,
            label: item.label,
            sectionTitle: sec.title,
            to: item.to,
            external: item.external,
            icon: item.icon,
          });
        }
        if (item.children) {
          for (const child of item.children) {
            if (child.hidden) continue;
            const cKey = `${child.to}::${child.label}`;
            if (!seen.has(cKey)) {
              seen.add(cKey);
              list.push({
                id: cKey,
                label: child.label,
                sectionTitle: `${sec.title} · ${item.label}`,
                to: child.to,
              });
            }
          }
        }
      }
    }
    return list;
  }, [menuSections]);

  const matchedCommands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allCommands.slice(0, 8);
    return allCommands
      .filter(
        (cmd) =>
          cmd.label.toLowerCase().includes(q) ||
          cmd.sectionTitle.toLowerCase().includes(q) ||
          cmd.to.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [allCommands, searchQuery]);

  const showOrderSearchAction = Boolean(hasEcommerce && searchQuery.trim());
  const totalOptions = matchedCommands.length + (showOrderSearchAction ? 1 : 0);

  // Real ⌘K / Ctrl+K shortcut to open & focus command search
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPaletteOpen(true);
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        });
      }
    };
    document.addEventListener("keydown", handleGlobalKeyDown);
    return () => document.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (!isPaletteOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsPaletteOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isPaletteOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery, isPaletteOpen]);

  const executeCommand = (cmd: CommandItem) => {
    setIsPaletteOpen(false);
    setSearchQuery("");
    inputRef.current?.blur();
    if (cmd.external) {
      window.open(cmd.to, "_blank", "noopener,noreferrer");
    } else {
      navigate(cmd.to);
    }
  };

  const executeOrderSearch = () => {
    const q = searchQuery.trim();
    if (!q) return;
    setIsPaletteOpen(false);
    setSearchQuery("");
    inputRef.current?.blur();
    navigate(`/orders?search=${encodeURIComponent(q)}`);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalOptions === 0) return;
    if (selectedIndex < matchedCommands.length && matchedCommands[selectedIndex]) {
      executeCommand(matchedCommands[selectedIndex]);
    } else if (showOrderSearchAction) {
      executeOrderSearch();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isPaletteOpen) setIsPaletteOpen(true);
      if (totalOptions > 0) {
        setSelectedIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalOptions > 0) {
        setSelectedIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
    } else if (e.key === "Escape") {
      setIsPaletteOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <header className="polaris-top-header h-13 w-full border-b border-border/70 bg-card text-foreground px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3 select-none flex-shrink-0 z-30">
      {/* Start: Mobile Toggle & Store Switcher */}
      <div className="flex items-center gap-2 min-w-0">
        {isMobile && (
          <button
            type="button"
            onClick={handleMobileToggle}
            aria-label={mobileMenuLabel}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors active:scale-95"
          >
            <Bars3Icon className="h-5 w-5" />
          </button>
        )}

        {(user?.hasMultipleCompanies || isSuperAdmin) && !isExternalPortalUser ? (
          <div className="flex items-center gap-2">
            <CompanySwitcher collapsed={isMobile} />
            <div className="hidden lg:block shrink-0">
              <ManagedByAgencyBadge />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-primary text-primary-foreground font-bold flex items-center justify-center text-xs uppercase shadow-xs shrink-0">
              {currentCompany?.name?.charAt(0) || "M"}
            </div>
            <span className="font-bold text-xs sm:text-sm tracking-tight text-foreground truncate max-w-[120px] sm:max-w-[180px]">
              {currentCompany?.name || "MaxP"}
            </span>
            <div className="hidden lg:block shrink-0">
              <ManagedByAgencyBadge />
            </div>
          </div>
        )}
      </div>

      {/* Center: Quick Command & Navigation Search (Real ⌘K / Ctrl+K) */}
      <div ref={containerRef} className="relative flex-1 max-w-lg hidden md:block">
        <form onSubmit={handleSearchSubmit} className="relative">
          <MagnifyingGlassIcon className="absolute top-1/2 start-3 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={isPaletteOpen}
            aria-haspopup="listbox"
            autoComplete="off"
            value={searchQuery}
            onFocus={() => setIsPaletteOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsPaletteOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              hasEcommerce
                ? (isEn ? "Jump to pages, settings, or search orders…" : "انتقال سريع للصفحات والإعدادات أو بحث في الطلبات…")
                : (isEn ? "Jump to pages or settings…" : "انتقال سريع للصفحات والإعدادات…")
            }
            className="w-full h-8 ps-9 pe-16 text-xs bg-muted/40 hover:bg-muted/60 focus:bg-background border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground transition-all focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
          />
          <div className="absolute top-1/2 end-2 -translate-y-1/2 flex items-center gap-1">
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  inputRef.current?.focus();
                }}
                aria-label={isEn ? "Clear" : "مسح"}
                className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden lg:inline text-[10px] font-mono text-muted-foreground bg-card border border-border/70 px-1.5 py-0.5 rounded shadow-2xs pointer-events-none">
                {isMac ? "⌘K" : "Ctrl+K"}
              </kbd>
            )}
          </div>
        </form>

        {isPaletteOpen && (
          <div
            role="listbox"
            className="absolute top-full inset-x-0 mt-1.5 rounded-xl border border-border/70 bg-card text-card-foreground shadow-lg overflow-hidden z-50"
          >
            <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
              {matchedCommands.length === 0 && !showOrderSearchAction ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  {isEn ? "No matching pages found" : "لا توجد صفحات مطابقة للبحث"}
                </div>
              ) : (
                <>
                  {matchedCommands.map((cmd, idx) => {
                    const isSelected = idx === selectedIndex;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => executeCommand(cmd)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-start transition-colors ${
                          isSelected
                            ? "bg-primary/10 text-primary"
                            : "text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="text-muted-foreground shrink-0">
                            {React.isValidElement(cmd.icon) ? (
                              React.cloneElement(cmd.icon as React.ReactElement<{ className?: string }>, {
                                className: "w-4 h-4",
                              })
                            ) : (
                              <Search className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-medium truncate">{cmd.label}</span>
                            <span className="block text-[10px] text-muted-foreground truncate">
                              {cmd.sectionTitle}
                            </span>
                          </span>
                        </span>
                        {isSelected && <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-70" />}
                      </button>
                    );
                  })}

                  {showOrderSearchAction && (
                    <div className={matchedCommands.length > 0 ? "pt-1 mt-1 border-t border-border/60" : ""}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selectedIndex === matchedCommands.length}
                        onMouseEnter={() => setSelectedIndex(matchedCommands.length)}
                        onClick={executeOrderSearch}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-start transition-colors ${
                          selectedIndex === matchedCommands.length
                            ? "bg-primary/10 text-primary"
                            : "text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <span className="flex items-center gap-2 text-xs font-medium truncate">
                          <Search className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isEn ? `Search orders for "${searchQuery.trim()}"` : `بحث في الطلبات عن «${searchQuery.trim()}»`}
                          </span>
                        </span>
                        <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-70" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* End: Action Utilities & Profile */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <div className="hidden lg:flex items-center gap-1.5">
          <HeaderWalletShortcut />
          <TrialCountdownBadge />
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => navigate("/super-admin/dashboard")}
            className="inline-flex items-center gap-1.5 h-8 px-2 text-xs font-semibold rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors shrink-0 active:scale-[0.97]"
            title="التبديل إلى إدارة المنصة المركزية"
          >
            <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">إدارة المنصة</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleMerchantCopilot}
          className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 hover:bg-muted text-foreground transition-colors active:scale-[0.97] shrink-0"
          title={t("header.merchantCopilot", "المساعد التنفيذي للمتجر (Ctrl+J)")}
          aria-label={t("header.merchantCopilot", "المساعد التنفيذي للمتجر")}
        >
          <Cpu className="h-4 w-4 text-primary shrink-0" />
          <span className="hidden xl:inline text-xs font-semibold">
            {isEn ? "Copilot" : "المساعد"}
          </span>
        </button>

        {hasStore && (
          <a
            href={storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
            title={t("header.visitStore", "زيارة المتجر")}
            aria-label={t("header.visitStore", "زيارة المتجر")}
          >
            <BuildingStorefrontIcon className="h-[18px] w-[18px]" />
          </a>
        )}

        <ThemeToggle />

        <LanguageSwitcher className="shrink-0" iconOnly />

        <NotificationDropdown className="shrink-0" />

        <div className="ms-0.5 sm:ms-1.5 shrink-0">{profileMenu}</div>
      </div>
    </header>
  );
};

export default PolarisHeader;
