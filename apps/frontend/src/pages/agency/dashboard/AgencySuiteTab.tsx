import React from "react";
import {
  BarChart3,
  Calculator,
  ChevronLeft,
  Kanban,
  Lock,
  Megaphone,
  MessageCircle,
  Search,
  LayoutGrid,
} from "lucide-react";
import {
  AgencyIconBadge,
  AgencyList,
  AgencySurface,
  AgencySurfaceHeader,
  AgencyToneChip,
  ROW,
  Tone,
} from "./ui/AgencySurface";
import { SuiteStatus } from "./useAgencyDashboardController";

interface AgencySuiteTabProps {
  suiteStatus: SuiteStatus;
  onNavigate: (path: string) => void;
  onNavigateToMarketplace: (search: string) => void;
}

interface SuiteTool {
  key: string;
  title: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  unlock?: { label: string; appSlug: string; ready: (status: SuiteStatus) => boolean };
}

const TOOLS: SuiteTool[] = [
  {
    key: "facebook-ads",
    title: "إعلانات فيسبوك",
    path: "/advertising/facebook-ads",
    icon: Megaphone,
    tone: "primary",
  },
  {
    key: "unified-inbox",
    title: "الإنبوكس الموحد",
    path: "/unified-inbox",
    icon: MessageCircle,
    tone: "success",
    unlock: {
      label: "الإنبوكس الموحد",
      appSlug: "unified-inbox",
      ready: (status) => Boolean(status.hasUnifiedInbox || status.hasWhatsappBusiness),
    },
  },
  {
    key: "kanban",
    title: "مهام الفريق",
    path: "/tasks/kanban",
    icon: Kanban,
    tone: "warning",
  },
  {
    key: "pnl",
    title: "الأرباح والخسائر",
    path: "/tools/monthly-pnl",
    icon: Calculator,
    tone: "warning",
    unlock: {
      label: "الأرباح والخسائر",
      appSlug: "monthly-pnl",
      ready: (status) => Boolean(status.hasMonthlyPnl || status.hasStorePro),
    },
  },
  {
    key: "budget",
    title: "مخطط ميزانيات الإعلانات",
    path: "/tools/ad-budget-planner",
    icon: BarChart3,
    tone: "primary",
    unlock: {
      label: "مخطط الميزانيات",
      appSlug: "ad-budget-planner",
      ready: (status) => Boolean(status.hasAdBudgetPlanner || status.hasAgencyPro),
    },
  },
  {
    key: "competitors",
    title: "تحليل المنافسين",
    path: "/competitors",
    icon: Search,
    tone: "neutral",
  },
];

export const AgencySuiteTab: React.FC<AgencySuiteTabProps> = ({
  suiteStatus,
  onNavigate,
  onNavigateToMarketplace,
}) => {
  const readyCount = TOOLS.filter((tool) => !tool.unlock || tool.unlock.ready(suiteStatus)).length;

  return (
    <AgencySurface aria-label="أدوات الوكالة">
      <AgencySurfaceHeader
        icon={<LayoutGrid className="size-4" />}
        title="أدوات الوكالة"
        count={`${readyCount}/${TOOLS.length}`}
      />
      <AgencyList>
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const unlocked = !tool.unlock || tool.unlock.ready(suiteStatus);
          return (
            <li key={tool.key} className={ROW}>
              <AgencyIconBadge tone={unlocked ? tool.tone : "neutral"}>
                <Icon className="size-4" />
              </AgencyIconBadge>

              {unlocked ? (
                <button
                  type="button"
                  onClick={() => onNavigate(tool.path)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-2 text-start min-h-[28px]"
                >
                  <span className="text-sm font-bold text-foreground truncate">{tool.title}</span>
                  <ChevronLeft className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-muted-foreground truncate">
                      {tool.title}
                    </span>
                    <AgencyToneChip tone="neutral" dot={false}>
                      <Lock className="size-3" aria-hidden="true" />
                      مقفل
                    </AgencyToneChip>
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateToMarketplace(tool.unlock!.appSlug)}
                    className="shrink-0 text-[11px] font-black text-primary hover:underline min-h-[36px] px-1"
                  >
                    تفعيل
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </AgencyList>
    </AgencySurface>
  );
};
