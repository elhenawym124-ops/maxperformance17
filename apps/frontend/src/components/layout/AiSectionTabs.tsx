import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { findAiSection } from "../../config/superAdminAiSections";
import { cn } from "@/lib/utils";

/** The pages of one platform AI section. Shows nothing on any other page. */
export default function AiSectionTabs() {
  const { pathname, search } = useLocation();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const found = findAiSection(pathname, search);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [found?.tab.path]);

  if (!found || found.section.tabs.length < 2) return null;

  return (
    <nav
      dir="rtl"
      aria-label={found.section.label}
      className="no-scrollbar mb-3 flex shrink-0 gap-1 overflow-x-auto border-b border-border/70"
    >
      {found.section.tabs.map((tab) => {
        const active = tab === found.tab;
        return (
          <Link
            key={tab.path}
            ref={active ? activeRef : undefined}
            to={tab.path}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 px-3 py-3 text-xs transition-colors active:scale-[0.97] sm:py-2",
              active
                ? "border-primary font-semibold text-foreground"
                : "border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
