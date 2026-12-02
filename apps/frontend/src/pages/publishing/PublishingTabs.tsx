import { NavLink } from "react-router-dom";
import {
  BarChart3,
  CalendarDays,
  FileText,
  Image,
  KeyRound,
  MessageSquare,
  Send,
} from "lucide-react";

const TABS = [
  { to: "/publishing", label: "لوحة النشر", icon: Send, end: true },
  { to: "/publishing/calendar", label: "التقويم", icon: CalendarDays },
  { to: "/publishing/library", label: "المكتبة", icon: Image },
  { to: "/publishing/analytics", label: "التحليلات", icon: BarChart3 },
  { to: "/publishing/interactions", label: "أتمتة التفاعل", icon: MessageSquare },
  { to: "/publishing/templates", label: "القوالب", icon: FileText },
  { to: "/publishing/channels", label: "القنوات", icon: KeyRound },
];

export default function PublishingTabs() {
  return (
    <nav
      aria-label="أقسام المحتوى والنشر"
      className="flex items-center gap-1 overflow-x-auto border-b border-border/70 px-3 scrollbar-none sm:px-4"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `inline-flex min-h-10 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? "border-petrol text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`
            }
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
          </NavLink>
        );
      })}
    </nav>
  );
}
