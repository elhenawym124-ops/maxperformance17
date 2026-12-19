import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AdjustmentsHorizontalIcon,
  ArrowsRightLeftIcon,
  BeakerIcon,
  Square3Stack3DIcon,
  TruckIcon,
} from "@heroicons/react/24/outline";
import DistributionGroupsPanel from "./components/DistributionGroupsPanel";
import DistributionSimulatorPanel from "./components/DistributionSimulatorPanel";
import CarrierEligibilityPanel from "./distribution-ui/CarrierEligibilityPanel";

const TABS = [
  { id: "groups", label: "المجموعات", icon: Square3Stack3DIcon },
  { id: "simulator", label: "المحاكي", icon: BeakerIcon },
  { id: "carriers", label: "أهلية الشركات", icon: AdjustmentsHorizontalIcon },
] as const;

type TabId = (typeof TABS)[number]["id"];

const AutoDistributionRules: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>("groups");
  const [groupSummary, setGroupSummary] = useState({ total: 0, active: 0 });

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-4" dir="rtl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-card text-foreground shadow-2xs">
            <ArrowsRightLeftIcon className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
              قواعد التوزيع التلقائي للشحن
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              إدارة أولويات الشركات، مجموعات التوزيع، ومحاكاة الاختيار.
            </p>
          </div>
        </div>
        <Link
          to="/shipping-companies"
          className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg border border-border/80 bg-background/80 px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.98]"
        >
          <TruckIcon className="size-4" aria-hidden="true" />
          شركات الشحن
        </Link>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-2xs">
        <div className="border-b border-border/60 bg-muted/20 p-2">
          <div role="group" aria-label="أقسام التوزيع" className="grid grid-cols-3 gap-1">
            {TABS.map((tab) => {
              const TabIcon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`distribution-tab-${tab.id}`}
                  type="button"
                  aria-pressed={active}
                  aria-controls={`distribution-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex h-10 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[11px] font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 sm:gap-2 sm:px-3 sm:text-xs ${
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-card hover:text-foreground"
                  }`}
                >
                  <TabIcon className="size-3.5 shrink-0 sm:size-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.id === "groups" ? (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 font-mono text-[10px] font-semibold tabular-nums ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground"
                      }`}
                    >
                      {groupSummary.total}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            id="distribution-panel-groups"
            role="region"
            aria-labelledby="distribution-tab-groups"
            hidden={activeTab !== "groups"}
          >
            <DistributionGroupsPanel onSummaryChange={setGroupSummary} />
          </div>
          <div
            id="distribution-panel-simulator"
            role="region"
            aria-labelledby="distribution-tab-simulator"
            hidden={activeTab !== "simulator"}
          >
            <DistributionSimulatorPanel />
          </div>
          <div
            id="distribution-panel-carriers"
            role="region"
            aria-labelledby="distribution-tab-carriers"
            hidden={activeTab !== "carriers"}
          >
            <CarrierEligibilityPanel />
          </div>
        </div>
      </section>
    </div>
  );
};

export default AutoDistributionRules;
