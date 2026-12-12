import React from "react";
import {
  BarChart3,
  Calculator,
  ChevronLeft,
  Kanban,
  LayoutGrid,
  Lock,
  Megaphone,
  MessageCircle,
  Search,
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

export interface SuiteStatus {
  hasAgencyPro?: boolean;
  hasFacebookAds?: boolean;
  hasUnifiedInbox?: boolean;
  hasSmartScheduler?: boolean;
  hasMindmap?: boolean;
  hasAnalytics?: boolean;
  hasUgc?: boolean;
  hasPixel?: boolean;
  hasPages?: boolean;
  hasAdBudgetPlanner?: boolean;
  hasMonthlyPnl?: boolean;
  hasWhatsappBusiness?: boolean;
  hasStorePro?: boolean;
}

interface AgencySuiteTabProps {
  onNavigate: (path: string) => void;
  suiteStatus?: SuiteStatus;
}

interface SuiteTool {
  key: string;
  title: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: Tone;
  unlock?: { appSlug: string; ready: (status: SuiteStatus) => boolean };
}

const TOOLS: SuiteTool[] = [
  {
    key: "facebook-ads",
    title: "إعلانات فيسبوك",
    path: "/advertising/facebook-ads",
    icon: Megaphone,
    tone: "primary",
    unlock: {
      appSlug: "facebook-ads-pro",
      ready: (status) => Boolean(status.hasFacebookAds),
    },
  },
  {
    key: "unified-inbox",
    title: "الإنبوكس الموحد",
    path: "/unified-inbox",
    icon: MessageCircle,
    tone: "success",
    unlock: {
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

/**
 * الأدوات مبنية على التفعيل الفعلي للتطبيقات: الأداة اللي تطبيقها مش مفعّل
 * بتظهر مقفولة مع مسار تفعيل، بدل رابط ميت يرجّع 403.
 */
export const AgencySuiteTab: React.FC<AgencySuiteTabProps> = ({ onNavigate, suiteStatus }) => {
  const status = suiteStatus || {};
  // Unknown entitlement (overview failed or app flag missing) must not lock the workspace.
  const known = Object.keys(status).length > 0;
  const ready = (tool: SuiteTool) => !tool.unlock || !known || tool.unlock.ready(status);
  const readyCount = TOOLS.filter(ready).length;

  return (
    <AgencySurface aria-label="أدوات الوكالة">
      <AgencySurfaceHeader
        icon={<LayoutGrid className="size-4" />}
        title="أدوات الوكالة"
        count={`${readyCount}/${TOOLS.length}`}
      />
      <AgencyList>
        {TOOLS.map((tool) => {
          const unlocked = ready(tool);
          const Icon = tool.icon;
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
                    onClick={() => onNavigate(`/marketplace?search=${encodeURIComponent(tool.unlock!.appSlug)}`)}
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
