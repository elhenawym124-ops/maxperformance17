import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface AgentSidebarRowProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  count?: number;
  /** Icon-only rail: the label moves to the tooltip. */
  collapsed?: boolean;
}

/** One quiet sidebar line: icon + label, highlighted only when it is the open section. */
export const AgentSidebarRow: React.FC<AgentSidebarRowProps> = ({
  icon: Icon,
  label,
  active = false,
  count,
  collapsed = false,
  className,
  ...props
}) => (
  <button
    type="button"
    aria-current={active ? "page" : undefined}
    aria-label={collapsed ? label : undefined}
    title={collapsed ? label : undefined}
    className={cn(
      "flex shrink-0 cursor-pointer items-center rounded-lg text-[13px] transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50",
      collapsed ? "size-9 justify-center" : "h-10 w-full gap-2.5 px-2.5 text-start lg:h-8",
      active
        ? "bg-muted font-semibold text-foreground"
        : "text-foreground/75 hover:bg-muted/60 hover:text-foreground",
      className,
    )}
    {...props}
  >
    <Icon className={cn("size-4 shrink-0 stroke-[1.5]", active ? "text-primary" : "text-muted-foreground")} />
    {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
    {!collapsed && typeof count === "number" && (
      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{count}</span>
    )}
  </button>
);
